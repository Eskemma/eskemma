// lib/moddulo/documentos/registrarDocumento.pausaTerminada.test.ts
// 1a-1c-3a (observación A): una subida YA rechazada con `pdf_pausado` no puede contestar 429 con `Retry-After: 1` para siempre. Mientras el bloqueo siga: 429 con los segundos reales
// (hacia arriba, mínimo 1). Cuando termina: 410 `pdf_pausa_terminada` («sube el archivo otra vez»). Vale para el atajo de «ya rechazada» y para el reclamo T1 (`reclamo.razon`).
// Reloj inyectado, incluido el borde exacto en que vence el bloqueo. Sin hijo ni red.
import { beforeEach, describe, expect, it } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { crearPdf } from "./__tests__/fixtures/pdfPrueba";
import { FRENO_PDF_VENTANA_MS } from "./constantes";
import { COLECCION_FRENO } from "./freno";
import { esResultadoRegistro, registrarSubida, type DepsRegistrar, type Respuesta } from "./registrarDocumento";
import { crearSemaforo } from "./semaforo";
import { COLECCION_SUBIDAS, rutaSubida, type SubidaPendiente } from "./subidas";
import { textoRechazo } from "./textos";

const H = 60 * 60_000;
const T0 = Date.UTC(2026, 11, 27, 12, 0, 0);
const GOLPE = T0; // el golpe más viejo; el bloqueo vence en GOLPE + 24 h
const VENCE = GOLPE + FRENO_PDF_VENTANA_MS;
const P = "moddulo_projects/p1";
const ID = "c".repeat(32);
const FRENO = `${COLECCION_FRENO}/owner`;
const PDF = crearPdf({ paginas: ["La educación pública del municipio mejoró durante 2025. ".repeat(6)] });
const db = createMockAdminDb();
let t = T0;
const lineas: string[] = [];

function escenario(estadoSub: Partial<SubidaPendiente> = {}) {
  db.reset({
    [P]: { name: "Proyecto", userId: "owner", collaborators: [{ uid: "owner", role: "owner" }] },
    [`${P}/${COLECCION_SUBIDAS}/${ID}`]: { uid: "owner", nombre: "Informe.pdf", bytesDeclarados: PDF.length, estado: "rechazada", motivo: "pdf_pausado", creadaEnMs: T0, expiraEnMs: T0 + 30 * 60_000, leaseHastaMs: null, ...estadoSub } as SubidaPendiente,
    [FRENO]: { golpes: [GOLPE, GOLPE + 1 * H, GOLPE + 2 * H] },
  });
  db.atomico(true);
  lineas.length = 0;
}
const ir = (extra: Partial<DepsRegistrar> = {}): Promise<Respuesta> => {
  const alm = crearAlmacenMemoria(() => t);
  return registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, { db: db as never, almacen: alm.almacen, semaforo: crearSemaforo({ programar: () => () => undefined }), ahora: () => t, registrar: (l) => lineas.push(l), rssMB: () => 100, pdfHabilitado: true, ...extra });
};
beforeEach(() => void (t = T0 + 3 * H));

describe("A: subida ya rechazada con pdf_pausado (atajo de «ya rechazada»)", () => {
  it("mientras el bloqueo siga: 429 con los segundos REALES hacia arriba (no 1)", async () => {
    escenario();
    t = VENCE - 90 * 60_000 - 500; // faltan 1 h 30 min y 0,5 s → 5 401 s
    const r = await ir();
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ error: "pdf_pausado", reintentarEnSegundos: 5401 });
    expect(r.headers).toEqual({ "Retry-After": "5401" });
  });
  it("redondeo hacia arriba, mínimo 1: a 1 ms de vencer → 1; a 1 500 ms → 2", async () => {
    escenario(); t = VENCE - 1;
    expect((await ir()).headers).toEqual({ "Retry-After": "1" });
    escenario(); t = VENCE - 1500;
    expect((await ir()).headers).toEqual({ "Retry-After": "2" });
  });
  it("BORDE EXACTO: en el instante en que el golpe cumple 24 h el bloqueo terminó → 410 con el texto nuevo, sin Retry-After", async () => {
    escenario(); t = VENCE;
    const r = await ir();
    expect(r.status).toBe(410);
    expect(r.body).toEqual({ error: "pdf_pausa_terminada", texto: "Ya puedes volver a intentarlo. Sube el archivo otra vez." });
    expect(r.headers).toBeUndefined();
    expect(textoRechazo("pdf_pausa_terminada")).toBe("Ya puedes volver a intentarlo. Sube el archivo otra vez.");
  });
  it("después del vencimiento sigue siendo 410, y no cambia la subida ni suma golpes", async () => {
    escenario(); t = VENCE + 5 * H;
    const antes = JSON.stringify(db.snapshot());
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([410, "pdf_pausa_terminada"]);
    expect(JSON.stringify(db.snapshot())).toBe(antes);
  });
  it("sin documento de freno (o dañado) el bloqueo ya no existe → 410, no 429", async () => {
    escenario(); db.seed(FRENO, { golpes: "no-es-un-arreglo" });
    expect((await ir()).status).toBe(410);
  });
  it("un rechazo guardado distinto de pdf_pausado sigue siendo 422 con su texto", async () => {
    escenario({ motivo: "pdf_excede_limites" });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([422, "pdf_excede_limites"]);
  });
});

