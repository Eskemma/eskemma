// lib/moddulo/documentos/pdf/lecturaCompartida.test.ts
// 1a-1c-3b: los PDF de UN mensaje del chat se leen por el lector aislado y el MISMO semáforo (una sola toma, en serie), con presupuesto de 30 s, freno por persona (se lee ANTES
// de lanzar nada; los rechazos del vigilante anotan golpe) y sin respaldo en proceso. Todo con dependencias inyectadas: no se lanza ningún hijo ni se usa red.
import { describe, expect, it, vi } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { COLECCION_FRENO } from "../freno";
import { crearSemaforo, type Semaforo } from "../semaforo";
import { textoRechazo } from "../textos";
import { LectorPdfNoDisponible } from "./errores";
import type { ResultadoPdfAislado } from "./leerPdfAislado";
import { faseParaRegistro, FASES_CHAT_REGISTRO, leerPdfsDeMensaje, PRESUPUESTO_LECTURA_MENSAJE_MS, type DepsLecturaMensaje, type PdfDeMensaje } from "./lecturaCompartida";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 27, 12, 0, 0);
const UID = "uid-sintetico-aaaa";
const FRENO = `${COLECCION_FRENO}/${UID}`;
const pdf = (n: string): PdfDeMensaje => ({ nombre: n, buffer: Buffer.from(`%PDF-1.4 ${n}`) });
const LISTO = (texto = "texto leído"): ResultadoPdfAislado => ({ ok: true, estado: "listo", texto, paginas: 3, avisos: [] }) as never;
const ESCANEO: ResultadoPdfAislado = { ok: true, estado: "escaneo_pendiente", texto: "", paginas: 7, avisos: [] } as never;
const rechazo = (motivo: string, extra: object = {}): ResultadoPdfAislado => ({ ok: false, motivo, ...extra }) as never;
const VIGILANTE = (causa = "tiempo"): ResultadoPdfAislado => ({ ok: false, motivo: "pdf_excede_limites", causa, cuentaParaFreno: true }) as never;

function montaje(sembrar: Record<string, unknown> = {}) {
  const db = createMockAdminDb();
  db.reset(sembrar);
  db.atomico(true);
  const lineas: string[] = [];
  let t = T0;
  const base = (extra: Partial<DepsLecturaMensaje> = {}): DepsLecturaMensaje => ({
    uid: UID, db: db as never, fase: "exploracion", ahora: () => t, registrar: (l) => lineas.push(l), semaforo: crearSemaforo({ programar: () => () => undefined }), ...extra,
  });
  return { db, lineas, base, avanzar: (ms: number) => void (t += ms), snap: () => db.snapshot() as Record<string, { golpes?: number[] }> };
}

