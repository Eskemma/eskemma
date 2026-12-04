// C4c-0b-1b — `import-pestel` registra en el historial, probado por la RUTA REAL (y las rutas reales de aprobar y
// desvincular para el registro siguiente). El arnés aplica las claves con punto como Firestore y conserva entre
// llamadas todos los documentos del historial. Sin emulador: la atomicidad y el aislamiento reales no se prueban.
import { beforeEach, describe, expect, it, vi } from "vitest";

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

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { adminDb } from "@/lib/firebase-admin";
import { POST as importar } from "./route";
import { POST as desvincular } from "../unlink-pestel/route";
import { POST as aprobar } from "../m1-approve/route";
import { vivoF2M1 } from "@/lib/moddulo/versionado/artefactosF2";
import { huellaContenido } from "@/lib/versionado/huella";
import { huellaMapaPESTEL } from "@/lib/moddulo/m1Huella";
import { FRASE_COPIA_HISTORIAL } from "@/lib/moddulo/impactoM1";
import { decidirCandadoM1Servidor } from "@/lib/moddulo/candadoM1Servidor";
import { DIMENSIONES_EJEMPLO } from "@/lib/centinela/pestel/__fixtures__/analisisEjemplo";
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
};
/** Aplica a `D` lo que la llamada dejó: updates con punto sobre los documentos y los documentos creados del historial. */
function persistir() {
  for (const u of db.updates()) aplicar((D[u.path] ??= {}), u.data as Doc);
  for (const [ruta, doc] of Object.entries(db.snapshot() as Record<string, Doc>)) if (/\/(versiones|revisiones|eventos)\//.test(ruta)) D[ruta] = doc;
}
const leerProyecto = () => vi.mocked(getProject).mockImplementation(async (id: string) => (D[`moddulo_projects/${id}`] ? ({ id, ...copia(D[`moddulo_projects/${id}`]) } as never) : (null as never)));
const req = (c: unknown) => new Request("http://local/x", { method: "POST", body: JSON.stringify(c) }) as never;
async function llamar(ruta: (r: never) => Promise<Response>, cuerpo: Doc) {
  cargar();
  leerProyecto();
  const r = await ruta(req(cuerpo));
  const json = await r.json();
  const contadores = db.contadores();
  const updates = db.updates();
  persistir();
  return { status: r.status, cuerpo: json as Doc, contadores, updates };
}
const importa = (pestAnalysisId = "aA", extra: Doc = {}) => llamar(importar as never, { projectId: "p1", pestAnalysisId, ...extra });
/** Importa confirmando lo que el servidor pregunte (una sola vez). */
async function importaConfirmando(id: string) {
  const a = await importa(id);
  if (a.status !== 409) return a;
  return importa(id, { confirmReplace: true, confirmar: true, huella: a.cuerpo.huella, confirmarOrigen: true, huellaOrigen: a.cuerpo.huellaOrigen });
}

const exp = () => D[P].phases.exploracion;
const de = (clase: "versiones" | "revisiones" | "eventos") => Object.entries(D).filter(([k]) => k.startsWith(`${P}/${clase}/`)).map(([k, v]) => ({ id: k.split("/").at(-1)!, ...v })) as Doc[];
const eventos = () => de("eventos").sort((a, b) => a.revisionN - b.revisionN);
const version = (id: string) => D[`${P}/versiones/${id}`];
const vivoRegistrado = () => D[`${P}/revisiones/exploracion_${String(exp().revision.n).padStart(6, "0")}`].artefactos.f2M1.vivo;

const MAPA_EXPRESS = { P: { code: "P", label: "Político", clasificacion: "NEUTRAL", narrativa: "express", senalesFavorables: [], senalesAdversas: [], senalesInciertas: [] } };
const APROBACION = { por: "u1", en: "2026-11-02T10:00:00.000Z", huella: huellaMapaPESTEL(MAPA_EXPRESS as never), categoriasEditadas: 0, total: 1, mapa: MAPA_EXPRESS };
const LLENO: Doc = {
  linkedSource: { kind: "express", componente: "moddulo", sourceId: "p1", payload: MAPA_EXPRESS },
  m1: { creadoEn: "2026-11-01T10:00:00.000Z", aprobacion: APROBACION, ediciones: {} },
  draftDVS: { m5: "borrador" },
  motorAprobaciones: { M2: true },
  dvs: { reporte: "finalizado" },
  lastUnlinkedLinkedSource: { kind: "T22", sourceId: "viejo", sourceAnalysisId: "v" },
  fuentesConsultadas: { dof: true },
};

const analisis = (extra: Doc = {}) => ({ projectId: "pest1", status: "APPROVED", vigente: true, version: 1, analyzedAt: "2026-11-01T00:00:00.000Z", globalConfidence: 80, dimensions: copia(DIMENSIONES_EJEMPLO), adjustments: [], ...extra });
const sembrar = (inicial: Doc = {}) => {
  D = {
    "pestel_analyses/aA": analisis(),
    "pestel_analyses/aB": analisis({ dimensions: copia(DIMENSIONES_EJEMPLO).map((d: Doc) => ({ ...d, narrative: "otra versión" })) }),
    "pestel_projects/pest1": { userId: "u1" },
    [P]: { name: "M", type: "electoral", xpcto: { hito: "h" }, collaborators: [{ uid: "u1", role: "owner" }], phases: { exploracion: copia(inicial) } },
  };
};
/** El análisis de origen cambia en Centinela (mismo id). */
const cambiarFuente = () => { D["pestel_analyses/aA"].dimensions = D["pestel_analyses/aA"].dimensions.map((d: Doc) => ({ ...d, narrative: "cambió en Centinela" })); };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
  sembrar();
});

