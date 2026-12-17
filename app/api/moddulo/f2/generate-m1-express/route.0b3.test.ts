// C4c-0b-3 — `generate-m1-express` exige la autorización explícita de la persona (`autorizarIA: true`) y registra el
// acto en el historial (`regeneracion_ia`, `autorizadoPor` = uid de la sesión, `autorizadoEn` = hora del servidor al
// recibir la petición), probado por la RUTA REAL con el doble de Firestore en memoria. Modelo, fuentes y Fontana: dobles.
// El arnés aplica las claves con punto como Firestore y conserva entre llamadas los documentos del historial (mismo
// patrón que `import-pestel/route.historial.test.ts`). Sin emulador: la atomicidad y el aislamiento reales no se prueban.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});
vi.mock("firebase-admin/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase-admin/firestore")>()),
  FieldValue: { delete: () => "__DELETE__", serverTimestamp: () => "TS" },
}));
vi.mock("@/lib/moddulo/project", async (orig) => ({ ...(await orig<typeof import("@/lib/moddulo/project")>()), getProject: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { constructor() { throw new Error("prohibido: modelo real en una prueba"); } } }));
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: vi.fn() } }, CLAUDE_MODEL: "m" }));
vi.mock("@/lib/centinela/pestel/scraper/googleNewsRSS", () => ({
  fetchGoogleNewsRSS: vi.fn(async () => []),
  getNewsTopicsForProject: vi.fn(() => []),
}));
vi.mock("@/lib/centinela/pestel/scraper/dof", () => ({ fetchDOFRSS: vi.fn(async () => []) }));
vi.mock("@/lib/centinela/pestel/scraper/inegi", () => ({
  fetchInegiIndicators: vi.fn(async () => []),
  INEGI_DEFAULT_SERIES: [],
  BISE_POBLACION_SERIES: [],
}));
vi.mock("@/lib/centinela/pestel/scraper/banxico", () => ({ fetchBanxicoSeries: vi.fn(async () => []), BANXICO_DEFAULT_SERIES: [] }));
vi.mock("@/lib/sefix/sefixContext", () => ({ buildSefixContext: vi.fn(async () => null), resolveDistrictCabecera: vi.fn(async () => null) }));
vi.mock("@/lib/geo/estadoCve", () => ({ getCveEntidad: vi.fn(() => null) }));
vi.mock("@/lib/centinela/pestel/cache/indicatorCache", () => ({
  fetchWithCache: vi.fn(async () => []),
  CACHE_TTL: { TTL_24H: 1, TTL_7D: 7 },
}));
vi.mock("@/lib/search/webContextFetcher", () => ({
  fetchWebEconomicContext: vi.fn(async () => undefined),
  fetchWebLegalContext: vi.fn(async () => undefined),
}));
vi.mock("@/lib/fontana/tabla/insumosPestel", () => ({ resolverInsumosFontanaPestel: vi.fn(async () => []) }));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { adminDb } from "@/lib/firebase-admin";
import { anthropic } from "@/lib/ai/claude";
import { fetchWithCache } from "@/lib/centinela/pestel/cache/indicatorCache";
import { buildSefixContext, resolveDistrictCabecera } from "@/lib/sefix/sefixContext";
import { resolverInsumosFontanaPestel } from "@/lib/fontana/tabla/insumosPestel";
import { fetchGoogleNewsRSS } from "@/lib/centinela/pestel/scraper/googleNewsRSS";
import { fetchWebEconomicContext, fetchWebLegalContext } from "@/lib/search/webContextFetcher";
import { POST } from "./route";
import { respuestaValida, responderPorMitad } from "@/lib/moddulo/__tests__/fixtures/modeloPorMitad";
import { CODIGO_REQUIERE_AUTORIZACION_IA, MENSAJE_REQUIERE_AUTORIZACION_IA } from "@/lib/moddulo/autorizacionIA";
import { MOTIVO_ANALISIS_EXPRESS } from "@/lib/moddulo/versionado/m1Nuevo";
import { FRASE_COPIA_HISTORIAL } from "@/lib/moddulo/impactoM1";
import { decidirReemplazoAnalisis } from "@/lib/moddulo/guardadoHonesto";
import { TEXTO_POR_TIPO } from "@/lib/moddulo/versionado/textosHistorial";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
type Doc = Record<string, any>;
const P = "moddulo_projects/p1";
const copia = (x: any): any =>
  x instanceof Date ? new Date(x) : Array.isArray(x) ? x.map(copia) : x && typeof x === "object" && Object.getPrototypeOf(x) === Object.prototype ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, copia(v)])) : x;