describe("lectura normal: texto, escaneo y mapeo de cada rechazo (sin respaldo en proceso)", () => {
  it("sin PDF no se toca nada (ni semáforo, ni freno, ni lector)", async () => {
    const m = montaje(); const ejecutar = vi.fn(); const leerPdf = vi.fn();
    expect(await leerPdfsDeMensaje([], m.base({ semaforo: { ejecutar, estado: () => ({ enCurso: 0, esperando: 0 }) } as never, leerPdf }))).toEqual([]);
    expect(ejecutar).not.toHaveBeenCalled(); expect(leerPdf).not.toHaveBeenCalled(); expect(m.db.contadores().lecturas).toBe(0);
  });
  it("listo → texto con sus páginas; escaneo_pendiente → escaneo con sus páginas", async () => {
    const m = montaje(); const r = [LISTO("hola"), ESCANEO]; let i = 0;
    const out = await leerPdfsDeMensaje([pdf("a.pdf"), pdf("b.pdf")], m.base({ leerPdf: async () => r[i++] }));
    expect(out).toEqual([{ tipo: "texto", texto: "hola", paginas: 3 }, { tipo: "escaneo", paginas: 7 }]);
  });
  const CASOS: [string, ResultadoPdfAislado, string, RegExp][] = [
    ["protegido", rechazo("protegido"), "pdf_protegido", /«x\.pdf» está protegido con contraseña/],
    ["dañado", rechazo("pdf_danado"), "pdf_danado", /«x\.pdf» no es un PDF válido o está dañado/],
    ["texto demasiado largo", rechazo("tope_caracteres"), "pdf_texto_demasiado_largo", /El texto de «x\.pdf» es demasiado largo/],
    ["escaneo largo", rechazo("escaneo_largo"), "pdf_escaneo_largo", /«x\.pdf» es un escaneo de más de 20 páginas/],
    ["pesado o complejo (vigilante)", VIGILANTE("memoria"), "pdf_excede_limites", /«x\.pdf» es demasiado pesado o complejo/],
  ];
  for (const [nombre, res, codigo, texto] of CASOS) {
    it(`${nombre} → 400 ${codigo}, con su texto y sin llamar al modelo (el lector es lo único que se invoca)`, async () => {
      const m = montaje();
      const [r] = await leerPdfsDeMensaje([pdf("x.pdf")], m.base({ leerPdf: async () => res }));
      expect(r).toMatchObject({ tipo: "rechazo", status: 400, codigo }); expect((r as { mensaje: string }).mensaje).toMatch(texto);
    });
  }
  it("un motivo desconocido del lector nunca se muestra tal cual: «problema de nuestra parte» (503)", async () => {
    const m = montaje();
    const [r] = await leerPdfsDeMensaje([pdf("x.pdf")], m.base({ leerPdf: async () => rechazo("algo_nuevo_inventado") }));
    expect(r).toMatchObject({ tipo: "rechazo", status: 503, codigo: "pdf_problema_nuestro", mensaje: "Hubo un problema de nuestra parte. Inténtalo en unos minutos." });
  });
  it("un motivo desconocido deja la línea `resultado=motivo_desconocido` (y NUNCA el motivo, aunque traiga saltos de línea o «=»)", async () => {
    const m = montaje();
    await leerPdfsDeMensaje([pdf("x.pdf")], m.base({ leerPdf: async () => rechazo("motivo-secreto-sintetico\nresultado=ocupado fase=x") }));
    expect(m.lineas).toContain("[adjuntos] pdf resultado=motivo_desconocido fase=exploracion pdfs=1");
    expect(m.lineas.join("\n")).not.toMatch(/secreto-sintetico|resultado=ocupado fase=x/);
  });
  it("el lector no disponible (infraestructura) → 503 «problema de nuestra parte», SIN leer el PDF en proceso, y se deja la clase en el registro", async () => {
    const m = montaje(); const leerPdf = vi.fn(async () => { throw new LectorPdfNoDisponible("sin_medicion"); });
    const out = await leerPdfsDeMensaje([pdf("x.pdf"), pdf("y.pdf")], m.base({ leerPdf }));
    expect(out.map((o) => (o as { codigo: string }).codigo)).toEqual(["pdf_problema_nuestro", "pdf_problema_nuestro"]);
    expect(leerPdf).toHaveBeenCalledTimes(2);
    expect(m.lineas.join("\n")).toMatch(/resultado=lector_no_disponible fase=exploracion pdfs=2 clase=LectorPdfNoDisponible/);
  });
});