describe("A: el mismo cambio cubre el atajo T1 (reclamo.razon: otro proceso cerró la subida entre la lectura y el reclamo)", () => {
  /** La subida está «pendiente» al leerla y «rechazada» cuando T1 la reclama: el semáforo (que se toma entre ambos pasos) la cierra. */
  const conCarrera = (): Partial<DepsRegistrar> => ({
    semaforo: { ejecutar: async (f: () => Promise<Respuesta>) => { db.seed(`${P}/${COLECCION_SUBIDAS}/${ID}`, { uid: "owner", nombre: "Informe.pdf", bytesDeclarados: PDF.length, estado: "rechazada", motivo: "pdf_pausado", creadaEnMs: T0, expiraEnMs: VENCE + 30 * 60_000, leaseHastaMs: null }); return f(); } } as never,
  });
  it("bloqueo vigente → 429 con segundos reales; bloqueo terminado → 410, y la línea de registro lo dice", async () => {
    escenario({ estado: "pendiente", motivo: undefined, expiraEnMs: VENCE + 30 * 60_000 }); t = VENCE - 3000;
    let r = await ir(conCarrera());
    expect([r.status, r.headers?.["Retry-After"]]).toEqual([429, "3"]);
    expect(lineas.at(-1)).toMatch(/resultado=pdf_pausado$/);
    escenario({ estado: "pendiente", motivo: undefined, expiraEnMs: VENCE + 30 * 60_000 }); t = VENCE;
    r = await ir(conCarrera());
    expect([r.status, r.body.error]).toEqual([410, "pdf_pausa_terminada"]);
    expect(lineas.at(-1)).toMatch(/tipo=ninguno .*resultado=pdf_pausa_terminada$/);
    expect(esResultadoRegistro("pdf_pausa_terminada")).toBe(true);
  });
});

describe("1a-1c-3b (observación a de 3a): si leer el freno FALLA en el atajo T1, la línea de registro conserva su etiqueta (no queda como «error» desconocido)", () => {
  it("leerMarcasFreno lanza → la petición falla, y la línea sale con tipo=ninguno y el motivo guardado (pdf_pausado), sin ids ni mensajes del error", async () => {
    escenario({ estado: "pendiente", motivo: undefined, expiraEnMs: VENCE + 30 * 60_000 });
    t = VENCE - 3000;
    const alm = crearAlmacenMemoria(() => t);
    const roto = { ...db, collection: (n: string) => (n === COLECCION_FRENO ? { doc: () => ({ get: async () => { throw new Error("secreto-sintetico-uid"); } }) } : db.collection(n)), runTransaction: db.runTransaction.bind(db) } as never;
    const semaforoQueCierra = { ejecutar: async (f: () => Promise<Respuesta>) => { db.seed(`${P}/${COLECCION_SUBIDAS}/${ID}`, { uid: "owner", nombre: "Informe.pdf", bytesDeclarados: PDF.length, estado: "rechazada", motivo: "pdf_pausado", creadaEnMs: T0, expiraEnMs: VENCE + 30 * 60_000, leaseHastaMs: null }); return f(); } };
    await expect(registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, { db: roto, almacen: alm.almacen, semaforo: semaforoQueCierra as never, ahora: () => t, registrar: (l) => lineas.push(l), rssMB: () => 100, pdfHabilitado: true })).rejects.toThrow();
    expect(lineas.at(-1)).toMatch(/tipo=ninguno .*resultado=pdf_pausado$/);
    expect(lineas.join("\n")).not.toMatch(/secreto-sintetico|owner/);
  });
});