describe("ida y vuelta por la ruta real", () => {
  it("lo que queda escrito es lo que el helper supone, y el vivo registrado es el del documento", async () => {
    sembrar(LLENO);
    const r = await importaConfirmando("aA");
    expect(r.status).toBe(200);
    const e = exp();
    expect(Object.keys(e.m1)).toEqual(["creadoEn"]);
    expect(e.m1.creadoEn).toBeInstanceOf(Date);
    expect(e).not.toHaveProperty("draftDVS");
    expect(e.motorAprobaciones).toEqual({});
    expect(e.dvs).toEqual(LLENO.dvs);
    expect(e.fuentesConsultadas).toEqual(LLENO.fuentesConsultadas);
    expect(e.linkedSource).toEqual(r.cuerpo.linkedSource);
    expect(e.linkedSource).toMatchObject({ kind: "T22", sourceId: "pest1", sourceAnalysisId: "aA" });
    expect(e).not.toHaveProperty("lastUnlinkedLinkedSource");
    expect(e.xpctoSnapshotAtGeneration).toBe(JSON.stringify({ hito: "h" }));
    expect(vivoRegistrado()).toBe(huellaContenido(vivoF2M1(e)));
    // la versión nueva describe ese mismo documento y ese mismo instante
    const nueva = version("f2M1__000002");
    expect(nueva.contenido.mapa).toEqual(e.linkedSource.payload);
    expect(nueva.contenido.origen).toMatchObject({ componente: "centinela", sourceId: "pest1", sourceAnalysisId: "aA" });
    expect(nueva.contenido.generadoEn).toBe(e.m1.creadoEn.toISOString());
    expect(nueva.aprobacion).toEqual({ aprobado: false, por: "u1", en: e.m1.creadoEn.toISOString() });
    // la previa conserva el análisis aprobado y la copia, los motores
    expect(version("f2M1__000001").contenido).toMatchObject({ kind: "express", mapa: MAPA_EXPRESS });
    expect(version("f2M1__000001").aprobacion.aprobado).toBe(true);
    expect(version("f2Motores__000001").contenido).toMatchObject({ draftDVS: LLENO.draftDVS, motorAprobaciones: { M2: true } });
    expect(eventos()[0]).toMatchObject({ tipo: "ajuste_manual", motivo: "importacion_pestel", detalle: { teniaAprobacion: true, borradorDescartado: true, reporteF2Conservado: true, copiaMotores: true } });
  });

  it("el registro siguiente por «Aprobar análisis» no detecta deriva", async () => {
    sembrar(LLENO);
    await importaConfirmando("aA");
    const r = await llamar(aprobar as never, { projectId: "p1", huellaVista: huellaMapaPESTEL(exp().linkedSource.payload) });
    expect(r.status).toBe(200);
    expect(eventos()).toHaveLength(2);
    expect(eventos()[1].artefactosConDeriva).toBeUndefined();
  });

  it("el registro siguiente por «Desvincular» no detecta deriva", async () => {
    sembrar(LLENO);
    await importaConfirmando("aA");
    const s = await llamar(desvincular as never, { projectId: "p1" });
    const r = await llamar(desvincular as never, { projectId: "p1", confirmar: true, huella: s.cuerpo.huella });
    expect(r.status).toBe(200);
    expect(eventos()).toHaveLength(2);
    expect(eventos()[1].artefactosConDeriva).toBeUndefined();
  });

  it("primera importación de un proyecto sin análisis: una sola versión, la 1, sin previa", async () => {
    expect((await importa()).status).toBe(200);
    expect(de("versiones").map((v) => v.id)).toEqual(["f2M1__000001"]);
    expect(vivoRegistrado()).toBe(huellaContenido(vivoF2M1(exp())));
  });
});