describe("semáforo: UNA toma por mensaje, lectura en serie, y «ocupado» honesto", () => {
  it("3 PDF → una sola llamada a ejecutar; nunca dos lecturas a la vez; mismo orden de salida", async () => {
    const m = montaje(); let activos = 0; let maximo = 0; let n = 0;
    const ejecutar = vi.fn(async (f: () => Promise<unknown>) => f());
    const out = await leerPdfsDeMensaje([pdf("a"), pdf("b"), pdf("c")], m.base({
      semaforo: { ejecutar, estado: () => ({ enCurso: 0, esperando: 0 }) } as unknown as Semaforo,
      leerPdf: async () => { activos++; maximo = Math.max(maximo, activos); await new Promise((r) => setImmediate(r)); activos--; return LISTO(`t${++n}`); },
    }));
    expect(ejecutar).toHaveBeenCalledTimes(1); expect(maximo).toBe(1);
    expect(out.map((o) => (o as { texto: string }).texto)).toEqual(["t1", "t2", "t3"]);
  });
  it("ocupado (otro mensaje tiene el único cupo y la espera se agota) → 503 con el texto aprobado y Retry-After; NO se lee nada", async () => {
    const m = montaje(); const leerPdf = vi.fn();
    const programadas: (() => void)[] = [];
    const sem = crearSemaforo({ programar: (cb) => (programadas.push(cb), () => undefined) });
    let soltar!: () => void;
    const ocupante = sem.ejecutar(() => new Promise<void>((r) => (soltar = r)));
    const p = leerPdfsDeMensaje([pdf("a.pdf"), pdf("b.pdf")], m.base({ semaforo: sem, leerPdf }));
    await new Promise((r) => setImmediate(r)); programadas.forEach((cb) => cb()); // vence la espera
    const out = await p;
    expect(out).toHaveLength(2);
    for (const o of out) expect(o).toEqual({ tipo: "rechazo", status: 503, codigo: "pdf_ocupado", mensaje: "Estamos leyendo otros documentos en este momento y no alcanzamos a leer el tuyo. Vuelve a enviar tu mensaje en unos segundos.", headers: { "Retry-After": "5" } });
    expect(leerPdf).not.toHaveBeenCalled(); soltar(); await ocupante;
    expect(m.lineas.join("\n")).toMatch(/resultado=ocupado fase=exploracion pdfs=2$/m);
  });
  it("SIN BLOQUEO MUTUO: llamada desde código que YA tiene el semáforo (cupo 1) → «ocupado» al agotarse la espera, no se queda colgada ni lee", async () => {
    const m = montaje(); const leerPdf = vi.fn(); const programadas: (() => void)[] = [];
    const sem = crearSemaforo({ programar: (cb) => (programadas.push(cb), () => undefined) });
    const salida = await sem.ejecutar(async () => {
      const p = leerPdfsDeMensaje([pdf("a.pdf")], m.base({ semaforo: sem, leerPdf }));
      await new Promise((r) => setImmediate(r)); programadas.forEach((cb) => cb());
      return p;
    });
    expect(salida[0]).toMatchObject({ tipo: "rechazo", codigo: "pdf_ocupado" }); expect(leerPdf).not.toHaveBeenCalled();
  });
  it("tras ocupado el cupo no queda tomado (la siguiente lectura pasa)", async () => {
    const m = montaje(); const sem = crearSemaforo({ programar: () => () => undefined });
    await leerPdfsDeMensaje([pdf("a")], m.base({ semaforo: sem, leerPdf: async () => LISTO() }));
    expect(sem.estado()).toEqual({ enCurso: 0, esperando: 0 });
  });
});

describe("presupuesto de lectura por mensaje (30 s)", () => {
  it("el presupuesto es 30 000 ms", () => expect(PRESUPUESTO_LECTURA_MENSAJE_MS).toBe(30_000));
  it("si el primero consume el presupuesto, el resto se rechaza con «demasiados PDF pesados» y el primero conserva su resultado", async () => {
    const m = montaje(); const leerPdf = vi.fn(async () => { m.avanzar(31_000); return LISTO("primero"); });
    const out = await leerPdfsDeMensaje([pdf("a"), pdf("b"), pdf("c")], m.base({ leerPdf }));
    expect(leerPdf).toHaveBeenCalledTimes(1);
    expect(out[0]).toMatchObject({ tipo: "texto", texto: "primero" });
    for (const o of out.slice(1)) expect(o).toEqual({ tipo: "rechazo", status: 400, codigo: "pdf_demasiados_pesados", mensaje: "Tu mensaje trae demasiados PDF pesados. Envíalos en mensajes separados." });
  });
  it("justo por debajo del presupuesto (29,9 s) todavía se lee el siguiente; el borde exacto (30 s) ya no", async () => {
    let m = montaje(); let n = 0;
    let out = await leerPdfsDeMensaje([pdf("a"), pdf("b")], m.base({ leerPdf: async () => { n++; m.avanzar(29_900); return LISTO(); } }));
    expect(n).toBe(2); expect(out.every((o) => o.tipo === "texto")).toBe(true);
    m = montaje(); n = 0;
    out = await leerPdfsDeMensaje([pdf("a"), pdf("b")], m.base({ leerPdf: async () => { n++; m.avanzar(30_000); return LISTO(); } }));
    expect(n).toBe(1); expect(out[1]).toMatchObject({ tipo: "rechazo", codigo: "pdf_demasiados_pesados" });
  });
  it("el tiempo de una lectura que LANZA también cuenta", async () => {
    const m = montaje(); let n = 0;
    const out = await leerPdfsDeMensaje([pdf("a"), pdf("b")], m.base({ leerPdf: async () => { n++; m.avanzar(31_000); throw new LectorPdfNoDisponible("sin_medicion"); } }));
    expect(n).toBe(1); expect(out[1]).toMatchObject({ codigo: "pdf_demasiados_pesados" });
  });
});

