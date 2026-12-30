// lib/moddulo/documentos/registrarDocumento.freno.test.ts
// 1a-1c-2: `pdf_excede_limites` es un rechazo TERMINAL (422, subida rechazada, texto provisional); si lo causó NUESTRO vigilante cuenta en `documentosFreno/{uid}` EN LA MISMA
// transacción que cierra la subida; con 3 golpes en 24 h `registrar` frena ANTES de lanzar el hijo (429, `pdf_pausado`, objeto borrado). `LectorPdfNoDisponible` sigue siendo error
// interno (la subida vuelve a pendiente; nunca lectura en proceso). Firestore simulado con transacciones todo-o-nada; el lector de PDF se inyecta (no se lanza ningún hijo).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { crearPdf } from "./__tests__/fixtures/pdfPrueba";
import { docx, p } from "./__tests__/fixtures/ooxmlPrueba";
import { VIGENCIA_SUBIDA_MS } from "./constantes";
import { COLECCION_FRENO } from "./freno";
import { ingerir as ingerirReal, type DepsIngesta } from "./ingerir";
import { LectorPdfNoDisponible } from "./pdf/errores";
import { esResultadoRegistro, registrarSubida, type DepsRegistrar, type Respuesta } from "./registrarDocumento";
import { crearSemaforo } from "./semaforo";
import { COLECCION_SUBIDAS, rutaSubida, type SubidaPendiente } from "./subidas";
import { textoRechazo } from "./textos";

const H = 60 * 60_000;
const T0 = Date.UTC(2026, 11, 25, 12, 0, 0);
let t = T0;
const db = createMockAdminDb();
let alm = crearAlmacenMemoria(() => t);
const P = "moddulo_projects/p1";
const ID = "b".repeat(32);
const COLABS = [{ uid: "owner", role: "owner" }, { uid: "coco", role: "co-consultant" }];
const lineas: string[] = [];
const PDF = crearPdf({ paginas: ["La educación pública del municipio mejoró durante 2025. ".repeat(6)] });
const DOCX = docx(p("Hola mundo"));
const FRENO = (uid: string) => `${COLECCION_FRENO}/${uid}`;
const sub = (bytes: Buffer, nombre: string, uid: string): SubidaPendiente => ({ uid, nombre, bytesDeclarados: bytes.length, estado: "pendiente", creadaEnMs: t, expiraEnMs: t + VIGENCIA_SUBIDA_MS, leaseHastaMs: null, docId: null });

function escenario(o: { bytes?: Buffer; nombre?: string; uid?: string; freno?: Record<string, unknown> } = {}) {
  const bytes = o.bytes ?? PDF;
  const uid = o.uid ?? "owner";
  db.reset({
    [P]: { name: "Proyecto", userId: "owner", collaborators: COLABS },
    [`${P}/${COLECCION_SUBIDAS}/${ID}`]: sub(bytes, o.nombre ?? "Informe.pdf", uid),
    ...(o.freno ? o.freno : {}),
  });
  db.atomico(true);
  db.rechazarUndefined(true);
  alm = crearAlmacenMemoria(() => t);
  alm.poner(rutaSubida(uid, "p1", ID), bytes);
  lineas.length = 0;
}
const snap = () => db.snapshot() as Record<string, unknown>;
const subida = () => snap()[`${P}/${COLECCION_SUBIDAS}/${ID}`] as SubidaPendiente;
const freno = (uid = "owner") => snap()[FRENO(uid)] as { golpes: number[] } | undefined;

/** `registrar` con el lector de PDF inyectado (la app solo tiene la lectura aislada; aquí se simula su resultado). */
const leyendo = (leerPdf: DepsIngesta["leerPdf"]) => vi.fn((b: Buffer, di: DepsIngesta = {}) => ingerirReal(b, { ...di, leerPdf }));
const rechazoVigilante = (causa: "tiempo" | "memoria" | "salida" | "otro", cuenta: boolean) => async () => ({ ok: false as const, motivo: "pdf_excede_limites" as const, causa, cuentaParaFreno: cuenta });
const LISTO = async () => ({ ok: true as const, estado: "listo" as const, texto: "texto leído", paginas: 1, avisos: [] });
const deps = (extra: Partial<DepsRegistrar> = {}): DepsRegistrar => ({
  db: db as never, almacen: alm.almacen, semaforo: crearSemaforo({ programar: () => () => undefined }), ahora: () => t, registrar: (l) => lineas.push(l), rssMB: () => 100, pdfHabilitado: true, ...extra,
});
const ir = (uid = "owner", extra: Partial<DepsRegistrar> = {}): Promise<Respuesta> => registrarSubida({ proyectoId: "p1", uid, subidaId: ID }, deps(extra));

beforeEach(() => {
  t = T0;
});