let D: Record<string, Doc>;

function aplicar(doc: Doc, data: Doc) {
  for (const [ruta, valor] of Object.entries(data)) {
    const partes = ruta.split(".");
    let o = doc;
    for (const p of partes.slice(0, -1)) o = o[p] = o[p] && typeof o[p] === "object" ? o[p] : {};
    const ultima = partes.at(-1)!;
    if (valor === "__DELETE__") delete o[ultima];
    else o[ultima] = copia(valor);
  }
}
const cargar = () => {
  db.reset(Object.fromEntries(Object.entries(D).map(([k, v]) => [k, copia(v)])));
  db.atomico(true);
  db.rechazarUndefined(true);
  db.ordenEstricto(true);
};
function persistir() {
  for (const u of db.updates()) aplicar((D[u.path] ??= {}), u.data as Doc);
  for (const [ruta, doc] of Object.entries(db.snapshot() as Record<string, Doc>)) if (/\/(versiones|revisiones|eventos)\//.test(ruta)) D[ruta] = doc;
}
const leerProyecto = () =>
  vi.mocked(getProject).mockImplementation(async (id: string) => (D[`moddulo_projects/${id}`] ? ({ id, ...copia(D[`moddulo_projects/${id}`]) } as never) : (null as never)));

/** Marca de tiempo de la PRIMERA llamada al modelo (para acotar `autorizadoEn`). */
let primeraLlamadaModelo: number | null;
async function llamar(cuerpo: Doc) {
  cargar();
  leerProyecto();
  const inicio = Date.now();
  const r = await POST(new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", ...cuerpo }) }) as never);
  const json = (await r.json()) as Doc;
  const fin = Date.now();
  const contadores = db.contadores();
  const orden = db.ordenTransaccion();
  persistir();
  return { status: r.status, cuerpo: json, contadores, orden, inicio, fin };
}
/** Genera confirmando lo que el servidor pregunte (una sola vez), siempre con la autorización. */
async function generaConfirmando() {
  const a = await llamar({ autorizarIA: true });
  if (a.status !== 409) return a;
  return llamar({ autorizarIA: true, confirmar: true, huella: a.cuerpo.huella });
}

const de = (clase: "versiones" | "revisiones" | "eventos") =>
  Object.entries(D).filter(([k]) => k.startsWith(`${P}/${clase}/`)).map(([k, v]) => ({ id: k.split("/").at(-1)!, ...v })) as Doc[];
const exp = () => D[P].phases.exploracion;
const llamadasModelo = () => vi.mocked(anthropic.messages.create).mock.calls.length;
/** Llamadas a todo lo que cuesta tiempo o dinero fuera de Firestore. */
const llamadasCaras = () => ({
  modelo: llamadasModelo(),
  fetchWithCache: vi.mocked(fetchWithCache).mock.calls.length,
  fontana: vi.mocked(resolverInsumosFontanaPestel).mock.calls.length,
  sefix: vi.mocked(buildSefixContext).mock.calls.length,
  cabecera: vi.mocked(resolveDistrictCabecera).mock.calls.length,
  noticias: vi.mocked(fetchGoogleNewsRSS).mock.calls.length,
  web: vi.mocked(fetchWebEconomicContext).mock.calls.length + vi.mocked(fetchWebLegalContext).mock.calls.length,
});
const CERO = { modelo: 0, fetchWithCache: 0, fontana: 0, sefix: 0, cabecera: 0, noticias: 0, web: 0 };

const MAPA = { P: { code: "P", clasificacion: "NEUTRAL", narrativa: "n", senalesFavorables: [], senalesAdversas: [], senalesInciertas: [] } };
const EXPRESS: Doc = {
  linkedSource: { kind: "express", componente: "moddulo", sourceId: "p1", payload: MAPA },
  m1: { creadoEn: "2026-11-01T10:00:00.000Z" },
};
const EXPRESS_BORRADOR: Doc = { ...EXPRESS, draftDVS: { m5: "borrador" }, motorAprobaciones: { M2: true } };

const sembrar = (inicial: Doc = {}) => {
  D = {
    [P]: {
      name: "M",
      type: "ciudadano",
      xpcto: { hito: "h" },
      territorio: { nivel: "estatal", nombre: "Yucatán", estado: "Yucatán" },
      collaborators: [{ uid: "u1", role: "owner" }],
      phases: { exploracion: copia(inicial) },
    },
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
  primeraLlamadaModelo = null;
  responderPorMitad(vi.mocked(anthropic.messages.create), (m) => {
    primeraLlamadaModelo ??= Date.now();
    return respuestaValida(m);
  });
  sembrar();
});

describe("B — la autorización: después de «verificar» y de los 409 baratos, antes de fuentes y modelo", () => {
  it("«verificar» sin autorizarIA responde 200 verificado (no pide autorización)", async () => {
    const r = await llamar({ verificar: true });
    expect(r.status).toBe(200);
    expect(r.cuerpo).toEqual({ verificado: true });
    expect(llamadasCaras()).toEqual(CERO);
  });

  it.each([
    ["campo ausente", {}],
    ["false", { autorizarIA: false }],
    ["el texto «true»", { autorizarIA: "true" }],
    ["el número 1", { autorizarIA: 1 }],
    ["un objeto", { autorizarIA: { si: true } }],
  ])("sin autorización (%s): 409 requiere_autorizacion_ia, nada caro y nada escrito", async (_n, extra) => {
    const antes = JSON.stringify(D);
    const r = await llamar(extra);
    expect(r.status).toBe(409);
    expect(r.cuerpo).toEqual({ error: CODIGO_REQUIERE_AUTORIZACION_IA, message: MENSAJE_REQUIERE_AUTORIZACION_IA });
    expect(llamadasCaras()).toEqual(CERO);
    expect(r.contadores.escrituras).toBe(0);
    expect(JSON.stringify(D)).toBe(antes);
  });

  it("sin autorización, el 409 de autorización cuesta 1 lectura de Firestore (el documento crudo del candado)", async () => {
    const r = await llamar({});
    expect(r.contadores).toEqual({ lecturas: 1, escrituras: 0, borrados: 0 });
  });

  it("fase cerrada responde fase_cerrada ANTES de pedir autorización", async () => {
    sembrar({ ...EXPRESS, cerrada: true, estado: "cerrada" });
    D[P].phases.exploracion.cierre = { cerradaEn: "2026-11-02T00:00:00.000Z" };
    const r = await llamar({});
    // Si la marca de cierre de este proyecto no se reconoce, la prueba cae en la rama de autorización y falla aquí.
    expect(r.cuerpo.error).not.toBe(CODIGO_REQUIERE_AUTORIZACION_IA);
    expect(r.status).toBe(409);
    expect(llamadasCaras()).toEqual(CERO);
  });

  it("un vínculo de Centinela responde pestel_linked ANTES de pedir autorización", async () => {
    sembrar({ linkedSource: { kind: "T22", sourceId: "pest1", sourceAnalysisId: "aA", payload: MAPA } });
    const r = await llamar({});
    expect(r.status).toBe(409);
    expect(r.cuerpo.error).toBe("pestel_linked");
    expect(llamadasCaras()).toEqual(CERO);
  });

  it("el candado H15 responde requiere_confirmacion ANTES de pedir autorización", async () => {
    sembrar(EXPRESS_BORRADOR);
    const r = await llamar({});
    expect(r.status).toBe(409);
    expect(r.cuerpo.error).not.toBe(CODIGO_REQUIERE_AUTORIZACION_IA);
    expect(typeof r.cuerpo.huella).toBe("string");
    expect(llamadasCaras()).toEqual(CERO);
  });

  it("confirmado con la huella pero SIN autorización: 409 de autorización, sin modelo", async () => {
    sembrar(EXPRESS_BORRADOR);
    const a = await llamar({});
    const b = await llamar({ confirmar: true, huella: a.cuerpo.huella });
    expect(b.status).toBe(409);
    expect(b.cuerpo.error).toBe(CODIGO_REQUIERE_AUTORIZACION_IA);
    expect(llamadasCaras()).toEqual(CERO);
  });
});

describe("7b — el proyecto cambió entre «verificar» y el clic (flujo limpio)", () => {
  it("la petición del flujo limpio (confirmar sin huella) recibe 409 con las líneas y la huella nuevas, sin modelo ni escritura", async () => {
    const v = await llamar({ verificar: true });
    expect(v.cuerpo).toEqual({ verificado: true });
    // Otra pestaña generó un análisis con borrador de motores mientras el modal estaba abierto.
    D[P].phases.exploracion = copia(EXPRESS_BORRADOR);
    const antes = JSON.stringify(D);
    const r = await llamar({ autorizarIA: true, confirmar: true }); // lo que envía la pantalla: huella null → sin campo
    expect(r.status).toBe(409);
    expect(r.cuerpo.error).toBe("reemplazo_requiere_confirmacion");
    expect(r.cuerpo.lineas).toEqual(["Se descartarán el borrador de motores y las aprobaciones de M2. Se guardará una copia en el historial."]);
    expect(typeof r.cuerpo.huella).toBe("string");
    expect(llamadasCaras()).toEqual(CERO);
    expect(r.contadores.escrituras).toBe(0);
    expect(JSON.stringify(D)).toBe(antes);
    // Confirmando de nuevo con esa huella (el modal reabierto) sí genera.
    const b = await llamar({ autorizarIA: true, confirmar: true, huella: r.cuerpo.huella });
    expect(b.status).toBe(200);
  });
  it.each([
    ["reemplazo_requiere_confirmacion", "requiere_confirmacion"],
    ["reemplazo_huella_vencida", "huella_vencida"],
  ])("la pantalla clasifica %s como «%s» (reabre el modal), no como error genérico", (codigo, tipo) => {
    for (const hayAnalisisPrevio of [false, true]) {
      const d = decidirReemplazoAnalisis({ tipo: "respuesta", ok: false, status: 409, codigo }, { confirmado: true, hayAnalisisPrevio }, "generar_m1");
      expect(d.tipo).toBe(tipo);
    }
  });
  it("`confirmado: true` y el antiguo `undefined` dan lo mismo: solo `false` cambia los mensajes de generar_m1", () => {
    const respuestas = [
      { tipo: "error_red" as const },
      { tipo: "respuesta" as const, ok: false, status: 500 },
      { tipo: "respuesta" as const, ok: false, status: 504 },
      { tipo: "respuesta" as const, ok: false, status: 500, codigo: "fallo_modelo", causa: "saldo" },
      { tipo: "respuesta" as const, ok: false, status: 409, codigo: CODIGO_REQUIERE_AUTORIZACION_IA },
    ];
    for (const resp of respuestas) {
      for (const hayAnalisisPrevio of [false, true]) {
        const conTrue = decidirReemplazoAnalisis(resp as never, { confirmado: true, hayAnalisisPrevio }, "generar_m1");
        const conUndef = decidirReemplazoAnalisis(resp as never, { confirmado: undefined, hayAnalisisPrevio }, "generar_m1");
        expect(conTrue).toEqual(conUndef);
      }
    }
  });
  it("la página reabre el modal con las líneas y la huella del servidor en ambos casos", () => {
    const page = readFileSync(join(__dirname, "../../../../../app/moddulo/proyecto/[projectId]/exploracion/page.tsx"), "utf8");
    const i = page.indexOf("const handleGenerarDVS = useCallback(");
    const cuerpo = page.slice(i, page.indexOf("[projectId, dvs]", i));
    expect(cuerpo).toMatch(/case "requiere_confirmacion":\s*case "huella_vencida":\s*setNuevoModal\(\{\s*lineasServidor: Array\.isArray\(datos\.lineas\)/);
    expect(cuerpo).toMatch(/huella: typeof datos\.huella === "string" \? datos\.huella : null/);
  });
});

describe("A — qué se escribe en el historial en la PRIMERA generación (proyecto limpio)", () => {
  it("versión 1 de f2M1 regeneracion_ia, 1 revisión y 1 evento (fuente ia, motivo analisis_express)", async () => {
    const r = await llamar({ autorizarIA: true });
    expect(r.status).toBe(200);
    expect(llamadasModelo()).toBe(2);

    const versiones = de("versiones");
    expect(versiones).toHaveLength(1);
    const v = versiones[0];
    expect(v).toMatchObject({ tipoCambio: "regeneracion_ia", autorizadoPor: "u1" });
    const en = Date.parse(v.autorizadoEn);
    expect(en).toBeGreaterThanOrEqual(Math.floor(r.inicio / 1000) * 1000);
    expect(primeraLlamadaModelo).not.toBeNull();
    expect(en).toBeLessThanOrEqual(primeraLlamadaModelo!);

    expect(de("revisiones")).toHaveLength(1);
    const eventos = de("eventos");
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ fuente: "ia", motivo: MOTIVO_ANALISIS_EXPRESS });
    expect(exp().revision).toMatchObject({ n: 1 });
    // Lo que queda escrito en el historial, literal (sin los instantes):
    expect({
      versiones: versiones.map((x) => ({ artefacto: x.artefacto ?? x.nombre ?? null, tipoCambio: x.tipoCambio, autorizadoPor: x.autorizadoPor })),
      revisiones: de("revisiones").map((x) => x.id),
      eventos: eventos.map((x) => ({ fuente: x.fuente, motivo: x.motivo, revisionN: x.revisionN })),
    }).toMatchSnapshot();
  });

  it("el rótulo de `regeneracion_ia` no dice «de nuevo» (también es la primera generación)", () => {
    expect(TEXTO_POR_TIPO.regeneracion_ia).toBe("Se generó con inteligencia artificial");
  });

  it("autorizadoPor y autorizadoEn enviados en el cuerpo se ignoran", async () => {
    const r = await llamar({ autorizarIA: true, autorizadoPor: "intruso", autorizadoEn: "2000-01-01T00:00:00.000Z", uid: "intruso" });
    expect(r.status).toBe(200);
    const v = de("versiones")[0];
    expect(v.autorizadoPor).toBe("u1");
    expect(v.autorizadoEn).not.toBe("2000-01-01T00:00:00.000Z");
    expect(JSON.stringify(D)).not.toContain("intruso");
  });
});

describe("sobre un express con borrador: copia del estado anterior", () => {
  it("la frase de la copia sale en las líneas del 409 y, confirmado, se registran la versión previa y la de motores", async () => {
    sembrar(EXPRESS_BORRADOR);
    const a = await llamar({ autorizarIA: true });
    expect(a.status).toBe(409);
    expect(llamadasModelo()).toBe(0);
    expect((a.cuerpo.lineas as string[]).some((l) => l.includes(FRASE_COPIA_HISTORIAL.trim()))).toBe(true);
    const b = await llamar({ autorizarIA: true, confirmar: true, huella: a.cuerpo.huella });
    expect(b.status).toBe(200);
    const versiones = de("versiones");
    const tipos = versiones.map((x) => x.tipoCambio).sort();
    expect(tipos).toContain("regeneracion_ia");
    expect(tipos).toContain("previo_sin_historial");
    expect(versiones.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(versiones)).toContain("borrador");
    expect(exp().draftDVS).toBeUndefined();
  });

  it("una segunda generación sobre la primera (con historial) suma una versión regeneracion_ia y una revisión", async () => {
    await llamar({ autorizarIA: true });
    const r = await generaConfirmando();
    expect(r.status).toBe(200);
    expect(de("versiones").filter((v) => v.tipoCambio === "regeneracion_ia")).toHaveLength(2);
    expect(de("revisiones")).toHaveLength(2);
    expect(exp().revision).toMatchObject({ n: 2 });
  });
});

describe("C — orden de la transacción: todas las lecturas antes de la primera escritura", () => {
  it("control: el doble rechaza una lectura después de una escritura (modo estricto)", async () => {
    db.reset({ "a/1": { x: 1 }, "a/2": { y: 2 } });
    db.atomico(true);
    db.ordenEstricto(true);
    const ra = db.collection("a").doc("1");
    const rb = db.collection("a").doc("2");
    await expect(
      db.runTransaction(async (tx: any) => {
        await tx.get(ra);
        await tx.update(ra, { x: 2 });
        await tx.get(rb);
      })
    ).rejects.toThrow("lectura después de una escritura");
    expect(db.snapshot()["a/1"]).toEqual({ x: 1 });
  });

  it.each([
    ["proyecto limpio", {}],
    ["express sin borrador", EXPRESS],
    ["express con borrador", EXPRESS_BORRADOR],
  ])("%s: éxito en modo estricto y ningún get después del primer set/create/update", async (_n, inicial) => {
    sembrar(inicial);
    const r = await generaConfirmando();
    expect(r.status).toBe(200);
    const primeraEscritura = r.orden.findIndex((o) => !o.startsWith("get "));
    expect(primeraEscritura).toBeGreaterThan(0);
    expect(r.orden.slice(primeraEscritura).filter((o) => o.startsWith("get "))).toEqual([]);
    expect(r.orden[0]).toBe(`get ${P}`);
  });

  it("con historial previo (segunda generación) el orden también se cumple", async () => {
    await llamar({ autorizarIA: true });
    const r = await generaConfirmando();
    expect(r.status).toBe(200);
    const i = r.orden.findIndex((o) => !o.startsWith("get "));
    expect(r.orden.slice(i).some((o) => o.startsWith("get "))).toBe(false);
  });
});

describe("fallo del historial después del modelo: no se escribe nada", () => {
  it.each([
    ["colisión", () => { D[`${P}/revisiones/exploracion_000001`] = { ocupada: true }; }, 409, "colision"],
    ["inconsistencia", () => { D[P].phases.exploracion.revision = { n: 7 }; }, 500, "inconsistencia"],
  ])("%s → historial_no_confirmado", async (_n, romper, status, causa) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    romper();
    const antes = JSON.stringify(D);
    const r = await llamar({ autorizarIA: true });
    expect(r.status).toBe(status);
    expect(r.cuerpo).toMatchObject({ error: "historial_no_confirmado", causa });
    expect(llamadasModelo()).toBe(2); // el modelo ya se llamó: el costo se pagó y no se guardó nada
    expect(r.contadores.escrituras).toBe(0);
    expect(JSON.stringify(D)).toBe(antes);
  });

  it("la transacción rechazada por el doble (escritura fallida) no deja historial ni M1", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    cargar();
    const antes = JSON.stringify(D);
    // failUpdateOn se reinicia en cada `cargar()`: se marca dentro de la llamada con un getProject que la arma.
    vi.mocked(getProject).mockImplementation(async (id: string) => {
      db.failUpdateOn(P);
      return { id, ...copia(D[`moddulo_projects/${id}`]) } as never;
    });
    const r = await POST(new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", autorizarIA: true }) }) as never);
    expect(r.status).toBe(500);
    expect(db.contadores().escrituras).toBe(0);
    expect(Object.keys(db.snapshot()).filter((k) => /\/(versiones|revisiones|eventos)\//.test(k))).toEqual([]);
    expect(JSON.stringify(D)).toBe(antes);
  });
});

describe("costos de Firestore medidos con el doble (lecturas, escrituras, borrados de la llamada que genera)", () => {
  it.each([
    ["409 de autorización", {}, { autorizarIA: false }],
    ["proyecto limpio", {}, { autorizarIA: true }],
    ["express sin borrador", EXPRESS, null],
    ["express con borrador", EXPRESS_BORRADOR, null],
  ])("%s", async (_n, inicial, cuerpo) => {
    sembrar(inicial);
    const r = cuerpo ? await llamar(cuerpo) : await generaConfirmando();
    expect({ status: r.status, ...r.contadores }).toMatchSnapshot();
  });

  it("con historial previo (segunda generación)", async () => {
    await llamar({ autorizarIA: true });
    const r = await generaConfirmando();
    expect({ status: r.status, ...r.contadores }).toMatchSnapshot();
  });

  it("deriva (el documento tiene un M1 que el historial no registró)", async () => {
    await llamar({ autorizarIA: true });
    D[P].phases.exploracion.linkedSource.payload = { P: { ...MAPA.P, narrativa: "editado fuera del historial" } };
    const r = await generaConfirmando();
    expect(r.status).toBe(200);
    expect({ status: r.status, ...r.contadores, versiones: de("versiones").map((v) => v.tipoCambio).sort() }).toMatchSnapshot();
  });
});

// ── D y E: pruebas estáticas del cliente (sin DOM: el proyecto no tiene entorno de navegador en vitest) ──
const RAIZ = join(__dirname, "../../../../..");
const leer = (r: string) => readFileSync(join(RAIZ, r), "utf8");

describe("D — doble clic en «Autorizar y generar»", () => {
  it("ModalM1 usa la confirmación única y deshabilita los botones al instante", () => {
    const modal = leer("app/moddulo/proyecto/[projectId]/exploracion/components/ModalM1.tsx");
    expect(modal).toContain("crearConfirmacionUnica()");
    expect(modal).toMatch(/unica\.intentar\(/);
    expect(modal).toMatch(/const bloqueado = ocupado \|\| enviado/);
    expect((modal.match(/disabled=\{bloqueado\}/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
  it("la página pasa `confirmarUnaVez` al modal de «Nuevo análisis» y guarda contra una segunda generación en curso", () => {
    const page = leer("app/moddulo/proyecto/[projectId]/exploracion/page.tsx");
    expect(page).toMatch(/confirmarUnaVez/);
    expect(page).toMatch(/generandoM1Ref\.current\) return/);
    expect(page).toMatch(/generandoM1Ref\.current = false/);
  });
  it("7a — el `try` empieza justo después de tomar la guarda (solo comentarios entre ambos): nada puede dejarla trabada", () => {
    const page = leer("app/moddulo/proyecto/[projectId]/exploracion/page.tsx");
    expect(page).toMatch(/generandoM1Ref\.current = true;\n(?:\s*\/\/[^\n]*\n)*\s*try \{/);
    expect((page.match(/generandoM1Ref\.current = true;/g) ?? []).length).toBe(1);
  });
});

describe("E — `autorizarIA: true` solo sale del botón del modal", () => {
  const archivos = (dir: string): string[] => {
    return readdirSync(join(RAIZ, dir)).flatMap((n: string) => {
      const r = `${dir}/${n}`;
      if (n === "node_modules" || n.startsWith(".")) return [];
      return statSync(join(RAIZ, r)).isDirectory() ? archivos(r) : /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) && !r.includes("__tests__") ? [r] : [];
    });
  };
  const sinComentarios = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const codigo = [...archivos("app"), ...archivos("lib")].map((r) => ({ r, t: leer(r) }));

  // H-V112 (edición declarada): hay un SEGUNDO origen legítimo, el «Autorizar y buscar» del contexto electoral web
  // (ContextoWebElectoral.tsx). La aserción sobre la página («Nuevo análisis») no cambia.
  // Ronda ABCD (edición declarada, antes → después): antes «exactamente dos» (ContextoWebElectoral y la página); ahora
  // cuatro valores en tres archivos: los dos de TerritorySelector (el «Autorizar y verificar» y el «Autorizar y sugerir»,
  // cada uno dentro de su `onConfirmar`) más los dos de antes.
  it("exactamente cuatro `autorizarIA: true` en el código (no pruebas): «Nuevo análisis» (página), el contexto web (H-V112) y los dos del selector de territorio", () => {
    // Sin comentarios y sin la anotación de TIPO `{ huella: …; autorizarIA: true }` (miembro precedido por «;»): solo valores.
    const VALOR = /(?<!;\s*)autorizarIA:\s*true/g;
    const con = codigo.flatMap(({ r, t }) => (sinComentarios(t).match(VALOR) ?? []).map(() => r)).sort();
    const CONTEXTO_WEB = "app/moddulo/proyecto/[projectId]/exploracion/components/ContextoWebElectoral.tsx";
    const SELECTOR = "app/components/shared/TerritorySelector.tsx";
    expect(con).toEqual([SELECTOR, SELECTOR, CONTEXTO_WEB, "app/moddulo/proyecto/[projectId]/exploracion/page.tsx"]);
    const sel = sinComentarios(codigo.find((c) => c.r === SELECTOR)!.t);
    const previos = [...sel.matchAll(VALOR)].map((m) => sel.slice(Math.max(0, (m.index ?? 0) - 120), m.index));
    expect(previos[0]).toMatch(/onConfirmar=\{\(\) => void sugerirConIA\(\{\s*$/);
    expect(previos[1]).toMatch(/onConfirmar=\{\(\) => void handleVerificarAsistente\(\{\s*$/);
    const web = sinComentarios(codigo.find((c) => c.r === CONTEXTO_WEB)!.t);
    const iw = web.search(VALOR);
    expect(web.slice(Math.max(0, iw - 200), iw)).toMatch(/onConfirmar=\{\(\) => ctx\.buscar\(\{\s*$/);
    const page = sinComentarios(codigo.find((c) => c.r === "app/moddulo/proyecto/[projectId]/exploracion/page.tsx")!.t);
    const i = page.search(VALOR);
    const contexto = page.slice(Math.max(0, i - 400), i);
    expect(contexto).toMatch(/onConfirmar=\{/);
    expect(contexto).toMatch(/handleGenerarDVS\(/);
  });
  it("`handleGenerarDVS(` se invoca una sola vez (además de su definición)", () => {
    const page = codigo.find((c) => c.r === "app/moddulo/proyecto/[projectId]/exploracion/page.tsx")!.t;
    const usos = (page.match(/handleGenerarDVS\(/g) ?? []).length;
    const definicion = (page.match(/const handleGenerarDVS = useCallback\(/g) ?? []).length;
    expect(definicion).toBe(1);
    expect(usos).toBe(1);
  });
  it("la ruta solo se llama desde la página de exploración", () => {
    // Como literal de cadena (las menciones en comentarios de otros módulos no llaman a la ruta): 2 fetch en la página.
    const con = codigo.flatMap(({ r, t }) => (sinComentarios(t).match(/"\/api\/moddulo\/f2\/generate-m1-express"/g) ?? []).map(() => r));
    expect(con).toEqual(["app/moddulo/proyecto/[projectId]/exploracion/page.tsx", "app/moddulo/proyecto/[projectId]/exploracion/page.tsx"]);
  });
  // H-V112 (edición declarada): se suman la ruta y el componente del contexto electoral web.
  // Ronda ABCD (edición declarada): se suman las rutas verificar-territorio-libre y sugerir-territorio y TerritorySelector.
  // Corte de adjuntos (edición declarada): se suman la ruta del chat, su componente y los dos módulos puros del patrón.
  it("ningún otro archivo de código menciona `autorizarIA` salvo las cuatro rutas, la página, el contexto web, el selector de territorio y el chat de Moddulo", () => {
    const con = codigo.filter(({ t }) => sinComentarios(t).includes("autorizarIA")).map(({ r }) => r).sort();
    expect(con).toEqual([
      "app/api/moddulo/chat/[phaseId]/route.ts",
      "app/api/moddulo/f2/generate-m1-express/route.ts",
      "app/api/moddulo/f2/web-context/route.ts",
      "app/api/moddulo/sugerir-territorio/route.ts",
      "app/api/moddulo/verificar-territorio-libre/route.ts",
      "app/components/shared/TerritorySelector.tsx",
      "app/moddulo/components/ModduloChat.tsx",
      "app/moddulo/proyecto/[projectId]/exploracion/components/ContextoWebElectoral.tsx",
      "app/moddulo/proyecto/[projectId]/exploracion/page.tsx",
    ]);
  });
});