describe("freno por persona (mismo documento y misma regla que `registrar`)", () => {
  const TRES = { [FRENO]: { golpes: [T0 - 3 * H, T0 - 2 * H, T0 - H] } };
  it("bloqueada: NO se toma el semáforo ni se lanza el lector; todos los PDF reciben 429 con el texto de la pausa y los segundos reales", async () => {
    const m = montaje(TRES); const leerPdf = vi.fn(); const ejecutar = vi.fn();
    const out = await leerPdfsDeMensaje([pdf("a"), pdf("b")], m.base({ leerPdf, semaforo: { ejecutar, estado: () => ({ enCurso: 0, esperando: 0 }) } as never }));
    for (const o of out) expect(o).toEqual({ tipo: "rechazo", status: 429, codigo: "pdf_pausado", mensaje: textoRechazo("pdf_pausado"), headers: { "Retry-After": String(21 * 3600) } });
    expect(leerPdf).not.toHaveBeenCalled(); expect(ejecutar).not.toHaveBeenCalled();
    expect(m.snap()[FRENO]!.golpes).toHaveLength(3); // el bloqueo no suma golpes
  });
  it("2 golpes vigentes no bloquean; con las marcas vencidas (más de 24 h) tampoco", async () => {
    for (const golpes of [[T0 - 2 * H, T0 - H], [T0 - 30 * H, T0 - 29 * H, T0 - 28 * H]]) {
      const m = montaje({ [FRENO]: { golpes } });
      const [r] = await leerPdfsDeMensaje([pdf("a")], m.base({ leerPdf: async () => LISTO() }));
      expect(r.tipo).toBe("texto");
    }
  });
  it("no se puede leer el freno → nada se lanza y es un problema NUESTRO (nunca se asume «sin bloqueo»)", async () => {
    const m = montaje(); const leerPdf = vi.fn();
    const dbRoto = { ...m.db, collection: (n: string) => (n === COLECCION_FRENO ? { doc: () => ({ get: async () => { throw new Error("secreto-sintetico-uid"); } }) } : m.db.collection(n)), runTransaction: m.db.runTransaction.bind(m.db) } as never;
    const [r] = await leerPdfsDeMensaje([pdf("a")], m.base({ db: dbRoto, leerPdf }));
    expect(r).toMatchObject({ tipo: "rechazo", status: 503, codigo: "pdf_problema_nuestro" }); expect(leerPdf).not.toHaveBeenCalled();
    expect(m.lineas.join("\n")).toMatch(/resultado=freno_no_leido fase=exploracion pdfs=1 clase=Error/); expect(m.lineas.join("\n")).not.toContain("secreto-sintetico-uid");
  });
  it("un rechazo del VIGILANTE (cuentaParaFreno) anota UN golpe en la misma colección y con la misma regla (se conservan las últimas 3 y el campo de auditoría)", async () => {
    const m = montaje({ [FRENO]: { golpes: [T0 - 5 * H], desbloqueadoEnMs: 99 } });
    const [r] = await leerPdfsDeMensaje([pdf("a")], m.base({ leerPdf: async () => VIGILANTE("salida") }));
    expect(r).toMatchObject({ codigo: "pdf_excede_limites" });
    expect(m.snap()[FRENO]).toEqual({ golpes: [T0 - 5 * H, T0], desbloqueadoEnMs: 99 });
  });
  it("un rechazo que NO cuenta para el freno (cuentaParaFreno=false) no anota golpe", async () => {
    const m = montaje();
    await leerPdfsDeMensaje([pdf("a")], m.base({ leerPdf: async () => ({ ok: false, motivo: "pdf_excede_limites", causa: "otro", cuentaParaFreno: false }) as never }));
    expect(m.snap()[FRENO]).toBeUndefined();
  });
  it("H-V177 (opción 3) de punta a punta: dos «otro» seguidos devueltos por el lector con cuentaParaFreno=true anotan UN golpe", async () => {
    const m = montaje();
    await leerPdfsDeMensaje([pdf("a")], m.base({ leerPdf: async () => ({ ok: false, motivo: "pdf_excede_limites", causa: "otro", cuentaParaFreno: true }) as never }));
    expect(m.snap()[FRENO]!.golpes).toEqual([T0]);
  });
  it("el golpe que completa 3 bloquea los PDF SIGUIENTES del mismo mensaje (no se lanzan) y los golpes se anotan juntos", async () => {
    const m = montaje({ [FRENO]: { golpes: [T0 - 2 * H, T0 - H] } }); const leerPdf = vi.fn(async () => VIGILANTE("tiempo"));
    const out = await leerPdfsDeMensaje([pdf("a"), pdf("b"), pdf("c")], m.base({ leerPdf }));
    expect(leerPdf).toHaveBeenCalledTimes(1);
    expect(out[0]).toMatchObject({ codigo: "pdf_excede_limites" });
    for (const o of out.slice(1)) expect(o).toMatchObject({ status: 429, codigo: "pdf_pausado" });
    expect(m.snap()[FRENO]!.golpes).toEqual([T0 - 2 * H, T0 - H, T0]);
  });
  it("si anotar el golpe falla, lo ya decidido no cambia y queda el registro con la clase", async () => {
    const m = montaje(); m.db.failUpdateOn(FRENO);
    const [r] = await leerPdfsDeMensaje([pdf("a")], m.base({ leerPdf: async () => VIGILANTE() }));
    expect(r).toMatchObject({ codigo: "pdf_excede_limites" });
    expect(m.lineas.join("\n")).toMatch(/resultado=golpe_no_anotado fase=exploracion pdfs=1 clase=/);
  });
  it("el freno es POR PERSONA: los golpes de otra no bloquean", async () => {
    const m = montaje({ [`${COLECCION_FRENO}/otra-persona`]: { golpes: [T0 - 3 * H, T0 - 2 * H, T0 - H] } });
    const [r] = await leerPdfsDeMensaje([pdf("a")], m.base({ leerPdf: async () => LISTO() }));
    expect(r.tipo).toBe("texto");
  });
});