describe("rechazo TERMINAL del vigilante: 422, subida rechazada, objeto borrado y golpe en el freno", () => {
  for (const causa of ["tiempo", "memoria", "salida"] as const) {
    it(`${causa}: 422 pdf_excede_limites con su texto; la subida queda rechazada y el golpe se anota`, async () => {
      escenario();
      const ingerir = leyendo(rechazoVigilante(causa, true));
      const r = await ir("owner", { ingerir });
      expect([r.status, r.body.error, r.body.texto]).toEqual([422, "pdf_excede_limites", textoRechazo("pdf_excede_limites")]);
      expect(subida()).toMatchObject({ estado: "rechazada", motivo: "pdf_excede_limites", leaseHastaMs: null });
      expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
      expect(freno()).toEqual({ golpes: [T0] });
      expect(lineas.at(-1)).toMatch(/resultado=pdf_excede_limites$/);
      expect(esResultadoRegistro("pdf_excede_limites")).toBe(true);
      expect(Object.keys(snap()).some((k) => k.includes("/documentos/d_"))).toBe(false); // nada se registró como documento
    });
  }
  it("«otro» (con su reintento ya agotado): TAMBIÉN 422 terminal, pero NO cuenta para el freno", async () => {
    escenario();
    const r = await ir("owner", { ingerir: leyendo(rechazoVigilante("otro", false)) });
    expect([r.status, r.body.error]).toEqual([422, "pdf_excede_limites"]);
    expect(subida()).toMatchObject({ estado: "rechazada", motivo: "pdf_excede_limites" });
    expect(snap()[FRENO("owner")]).toBeUndefined();
  });
  it("un rechazo de DOMINIO (protegido, dañado, demasiado texto) NO cuenta para el freno", async () => {
    for (const motivo of ["protegido", "pdf_danado", "tope_caracteres", "escaneo_largo"]) {
      escenario();
      const r = await ir("owner", { ingerir: leyendo((async () => ({ ok: false, motivo })) as never) });
      expect([r.status, r.body.error], motivo).toEqual([422, motivo]);
      expect(snap()[FRENO("owner")], motivo).toBeUndefined();
    }
  });
  it("el golpe y el cierre son UNA transacción: si falla la escritura de la subida, tampoco queda el golpe y la subida vuelve a pendiente", async () => {
    escenario();
    db.failUpdateOn(`${P}/${COLECCION_SUBIDAS}/${ID}`);
    await expect(ir("owner", { ingerir: leyendo(rechazoVigilante("tiempo", true)) })).rejects.toThrow();
    expect(snap()[FRENO("owner")]).toBeUndefined();
    expect(subida().estado).not.toBe("rechazada");
    expect(subida().motivo ?? null).toBeNull();
  });
  it("si falla la escritura del freno, la subida tampoco queda rechazada (todo o nada)", async () => {
    escenario();
    db.failUpdateOn(FRENO("owner"));
    await expect(ir("owner", { ingerir: leyendo(rechazoVigilante("memoria", true)) })).rejects.toThrow();
    expect(subida().estado).not.toBe("rechazada");
    expect(subida().motivo ?? null).toBeNull(); // la subida NO quedó marcada con el motivo aunque luego se haya liberado
    expect(snap()[FRENO("owner")]).toBeUndefined();
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true); // el objeto se conserva para reintentar
  });
  it("cada golpe se suma a los anteriores y solo se guardan los 3 últimos", async () => {
    escenario({ freno: { [FRENO("owner")]: { golpes: [T0 - 5 * H, T0 - 4 * H] } } });
    await ir("owner", { ingerir: leyendo(rechazoVigilante("tiempo", true)) });
    expect(freno()!.golpes).toEqual([T0 - 5 * H, T0 - 4 * H, T0]);
    // Un cuarto: ya estaba bloqueada, así que no llega al hijo; se prueba con 2 vigentes + 1 vencida.
    escenario({ freno: { [FRENO("owner")]: { golpes: [T0 - 30 * H, T0 - 2 * H, T0 - H] } } });
    await ir("owner", { ingerir: leyendo(rechazoVigilante("salida", true)) });
    expect(freno()!.golpes).toEqual([T0 - 2 * H, T0 - H, T0]);
  });
  it("conserva el campo de auditoría del desbloqueo manual al anotar un golpe", async () => {
    escenario({ freno: { [FRENO("owner")]: { golpes: [], desbloqueadoEnMs: T0 - 99 } } });
    await ir("owner", { ingerir: leyendo(rechazoVigilante("tiempo", true)) });
    expect(freno()).toEqual({ golpes: [T0], desbloqueadoEnMs: T0 - 99 });
  });
  it("un reintento sobre la subida ya rechazada contesta lo mismo (422), sin repetir nada ni sumar otro golpe", async () => {
    escenario();
    await ir("owner", { ingerir: leyendo(rechazoVigilante("tiempo", true)) });
    const ingerir = leyendo(LISTO);
    const r = await ir("owner", { ingerir });
    expect([r.status, r.body.error]).toEqual([422, "pdf_excede_limites"]);
    expect(ingerir).not.toHaveBeenCalled();
    expect(freno()!.golpes).toHaveLength(1);
  });
});