describe("qué se registra y qué no", () => {
  it("mismo PESTEL sin cambios: responde idempotente y no registra", async () => {
    await importa();
    const antes = Object.keys(D).length;
    const r = await importa();
    expect([r.status, r.cuerpo.idempotente]).toEqual([200, true]);
    expect(r.updates).toEqual([]);
    expect(Object.keys(D)).toHaveLength(antes);
  });

  it("fuente cambiada: registra actualizacion_pestel, sin deriva", async () => {
    await importa();
    cambiarFuente();
    const r = await importaConfirmando("aA");
    expect(r.status).toBe(200);
    expect(eventos().map((e) => e.motivo)).toEqual(["importacion_pestel", "actualizacion_pestel"]);
    expect(eventos()[1].artefactosConDeriva).toBeUndefined();
    expect(vivoRegistrado()).toBe(huellaContenido(vivoF2M1(exp())));
  });

  it("A → B → A registra las tres veces", async () => {
    await importa("aA");
    await importaConfirmando("aB");
    await importaConfirmando("aA");
    expect(eventos().map((e) => e.motivo)).toEqual(["importacion_pestel", "actualizacion_pestel", "actualizacion_pestel"]);
    expect(de("versiones")).toHaveLength(3);
  });

  it("dos peticiones simultáneas iguales: una sola versión y la segunda responde idempotente", async () => {
    cargar();
    // las dos leen el proyecto ANTES de que ninguna escriba
    const viejo = { id: "p1", ...copia(D[P]) };
    vi.mocked(getProject).mockResolvedValue(viejo as never);
    const cuerpo = { projectId: "p1", pestAnalysisId: "aA" };
    const a = await importar(req(cuerpo));
    const proyecto = copia(D[P]);
    for (const u of db.updates()) if (u.path === P) aplicar(proyecto, u.data as Doc);
    db.seed(P, proyecto);
    const escritasPorLaPrimera = db.updates().length;
    const b = await importar(req(cuerpo));
    const jb = (await b.json()) as Doc;
    expect([a.status, b.status, jb.idempotente]).toEqual([200, 200, true]);
    expect(jb.linkedSource).toEqual(proyecto.phases.exploracion.linkedSource);
    expect(db.updates()).toHaveLength(escritasPorLaPrimera);
    expect(Object.keys(db.snapshot()).filter((k) => k.includes("/versiones/"))).toHaveLength(1);
  });

  it("LÍMITE: un m1 sin mapa deja una previa sin mapa", async () => {
    sembrar({ m1: { creadoEn: "2026-11-01T10:00:00.000Z" } });
    await importaConfirmando("aA");
    expect(version("f2M1__000001").contenido).toMatchObject({ kind: null, mapa: null });
  });

  it("un 409 de confirmación y un rechazo no registran nada", async () => {
    sembrar(LLENO);
    const r = await importa();
    expect(r.status).toBe(409);
    expect(de("versiones")).toEqual([]);
    sembrar({ status: "completed" });
    expect((await importa()).status).toBe(409);
    expect(de("eventos")).toEqual([]);
  });
});

describe("fallo del historial: no se importa nada", () => {
  it.each([
    ["colisión", () => { D[`${P}/revisiones/exploracion_000001`] = { ocupada: true }; }, 409, "colision"],
    ["inconsistencia", () => { D[P].phases.exploracion.revision = { n: 7 }; }, 500, "inconsistencia"],
  ])("%s", async (_n, romper, status, causa) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    romper();
    const antes = JSON.stringify(D);
    const r = await importa();
    expect(r.status).toBe(status);
    expect(r.cuerpo).toMatchObject({ error: "historial_no_confirmado", causa });
    expect(r.updates).toEqual([]);
    expect(JSON.stringify(D)).toBe(antes);
  });

  it("tras una colisión, reintentar funciona y deja una sola versión", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    D[`${P}/revisiones/exploracion_000001`] = { ocupada: true };
    expect((await importa()).status).toBe(409);
    delete D[`${P}/revisiones/exploracion_000001`];
    expect((await importa()).status).toBe(200);
    expect(de("versiones")).toHaveLength(1);
  });
});

describe("la frase de la copia en las confirmaciones", () => {
  const lineas = async () => {
    const r = await importa();
    expect(r.status).toBe(409);
    return r.cuerpo.lineas as string[];
  };

  it("con borrador va en la línea de motores (409 de otra fuente)", async () => {
    sembrar(LLENO);
    const l = await lineas();
    expect(l.filter((x) => x.includes(FRASE_COPIA_HISTORIAL))).toEqual([`Se descartarán el borrador de motores y las aprobaciones de M2. ${FRASE_COPIA_HISTORIAL}`]);
  });

  it("sin borrador va en su propia línea, y también en el candado del mismo PESTEL cambiado", async () => {
    await importa();
    D[P].phases.exploracion.m1.aprobacion = APROBACION;
    cambiarFuente();
    const r = await importa();
    expect(r.cuerpo.error).toBe("reemplazo_requiere_confirmacion");
    expect(r.cuerpo.lineas).toContain(FRASE_COPIA_HISTORIAL);
  });

  it("la huella de la pregunta no depende de la frase", async () => {
    sembrar(LLENO);
    const r = await importa();
    const sinFlag = decidirCandadoM1Servidor(LLENO as never, "vincular", { confirmar: false, huella: null });
    expect(sinFlag.accion).toBe("requiere_confirmacion");
    expect(r.cuerpo.huella).toBe((sinFlag as { huella: string }).huella);
  });

  it("con un borrador que no cabe en la copia no se promete", async () => {
    sembrar({ ...LLENO, draftDVS: { m5: "x".repeat(950_000) } });
    expect((await lineas()).join(" ")).not.toContain(FRASE_COPIA_HISTORIAL);
  });
});