describe("registro: solo clase, estado y fase (nunca nombres, ids ni contenido)", () => {
  it("ninguna línea trae el nombre del archivo, el uid ni el texto leído", async () => {
    const m = montaje();
    await leerPdfsDeMensaje([pdf("Contrato-secreto-sintetico.pdf")], m.base({ leerPdf: async () => LISTO("contenido-secreto-sintetico") }));
    await leerPdfsDeMensaje([pdf("Contrato-secreto-sintetico.pdf")], m.base({ leerPdf: async () => { throw new LectorPdfNoDisponible("sin_memoria"); } }));
    const todo = m.lineas.join("\n");
    expect(todo).not.toMatch(/secreto-sintetico|uid-sintetico/);
    for (const l of m.lineas) expect(l).toMatch(/^\[adjuntos\] pdf resultado=[a-z_]+ fase=\w+ pdfs=\d+( golpes=\d+| clase=\w+)?$/);
  });
});

describe("la fase del registro sale de un vocabulario CERRADO (nunca texto de la persona)", () => {
  it("las tres fases del chat se registran tal cual; cualquier otra cosa es «otra»", () => {
    for (const f of FASES_CHAT_REGISTRO) expect(faseParaRegistro(f)).toBe(f);
    for (const mala of ["diagnostico", "", undefined, null, 5, "exploracion\nresultado=ocupado", "fase=x", "EXPLORACION", " exploracion"]) expect(faseParaRegistro(mala as never), String(mala)).toBe("otra");
  });
  it("una fase con saltos de línea y «=» no inyecta una línea falsa en el registro: queda fase=otra en UNA sola línea", async () => {
    const m = montaje();
    await leerPdfsDeMensaje([pdf("a.pdf")], m.base({ fase: "exploracion\nresultado=ocupado fase=hackeada=1", leerPdf: async () => LISTO() }));
    expect(m.lineas).toEqual(["[adjuntos] pdf resultado=leido fase=otra pdfs=1 golpes=0"]);
    expect(m.lineas.join("\n")).not.toMatch(/hackeada/);
  });
  it("sin fase → «otra»", async () => {
    const m = montaje();
    await leerPdfsDeMensaje([pdf("a.pdf")], m.base({ fase: undefined, leerPdf: async () => LISTO() }));
    expect(m.lineas[0]).toMatch(/fase=otra /);
  });
});