describe("el hijo NO disponible es error interno: la subida vuelve a pendiente, el objeto se conserva y NO hay lectura en proceso ni golpe", () => {
  it("LectorPdfNoDisponible → 500 (la ruta responde error_interno), subida pendiente, sin golpe", async () => {
    escenario();
    const enProceso = vi.fn();
    const ingerir = leyendo((async () => { throw new LectorPdfNoDisponible("sin_medicion"); }) as never);
    await expect(ir("owner", { ingerir })).rejects.toThrow("ingesta_interna");
    expect(subida()).toMatchObject({ estado: "pendiente", leaseHastaMs: null });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true);
    expect(snap()[FRENO("owner")]).toBeUndefined();
    expect(enProceso).not.toHaveBeenCalled();
    expect(lineas.join("\n")).toMatch(/resultado=lector_no_disponible/);
  });
});

describe("freno por persona: con 3 golpes en 24 h, `registrar` NO lanza el hijo (429 pdf_pausado)", () => {
  const TRES = { [FRENO("owner")]: { golpes: [T0 - 3 * H, T0 - 2 * H, T0 - H] } };
  it("429 con texto, Retry-After hasta que el más viejo salga de la ventana; subida rechazada con motivo pdf_pausado y objeto borrado; ni descarga ni ingesta", async () => {
    escenario({ freno: TRES });
    const ingerir = leyendo(LISTO);
    const r = await ir("owner", { ingerir });
    expect(r.status).toBe(429);
    expect(r.body).toMatchObject({ error: "pdf_pausado", texto: textoRechazo("pdf_pausado"), reintentarEnSegundos: 21 * 3600 });
    expect(r.headers).toEqual({ "Retry-After": String(21 * 3600) });
    expect(subida()).toMatchObject({ estado: "rechazada", motivo: "pdf_pausado" });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
    expect(alm.llamadas.descargar).toBe(0);
    expect(ingerir).not.toHaveBeenCalled();
    expect(freno()!.golpes).toHaveLength(3); // el bloqueo no suma golpes
    expect(lineas.at(-1)).toMatch(/tipo=pdf .*resultado=pdf_pausado$/);
    expect(esResultadoRegistro("pdf_pausado")).toBe(true);
  });
  it("el texto de pdf_pausado es el aprobado (provisional) y no suena a acusación", () => {
    expect(textoRechazo("pdf_pausado")).toBe("Por ahora no se pueden subir más PDF desde tu cuenta: varios de los últimos no se pudieron procesar. Vuelve a intentarlo más tarde o sube el documento en Word, Excel o texto.");
    expect(textoRechazo("pdf_pausado")).not.toMatch(/ataque|abuso|culpa|infracci|sospech|prohib|bloquead/i);
  });
  it("un reintento sobre esa misma subida contesta 429 de nuevo (con el Retry-After vigente), sin lanzar nada", async () => {
    escenario({ freno: TRES });
    await ir("owner", { ingerir: leyendo(LISTO) });
    t = T0 + 1 * H;
    const ingerir = leyendo(LISTO);
    const r = await ir("owner", { ingerir });
    expect(r.status).toBe(429);
    expect(r.headers).toEqual({ "Retry-After": String(20 * 3600) });
    expect(ingerir).not.toHaveBeenCalled();
  });
  it("cuando el más viejo cumple 24 h el bloqueo termina y el PDF se procesa", async () => {
    t = T0 + 21 * H + 1; // la subida se crea ya en ese momento (vigencia de 30 min); las marcas del freno siguen siendo las de T0
    escenario({ freno: TRES });
    const r = await ir("owner", { ingerir: leyendo(LISTO) });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ tipo: "pdf" });
  });
  it("2 golpes vigentes NO bloquean; con las marcas de más de 24 h tampoco", async () => {
    escenario({ freno: { [FRENO("owner")]: { golpes: [T0 - 2 * H, T0 - H] } } });
    expect((await ir("owner", { ingerir: leyendo(LISTO) })).status).toBe(201);
    escenario({ freno: { [FRENO("owner")]: { golpes: [T0 - 30 * H, T0 - 29 * H, T0 - 28 * H] } } });
    expect((await ir("owner", { ingerir: leyendo(LISTO) })).status).toBe(201);
  });
  it("solo frena PDF: un Word de la misma persona bloqueada se procesa", async () => {
    escenario({ bytes: DOCX, nombre: "Informe.docx", freno: TRES });
    const r = await ir("owner");
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ tipo: "docx" });
  });
  it("el freno es POR PERSONA: la otra no queda bloqueada por los golpes del dueño", async () => {
    escenario({ uid: "coco", freno: TRES });
    const r = await ir("coco", { ingerir: leyendo(LISTO) });
    expect(r.status).toBe(201);
  });
  it("con el PDF apagado sigue siendo pdf_apagado (el freno ni se consulta)", async () => {
    escenario({ freno: TRES });
    const r = await ir("owner", { pdfHabilitado: false });
    expect([r.status, r.body.error]).toEqual([422, "pdf_apagado"]);
  });
  it("un documento de freno dañado se trata como sin golpes (no bloquea ni lanza)", async () => {
    escenario({ freno: { [FRENO("owner")]: { golpes: "no-es-un-arreglo" } } });
    expect((await ir("owner", { ingerir: leyendo(LISTO) })).status).toBe(201);
  });
});
