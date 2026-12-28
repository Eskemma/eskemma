// lib/moddulo/documentos/registrarDocumento.test.ts
// El recorrido de `registrar` con Firestore simulado (transacciones todo-o-nada) y un almacén en memoria. Cada punto de caída se simula tomando una FOTO del estado
// en ese punto, restaurándola (el proceso murió: sin limpieza) y reintentando con el reloj pasado el lease. Tras cada operación se comprueba el invariante H-V165.
// Límite: el mock modela la transacción, NO su serialización con contención real (bloque R2).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { crearPdf } from "./__tests__/fixtures/pdfPrueba";
import { docx, p } from "./__tests__/fixtures/ooxmlPrueba";
import { BYTES_INICIO_OBJETO, LEASE_REGISTRO_MS, TOPES_PROYECTO, VIGENCIA_SUBIDA_MS } from "./constantes";
import { barrerHuerfanos } from "./barridoHuerfanos";
import { barrerSubidasExpiradas } from "./barridoSubidas";
import { esResultadoRegistro, registrarSubida, RESULTADOS_REGISTRO, type DepsRegistrar, type DocumentoGuardado, type PuntoDeCaida, type Respuesta } from "./registrarDocumento";
import { resumenDeDocumentos, type ResumenDocumentos } from "./resumen";
import { crearSemaforo, Ocupado } from "./semaforo";
import { COLECCION_DOCUMENTOS, COLECCION_RESUMEN, COLECCION_SUBIDAS, rutaDefinitiva, rutaSubida, type SubidaPendiente } from "./subidas";
import { docIdDeHuella, huellaDeBytes } from "./versiones";
import { textoRechazo } from "./textos";

const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);
let t = T0;
const db = createMockAdminDb();
let alm = crearAlmacenMemoria(() => t);
const P = "moddulo_projects/p1";
const ID = "a".repeat(32);
const COLABS = [
  { uid: "owner", role: "owner" },
  { uid: "coco", role: "co-consultant" },
  { uid: "anal", role: "analyst" },
  { uid: "cli", role: "client" },
];
const lineas: string[] = [];
const sub = (o: Partial<SubidaPendiente> = {}): SubidaPendiente => ({
  uid: "owner", nombre: "Informe.docx", bytesDeclarados: 0, estado: "pendiente", creadaEnMs: t, expiraEnMs: t + VIGENCIA_SUBIDA_MS, leaseHastaMs: null, docId: null, ...o,
});
const DOC = docx(p("Hola mundo ") + p("Segunda línea"));
const docIdDe = (b: Buffer) => docIdDeHuella(huellaDeBytes(b));

/** Siembra el proyecto, la subida y su objeto provisional. */
function escenario(o: { bytes?: Buffer; declarado?: number; uid?: string; nombre?: string; subida?: Partial<SubidaPendiente>; proyecto?: Record<string, unknown>; extra?: Record<string, unknown>; subirObjeto?: boolean } = {}) {
  const bytes = o.bytes ?? DOC;
  const uid = o.uid ?? "owner";
  db.reset({
    [P]: { name: "Proyecto", userId: "owner", collaborators: COLABS, ...o.proyecto },
    [`${P}/${COLECCION_SUBIDAS}/${ID}`]: sub({ uid, nombre: o.nombre ?? "Informe.docx", bytesDeclarados: o.declarado ?? bytes.length, ...o.subida }),
    ...o.extra,
  });
  db.atomico(true);
  db.rechazarUndefined(true);
  alm = crearAlmacenMemoria(() => t);
  if (o.subirObjeto !== false) alm.poner(rutaSubida(uid, "p1", ID), bytes);
  lineas.length = 0;
}
const snap = () => db.snapshot() as Record<string, unknown>;
const registros = (prefijo: string) => Object.entries(snap()).filter(([k]) => k.startsWith(`${P}/${prefijo}/`)).map(([k, v]) => ({ id: k.split("/").at(-1)!, ...(v as Record<string, unknown>) }));
const documentos = () => registros(COLECCION_DOCUMENTOS) as unknown as DocumentoGuardado[];
const resumen = () => snap()[`${P}/${COLECCION_RESUMEN}/actual`] as ResumenDocumentos | undefined;
const subida = () => snap()[`${P}/${COLECCION_SUBIDAS}/${ID}`] as SubidaPendiente;
/** H-V165: el resumen guardado SIEMPRE es lo que se recalcula desde la subcolección. */
function invariante() {
  const docs = documentos();
  expect(resumen() ?? { visibles: 0, total: 0 }).toEqual(resumenDeDocumentos(docs));
  const vigentesPorClave = new Map<string, number>();
  for (const d of docs) if (d.estado === "vigente") vigentesPorClave.set(d.nombreClave, (vigentesPorClave.get(d.nombreClave) ?? 0) + 1);
  for (const n of vigentesPorClave.values()) expect(n).toBe(1);
}
const deps = (extra: Partial<DepsRegistrar> = {}): DepsRegistrar => ({
  db: db as never, almacen: alm.almacen, semaforo: crearSemaforo({ programar: () => () => undefined }), ahora: () => t, registrar: (l) => lineas.push(l), rssMB: () => 100, ...extra,
});
const ir = async (uid = "owner", extra: Partial<DepsRegistrar> = {}): Promise<Respuesta> => {
  const r = await registrarSubida({ proyectoId: "p1", uid, subidaId: ID }, deps(extra));
  invariante();
  return r;
};
const docsEnProyecto = (n: number, estado: "vigente" | "quitado" = "vigente", conExtra = false) => {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < n; i++) out[`${P}/${COLECCION_DOCUMENTOS}/d_${String(i).padStart(24, "0")}`] = { docId: `d_${String(i).padStart(24, "0")}`, nombre: `n${i}.txt`, nombreClave: `n${i}.txt`, version: 1, estado };
  out[`${P}/${COLECCION_RESUMEN}/actual`] = { visibles: estado === "vigente" ? n : 0, total: n };
  return conExtra ? out : out;
};

beforeEach(() => {
  t = T0;
});

describe("camino feliz", () => {
  it("201: guarda el documento, el resumen, los dos archivos DEFINITIVOS bajo el uid del DUEÑO y borra el provisional", async () => {
    escenario({ uid: "coco" });
    const r = await ir("coco");
    expect(r.status).toBe(201);
    const docId = docIdDe(DOC);
    expect(r.body).toMatchObject({ duplicado: false, docId, nombre: "Informe.docx", version: 1, estado: "vigente", tipo: "docx", estadoIngesta: "listo" });
    const [d] = documentos();
    expect(d).toMatchObject({ docId, nombreClave: "informe.docx", huella: huellaDeBytes(DOC), bytes: DOC.length, creadoPor: "coco", tieneTexto: true });
    expect(resumen()).toEqual({ visibles: 1, total: 1 });
    expect(subida()).toMatchObject({ estado: "consumida", docId, leaseHastaMs: null });
    // Definitivo bajo el uid del DUEÑO ("owner"), aunque subió el co-consultor.
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId, "original"))).toBe(true);
    expect(alm.leer(rutaDefinitiva("owner", "p1", docId, "original"))!.equals(DOC)).toBe(true);
    expect(alm.leer(rutaDefinitiva("owner", "p1", docId, "texto.txt"))!.toString()).toContain("Hola mundo");
    expect(alm.existe(rutaSubida("coco", "p1", ID))).toBe(false);
    expect(alm.rutas().every((x) => x.startsWith("moddulo/owner/"))).toBe(true);
  });
  it("descarga el objeto UNA sola vez, con la generación fijada, y toma el semáforo UNA vez (ingerir no espera de nuevo)", async () => {
    escenario();
    const semaforo = crearSemaforo({ programar: () => () => undefined });
    const espia = vi.spyOn(semaforo, "ejecutar");
    const ingerir = vi.fn((await import("./ingerir")).ingerir);
    await ir("owner", { semaforo, ingerir });
    expect(alm.llamadas.descargar).toBe(1);
    expect(espia).toHaveBeenCalledTimes(1);
    expect(ingerir.mock.calls[0][1]).toMatchObject({ semaforo: "ya_tomado" });
  });
  it("una línea de registro: tipo, bytes, ms, rssMB y resultado, sin nombres ni ids", async () => {
    escenario({ nombre: "Confidencial.docx" });
    await ir();
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toMatch(/^\[documentos\] ingesta tipo=docx bytes=\d+ ms=\d+ rssMB=100 resultado=ok$/);
    expect(lineas.join("")).not.toMatch(/Confidencial|p1|owner|coco|d_[0-9a-f]{24}|aaaaaaaa/);
  });
});

describe("rol y subida: el mismo 404", () => {
  it("analista, cliente, no colaborador, proyecto sin lista de colaboradores (aun siendo `userId`), papelera, proyecto inexistente, subida ajena e inexistente: el MISMO 404", async () => {
    const cuerpos: string[] = [];
    const caso = async (uid: string, prep: () => void = () => undefined, proyectoId = "p1") => {
      escenario();
      prep();
      const r = await registrarSubida({ proyectoId, uid, subidaId: ID }, deps());
      expect(r.status, uid).toBe(404);
      cuerpos.push(JSON.stringify(r.body));
    };
    await caso("anal");
    await caso("cli");
    await caso("extraño");
    await caso("owner", () => escenario({ proyecto: { collaborators: undefined } }));
    await caso("owner", () => escenario({ proyecto: { deletedAt: { _seconds: 1 } } }));
    await caso("owner", () => undefined, "no-existe");
    await caso("coco", () => escenario({ uid: "owner" })); // subida de OTRA persona
    await caso("owner", () => db.reset({ [P]: { collaborators: COLABS } })); // subida inexistente
    expect(new Set(cuerpos).size).toBe(1);
    expect(cuerpos[0]).toBe(JSON.stringify({ error: "Proyecto no encontrado" }));
    expect(documentos()).toEqual([]);
    expect(subida()).toBeUndefined();
  });
  it("no toca nada en un 404 (ni subida ni objeto)", async () => {
    escenario();
    await registrarSubida({ proyectoId: "p1", uid: "anal", subidaId: ID }, deps());
    expect(subida().estado).toBe("pendiente");
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true);
  });
});

describe("estado de la subida", () => {
  it("vencida → 410 subida_expirada, sin tocar nada", async () => {
    escenario({ subida: { expiraEnMs: T0 - 1 } });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([410, "subida_expirada"]);
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true);
  });
  it("ya consumida (la respuesta se perdió) → 200 duplicado con su docId, sin repetir nada", async () => {
    escenario({ bytes: DOC });
    await ir();
    alm.limpiarLlamadas();
    const r = await ir();
    expect(r).toMatchObject({ status: 200, body: { duplicado: true, docId: docIdDe(DOC), estado: "vigente" } });
    expect(alm.llamadas.descargar).toBe(0);
    expect(documentos()).toHaveLength(1);
  });
  it("ya rechazada → 422 con el mismo motivo", async () => {
    escenario({ bytes: Buffer.from("   "), declarado: 3 });
    const a = await ir();
    const b = await ir();
    expect([a.status, a.body.error]).toEqual([422, "sin_texto"]);
    expect([b.status, b.body.error]).toEqual([422, "sin_texto"]);
  });
  it("registrando con lease VIGENTE → 409 subida_en_curso; con lease VENCIDO se retoma", async () => {
    escenario({ subida: { estado: "registrando", leaseHastaMs: T0 + 1000 } });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([409, "subida_en_curso"]);
    expect(documentos()).toEqual([]);
    t = T0 + 1001;
    const r2 = await ir();
    expect(r2.status).toBe(201);
  });
  it("el lease es el declarado (3 min) y MAYOR que el maxDuration (120 s)", async () => {
    escenario();
    let visto = 0;
    await ir("owner", { punto: (n) => void (n === "reclamada" && (visto = (subida().leaseHastaMs ?? 0) - t)) });
    expect(visto).toBe(LEASE_REGISTRO_MS);
    expect(LEASE_REGISTRO_MS).toBeGreaterThan(120_000);
  });
});

describe("objeto subido: existe y pesa lo anunciado", () => {
  it("sin objeto → 409 archivo_no_subido y la subida SIGUE pendiente (se puede reintentar)", async () => {
    escenario({ subirObjeto: false, declarado: 10 });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([409, "archivo_no_subido"]);
    expect(subida()).toMatchObject({ estado: "pendiente", leaseHastaMs: null });
    expect(lineas[0]).toContain("resultado=archivo_no_subido");
  });
  it("tamaño distinto de lo declarado → 400 archivo_distinto, borra el objeto y deja la subida rechazada", async () => {
    escenario({ declarado: DOC.length + 1 });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([400, "archivo_distinto"]);
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
    expect(subida()).toMatchObject({ estado: "rechazada", motivo: "archivo_distinto" });
    expect(alm.llamadas.descargar).toBe(0);
  });
  it("objeto vacío → 400 vacio", async () => {
    escenario({ bytes: Buffer.alloc(0), declarado: 0 });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([400, "vacio"]);
  });
});

describe("interruptor de emergencia APAGADO (`pdfHabilitado: false`; la constante está encendida desde 1a-1c-4): se rechaza leyendo solo los primeros bytes, ANTES de descargar", () => {
  it("422 pdf_apagado con texto, sin descargar ni ingerir; borra el provisional y deja la subida rechazada", async () => {
    const pdf = crearPdf({ paginas: ["La educación pública mejoró. ".repeat(10)] });
    escenario({ bytes: pdf });
    const ingerir = vi.fn();
    const r = await ir("owner", { ingerir: ingerir as never, pdfHabilitado: false });
    expect([r.status, r.body.error, r.body.texto]).toEqual([422, "pdf_apagado", textoRechazo("pdf_apagado")]);
    expect(alm.llamadas.descargar).toBe(0);
    expect(alm.llamadas.leerInicio).toEqual([BYTES_INICIO_OBJETO]);
    expect(ingerir).not.toHaveBeenCalled();
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
    expect(subida()).toMatchObject({ estado: "rechazada", motivo: "pdf_apagado" });
    expect(lineas[0]).toMatch(/tipo=pdf .*resultado=pdf_apagado$/);
  });
  it("un PDF PEQUEÑO (menos de 32 bytes) también se reconoce por rango", async () => {
    const mini = Buffer.from("%PDF-1.4\n%%EOF\n");
    escenario({ bytes: mini });
    const r = await ir("owner", { pdfHabilitado: false });
    expect(r.body.error).toBe("pdf_apagado");
  });
  it("un texto que solo MENCIONA «%PDF-» no es un PDF y sigue su camino", async () => {
    escenario({ bytes: Buffer.from("Los archivos que empiezan con %PDF- son PDF. Este es texto."), nombre: "nota.txt" });
    expect((await ir()).status).toBe(201);
  });
  it("con la constante encendida (pdfHabilitado) un PDF con texto se procesa", async () => {
    const pdf = crearPdf({ paginas: ["La educación pública del municipio mejoró durante 2025. ".repeat(6)] });
    escenario({ bytes: pdf, nombre: "Informe.pdf" });
    // El lector de PDF EN PROCESO solo se inyecta aquí, para no lanzar un hijo real en esta prueba (la app no tiene ese camino: ver «O3» en ingerir.test.ts).
    const { ingerir: ingerirReal } = await import("./ingerir");
    const { extraerPdf } = await import("./extraerPdf");
    const r = await ir("owner", { pdfHabilitado: true, ingerir: (b, di) => ingerirReal(b, { ...di, leerPdf: (x) => extraerPdf(x) as never }) });
    expect(r).toMatchObject({ status: 201, body: { tipo: "pdf", paginas: 1 } });
  });
});

describe("duplicado: no se mueve ni se extrae nada", () => {
  it("el mismo contenido (aun con otro nombre) → 200 duplicado, sin ingerir ni escribir, provisional borrado y subida consumida", async () => {
    escenario();
    await ir();
    const antes = JSON.stringify(snap()[`${P}/${COLECCION_RESUMEN}/actual`]);
    // Segunda subida del MISMO contenido con otro nombre.
    db.reset({ ...snap(), [`${P}/${COLECCION_SUBIDAS}/${ID}`]: sub({ nombre: "Otro nombre.docx", bytesDeclarados: DOC.length }) });
    alm.poner(rutaSubida("owner", "p1", ID), DOC);
    alm.limpiarLlamadas();
    const ingerir = vi.fn();
    const r = await ir("owner", { ingerir: ingerir as never });
    expect(r).toMatchObject({ status: 200, body: { duplicado: true, docId: docIdDe(DOC) } });
    expect(ingerir).not.toHaveBeenCalled();
    expect(alm.llamadas.guardar).toEqual([]);
    expect(JSON.stringify(resumen())).toBe(antes);
    expect(subida()).toMatchObject({ estado: "consumida", docId: docIdDe(DOC) });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
    expect(lineas.at(-1)).toContain("resultado=duplicado");
  });
});

describe("versiones y nombres", () => {
  const subirOtra = (bytes: Buffer, nombre: string) => {
    db.reset({ ...snap(), [`${P}/${COLECCION_SUBIDAS}/${ID}`]: sub({ nombre, bytesDeclarados: bytes.length }) });
    alm.poner(rutaSubida("owner", "p1", ID), bytes);
  };
  it("mismo nombre y otro contenido → versión 2; la anterior pasa a «anterior» y el resumen cuenta bien", async () => {
    escenario();
    await ir();
    const v2 = docx(p("Otra cosa distinta"));
    subirOtra(v2, "informe.docx"); // mayúsculas distintas: misma clave
    const r = await ir();
    expect(r.body).toMatchObject({ version: 2, docId: docIdDe(v2) });
    const porId = Object.fromEntries(documentos().map((d) => [d.docId, d]));
    expect(porId[docIdDe(DOC)].estado).toBe("anterior");
    expect(porId[docIdDe(v2)]).toMatchObject({ estado: "vigente", version: 2 });
    expect(resumen()).toEqual({ visibles: 1, total: 2 });
  });
  it("H-V166: «Informe.docx» e «Informe.txt» son documentos DISTINTOS (la extensión cuenta): ambos vigentes, versión 1", async () => {
    escenario();
    await ir();
    subirOtra(Buffer.from("Hola texto plano"), "Informe.txt");
    const r = await ir();
    expect(r.body).toMatchObject({ version: 1 });
    expect(documentos().filter((d) => d.estado === "vigente")).toHaveLength(2);
    expect(resumen()).toEqual({ visibles: 2, total: 2 });
  });
});

describe("topes (atómicos con el resumen): nada queda a medias a la vista y los archivos sin documento los recoge el barrido", () => {
  it("39 visibles: pasa y deja 40", async () => {
    escenario({ extra: docsEnProyecto(TOPES_PROYECTO.visibles - 1) });
    expect((await ir()).status).toBe(201);
    expect(resumen()).toEqual({ visibles: 40, total: 40 });
  });
  it("40 visibles → 409 tope_visibles; NO se borran original y texto (los recoge el barrido); subida rechazada; invariante intacto", async () => {
    escenario({ extra: docsEnProyecto(TOPES_PROYECTO.visibles) });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([409, "tope_visibles"]);
    expect(alm.rutas().filter((x) => x.includes("/documentos/d_"))).toHaveLength(2);
    expect(subida()).toMatchObject({ estado: "rechazada", motivo: "tope_visibles" });
    expect(resumen()).toEqual({ visibles: 40, total: 40 });
  });
  it("tope total: 119 pasa y 120 rechaza (cuentan los quitados)", async () => {
    escenario({ extra: docsEnProyecto(TOPES_PROYECTO.total - 1, "quitado") });
    expect((await ir()).status).toBe(201);
    escenario({ extra: docsEnProyecto(TOPES_PROYECTO.total, "quitado") });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([409, "tope_total"]);
  });
  it("tope de versiones por nombre: la 10.ª se acepta y la 11.ª se rechaza", async () => {
    const mismos = (n: number) => {
      const o: Record<string, unknown> = {};
      for (let i = 0; i < n; i++) o[`${P}/${COLECCION_DOCUMENTOS}/d_${String(i).padStart(24, "0")}`] = { docId: `d_${String(i).padStart(24, "0")}`, nombre: "Informe.docx", nombreClave: "informe.docx", version: i + 1, estado: i === n - 1 ? "vigente" : "anterior" };
      o[`${P}/${COLECCION_RESUMEN}/actual`] = { visibles: 1, total: n };
      return o;
    };
    escenario({ extra: mismos(TOPES_PROYECTO.versionesPorNombre - 1) });
    expect((await ir()).body).toMatchObject({ version: 10 });
    escenario({ extra: mismos(TOPES_PROYECTO.versionesPorNombre) });
    expect((await ir()).body.error).toBe("tope_versiones");
  });
});

describe("rechazos del archivo (definitivos) y errores nuestros (se puede reintentar)", () => {
  it("un archivo ilegible → 422 con su código, provisional borrado, subida rechazada, sin documento", async () => {
    escenario({ bytes: Buffer.from([1, 2, 0, 3, 4, 0, 5]) });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([422, "formato_no_admitido"]);
    expect(documentos()).toEqual([]);
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
  });
  it("error_interno de la ingesta → la ruta falla (500), la subida vuelve a pendiente y el objeto SE CONSERVA", async () => {
    escenario();
    const ingerir = vi.fn(async () => ({ ok: false as const, motivo: "error_interno", texto: "x" }));
    await expect(ir("owner", { ingerir: ingerir as never })).rejects.toThrow();
    expect(subida()).toMatchObject({ estado: "pendiente", leaseHastaMs: null });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true);
    expect(documentos()).toEqual([]);
    invariante();
  });
  it("un fallo de memoria nuestro (RangeError) no se vuelve «archivo dañado»: falla y se puede reintentar", async () => {
    escenario();
    const ingerir = vi.fn(async () => { throw new RangeError("Array buffer allocation failed"); });
    await expect(ir("owner", { ingerir: ingerir as never })).rejects.toThrow(RangeError);
    expect(subida().estado).toBe("pendiente");
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true);
    expect(lineas[0]).toContain("resultado=error:RangeError");
    expect(lineas[0]).not.toContain("allocation");
  });
  it("si falla escribir en Storage → falla, sin documento, subida pendiente de nuevo; el reintento funciona", async () => {
    escenario();
    alm.fallos.guardar = () => true;
    await expect(ir()).rejects.toThrow();
    expect(documentos()).toEqual([]);
    expect(subida().estado).toBe("pendiente");
    alm.fallos.guardar = undefined;
    expect((await ir()).status).toBe(201);
  });
  it("si falla la descarga → falla, objeto conservado, reintentable", async () => {
    escenario();
    alm.fallos.descargar = () => true;
    await expect(ir()).rejects.toThrow();
    expect(subida().estado).toBe("pendiente");
    alm.fallos.descargar = undefined;
    expect((await ir()).status).toBe(201);
  });
  it("si falla borrar el provisional al final, el documento queda bien y la respuesta es 201", async () => {
    escenario();
    alm.fallos.borrar = (r) => r.includes("/subidas/");
    const r = await ir();
    expect(r.status).toBe(201);
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true); // queda para el barrido
    expect(subida().estado).toBe("consumida");
  });
});

describe("semáforo ocupado: 503 y todo se conserva", () => {
  it("503 con Retry-After, la subida sigue pendiente (ni reclamada) y el objeto intacto", async () => {
    escenario();
    const semaforo = { ejecutar: async () => { throw new Ocupado(); }, estado: () => ({ enCurso: 1, esperando: 1 }) };
    const r = await ir("owner", { semaforo });
    expect([r.status, r.body.error, r.headers?.["Retry-After"]]).toEqual([503, "ocupado", "5"]);
    expect(subida()).toMatchObject({ estado: "pendiente", leaseHastaMs: null });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true);
    expect(alm.llamadas.descargar).toBe(0);
    expect(lineas[0]).toContain("resultado=ocupado");
  });
  it("el semáforo se toma ANTES de reclamar: mientras se espera, la subida sigue pendiente y sin lease", async () => {
    escenario();
    let estadoAlEntrar: SubidaPendiente | undefined;
    const semaforo = { ejecutar: async <T,>(f: () => Promise<T>) => { estadoAlEntrar = subida(); return f(); }, estado: () => ({ enCurso: 0, esperando: 0 }) };
    await ir("owner", { semaforo });
    expect(estadoAlEntrar).toMatchObject({ estado: "pendiente", leaseHastaMs: null });
  });
  it("tras el 503 la persona reintenta sin volver a subir y funciona", async () => {
    escenario();
    await ir("owner", { semaforo: { ejecutar: async () => { throw new Ocupado(); }, estado: () => ({ enCurso: 0, esperando: 0 }) } });
    expect((await ir()).status).toBe(201);
  });
  it("dos registrar de la misma subida con UN lugar: el segundo ve la subida ya consumida → duplicado, un solo documento", async () => {
    escenario();
    const semaforo = crearSemaforo({ programar: () => () => undefined });
    const [a, b] = await Promise.all([ir("owner", { semaforo }), ir("owner", { semaforo })]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(documentos()).toHaveLength(1);
  });
});

describe("«si se cae aquí»: la foto del estado en cada punto, restaurada, y el reintento deja todo coherente", () => {
  const PUNTOS: PuntoDeCaida[] = ["reclamada", "metadatos", "descargada", "docid_anotado", "ingerida", "original_escrito", "texto_escrito", "tx2_hecha", "provisional_borrado"];
  for (const punto of PUNTOS) {
    it(`se cae en «${punto}»`, async () => {
      escenario();
      let fotoDb: Record<string, unknown> | null = null;
      let fotoAlm: ReturnType<typeof alm.foto> | null = null;
      class Caida extends Error {}
      await expect(
        registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({
          punto: (n) => {
            if (n !== punto) return;
            fotoDb = { ...snap() };
            fotoAlm = alm.foto();
            throw new Caida();
          },
        }))
      ).rejects.toBeInstanceOf(Caida);
      // El proceso murió: se restaura la foto (sin la limpieza que haría el catch) y pasa el lease.
      db.reset(fotoDb!);
      db.atomico(true);
      alm.restaurar(fotoAlm!);
      invariante();
      // Lo que se ve en ese punto: documento y resumen aparecen SOLO si T2 ya se hizo.
      const yaHecho = punto === "tx2_hecha" || punto === "provisional_borrado";
      expect(documentos().length).toBe(yaHecho ? 1 : 0);
      t += LEASE_REGISTRO_MS + 1;
      const r = await ir();
      expect([200, 201]).toContain(r.status);
      expect(documentos()).toHaveLength(1);
      expect(resumen()).toEqual({ visibles: 1, total: 1 });
      expect(subida().estado).toBe("consumida");
      const docId = docIdDe(DOC);
      expect(alm.existe(rutaDefinitiva("owner", "p1", docId, "original"))).toBe(true);
      expect(alm.existe(rutaDefinitiva("owner", "p1", docId, "texto.txt"))).toBe(true);
      // Un reintento más: siempre «duplicado», nunca otro documento.
      const r3 = await ir();
      expect(r3).toMatchObject({ status: 200, body: { duplicado: true } });
      expect(documentos()).toHaveLength(1);
    });
  }
  it("tras caer en «tx2_hecha» el provisional queda y lo recoge el barrido cuando la subida vence", async () => {
    escenario();
    let fotoAlm: ReturnType<typeof alm.foto> | null = null;
    let fotoDb: Record<string, unknown> | null = null;
    await expect(registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ punto: (n) => { if (n === "tx2_hecha") { fotoDb = { ...snap() }; fotoAlm = alm.foto(); throw new Error("caída"); } } }))).rejects.toThrow();
    db.reset(fotoDb!);
    alm.restaurar(fotoAlm!);
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true);
    t += VIGENCIA_SUBIDA_MS + 1;
    await barrerSubidasExpiradas({ db: db as never, bucket: () => ({ file: (r: string) => ({ delete: () => alm.almacen.borrar(r) }) }) as never, proyectoId: "p1", ahora: () => t, registrar: () => undefined });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
    expect(documentos()).toHaveLength(1);
  });
});

describe("atajos baratos y carreras (sin tomar el semáforo cuando no hace falta)", () => {
  const sinSemaforo = () => ({ ejecutar: vi.fn(async () => { throw new Error("no debía tomar el semáforo"); }), estado: () => ({ enCurso: 0, esperando: 0 }) });
  it("subida ajena, consumida, rechazada o vencida: se resuelve ANTES de pedir turno (no gasta el semáforo ni espera)", async () => {
    escenario({ uid: "owner" });
    expect((await registrarSubida({ proyectoId: "p1", uid: "coco", subidaId: ID }, deps({ semaforo: sinSemaforo() }))).status).toBe(404);
    escenario({ subida: { estado: "consumida", docId: docIdDe(DOC) } });
    expect((await registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ semaforo: sinSemaforo() }))).status).toBe(200);
    escenario({ subida: { estado: "rechazada", motivo: "sin_texto" } });
    expect((await registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ semaforo: sinSemaforo() }))).status).toBe(422);
    escenario({ subida: { expiraEnMs: T0 - 1 } });
    expect((await registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ semaforo: sinSemaforo() }))).status).toBe(410);
  });
  it("si lo descargado pesa distinto de lo que dijeron los metadatos → 400 archivo_distinto y el objeto se borra", async () => {
    escenario();
    const original = alm.almacen.descargar;
    alm.almacen.descargar = async (...a) => (await original(...a)).subarray(0, 10);
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([400, "archivo_distinto"]);
    expect(documentos()).toEqual([]);
  });
  it("un error DESPUÉS de la transacción 2 (sin caída real) NO devuelve la subida a «pendiente»: sigue consumida y un reintento da duplicado", async () => {
    escenario();
    await expect(ir("owner", { punto: (n) => { if (n === "provisional_borrado") throw new Error("falla tardía"); } })).rejects.toThrow("falla tardía");
    expect(subida().estado).toBe("consumida");
    expect(documentos()).toHaveLength(1);
    expect((await ir()).body).toMatchObject({ duplicado: true });
  });
  it("carrera: otro proceso crea el MISMO documento entre la comprobación de duplicado y la transacción 2 → 200 duplicado, un solo documento y resumen coherente", async () => {
    escenario();
    const docId = docIdDe(DOC);
    const r = await ir("owner", {
      punto: (n) => {
        if (n !== "ingerida") return;
        db.reset({ ...db.snapshot(), [`${P}/${COLECCION_DOCUMENTOS}/${docId}`]: { docId, nombre: "Otro nombre.docx", nombreClave: "otro nombre.docx", version: 1, estado: "vigente" }, [`${P}/${COLECCION_RESUMEN}/actual`]: { visibles: 1, total: 1 } });
      },
    });
    expect(r).toMatchObject({ status: 200, body: { duplicado: true, docId } });
    expect(documentos()).toHaveLength(1);
    expect(subida().estado).toBe("consumida");
  });
});

describe("tras un TOPE los archivos quedan y el barrido los borra pasada 1 h SOLO si no hay documento ni subida activa", () => {
  const barrer = () => barrerHuerfanos({ db: db as never, almacen: alm.almacen, proyectoId: "p1", uids: ["owner"], dueno: "owner", ahora: () => t, registrar: () => undefined });
  const docId = () => docIdDe(DOC);
  async function topeado() {
    escenario({ extra: docsEnProyecto(TOPES_PROYECTO.visibles) });
    const r = await ir();
    expect(r.body.error).toBe("tope_visibles");
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId(), "original"))).toBe(true);
  }
  it("antes de 1 h no se tocan; pasada 1 h sin documento ni subida activa se borran", async () => {
    await topeado();
    expect((await barrer()).borrados).toBe(0);
    t += 60 * 60_000 + 1;
    expect((await barrer()).borrados).toBe(1);
    expect(alm.rutas().filter((x) => x.includes(`/${docId()}/`))).toEqual([]);
  });
  it("si OTRO intento del mismo contenido ya creó el documento, los archivos NO se borran (el documento los necesita)", async () => {
    await topeado();
    db.reset({ ...snap(), [`${P}/${COLECCION_DOCUMENTOS}/${docId()}`]: { docId: docId(), nombre: "Otro.docx", nombreClave: "otro.docx", version: 1, estado: "vigente" } });
    t += 60 * 60_000 + 1;
    expect((await barrer()).borrados).toBe(0);
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId(), "original"))).toBe(true);
  });
  it("si otra subida ACTIVA referencia esa carpeta (otro intento en curso), tampoco", async () => {
    await topeado();
    const otra = "b".repeat(32);
    db.reset({ ...snap(), [`${P}/${COLECCION_SUBIDAS}/${otra}`]: sub({ estado: "registrando", docId: docId(), leaseHastaMs: t + 10 * 60 * 60_000, expiraEnMs: t + 10 * 60 * 60_000 }) });
    t += 60 * 60_000 + 1;
    expect((await barrer()).borrados).toBe(0);
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId(), "texto.txt"))).toBe(true);
  });
});

// ── H-V169 (docs-1a-1b-log): etiquetas de la línea de registro. SOLO etiquetas: las respuestas y las escrituras no cambian (las pruebas de arriba, sin editar, lo fijan). ──
describe("línea de registro: vocabulario cerrado y «error» solo para fallos reales (H-V169)", () => {
  const FORMA = /^\[documentos\] ingesta tipo=(\S+)(?: bytes=(\d+))? ms=\d+ rssMB=\d+ resultado=(\S+)$/;
  const parsear = (l: string) => {
    const m = FORMA.exec(l);
    expect(m, `forma de la línea: ${l}`).not.toBeNull();
    return { tipo: m![1], bytes: m![2] === undefined ? null : Number(m![2]), resultado: m![3] };
  };
  const todas: string[] = [];
  const ultima = () => {
    todas.push(...lineas);
    return lineas.length === 0 ? null : parsear(lineas[lineas.length - 1]);
  };
  const unaInstancia = () => crearSemaforo({ programar: () => () => undefined });
  const llamar = (quien: string, ex: Partial<DepsRegistrar>, lin: string[]) =>
    registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ ...ex, registrar: (l) => (lin.push(l), void quien) }));

  type Caso = { nombre: string; esperado: { status: number; tipo: string; resultado: string; bytes: boolean }; correr: () => Promise<{ status: number; linea: string | null }> };
  const simple = (ex: Partial<DepsRegistrar> = {}) => async () => {
    const r = await ir("owner", ex);
    const l = lineas.length ? lineas[lineas.length - 1] : null;
    return { status: r.status, linea: l };
  };
  const casos: Caso[] = [
    { nombre: "camino feliz", esperado: { status: 201, tipo: "docx", resultado: "ok", bytes: true }, correr: async () => { escenario(); return simple()(); } },
    { nombre: "escaneo pendiente", esperado: { status: 201, tipo: "pdf", resultado: "escaneo_pendiente", bytes: true }, correr: async () => { escenario({ bytes: crearPdf({ paginas: [""] }), nombre: "Escaneo.pdf" }); return simple({ pdfHabilitado: true })(); } },
    { nombre: "duplicado de CONTENIDO (caso 2)", esperado: { status: 200, tipo: "duplicado", resultado: "duplicado", bytes: true }, correr: async () => {
      escenario(); await ir();
      db.reset({ ...snap(), [`${P}/${COLECCION_SUBIDAS}/${ID}`]: sub({ nombre: "Otro.docx", bytesDeclarados: DOC.length }) });
      alm.poner(rutaSubida("owner", "p1", ID), DOC); lineas.length = 0;
      return simple()();
    } },
    { nombre: "sin objeto subido", esperado: { status: 409, tipo: "desconocido", resultado: "archivo_no_subido", bytes: false }, correr: async () => { escenario({ subirObjeto: false }); return simple()(); } },
    { nombre: "objeto vacío", esperado: { status: 400, tipo: "desconocido", resultado: "vacio", bytes: true }, correr: async () => { escenario({ bytes: Buffer.alloc(0), declarado: 0 }); return simple()(); } },
    { nombre: "tamaño distinto de lo declarado", esperado: { status: 400, tipo: "desconocido", resultado: "archivo_distinto", bytes: true }, correr: async () => { escenario({ declarado: DOC.length + 1 }); return simple()(); } },
    { nombre: "PDF apagado (interruptor de emergencia)", esperado: { status: 422, tipo: "pdf", resultado: "pdf_apagado", bytes: true }, correr: async () => { escenario({ bytes: crearPdf({ paginas: ["x"] }), nombre: "A.pdf" }); return simple({ pdfHabilitado: false })(); } },
    { nombre: "archivo ilegible", esperado: { status: 422, tipo: "desconocido", resultado: "formato_no_admitido", bytes: true }, correr: async () => { escenario({ bytes: Buffer.from([1, 2, 0, 3, 4, 0, 5]) }); return simple()(); } },
    // Aquí la línea la escribe `ingerir` (la extracción SÍ terminó bien); el tope lo decide después la transacción 2 y responde 409.
    { nombre: "tope de documentos visibles (la ingesta fue bien; lo rechaza la transacción 2)", esperado: { status: 409, tipo: "docx", resultado: "ok", bytes: true }, correr: async () => { escenario({ extra: docsEnProyecto(TOPES_PROYECTO.visibles) }); return simple()(); } },
    { nombre: "semáforo ocupado", esperado: { status: 503, tipo: "desconocido", resultado: "ocupado", bytes: false }, correr: async () => {
      escenario();
      return simple({ semaforo: { ejecutar: async () => { throw new Ocupado(); }, estado: () => ({ enCurso: 1, esperando: 1 }) } })();
    } },
    // ── Retornos tempranos de T1: la petición NO procesó nada (tipo=ninguno, sin bytes). ──
    { nombre: "T1: subida vencida entre el atajo y T1", esperado: { status: 410, tipo: "ninguno", resultado: "subida_expirada", bytes: false }, correr: async () => {
      escenario(); let n = 0;
      return simple({ ahora: () => (n++ < 2 ? T0 : T0 + VIGENCIA_SUBIDA_MS + 1) })();
    } },
    { nombre: "T1: misma subida ya consumida por el ganador (misma instancia)", esperado: { status: 200, tipo: "ninguno", resultado: "perdio_carrera_consumida", bytes: false }, correr: async () => {
      escenario(); const sem = unaInstancia(); const a: string[] = [], b: string[] = [];
      const [, rb] = await Promise.all([llamar("A", { semaforo: sem }, a), llamar("B", { semaforo: sem }, b)]);
      lineas.length = 0; lineas.push(...b);
      return { status: rb.status, linea: b[b.length - 1] };
    } },
    { nombre: "T1: otra instancia con el lease vigente", esperado: { status: 409, tipo: "ninguno", resultado: "perdio_carrera_en_curso", bytes: false }, correr: async () => {
      escenario(); const b: string[] = []; let rb!: Respuesta;
      await llamar("A", { semaforo: unaInstancia(), punto: async (n) => { if (n === "reclamada") rb = await llamar("B", { semaforo: unaInstancia() }, b); } }, []);
      lineas.length = 0; lineas.push(...b);
      return { status: rb.status, linea: b[b.length - 1] };
    } },
    { nombre: "T1: la subida ya fue rechazada por el ganador (se cuenta con su motivo)", esperado: { status: 422, tipo: "ninguno", resultado: "pdf_apagado", bytes: false }, correr: async () => {
      escenario({ bytes: crearPdf({ paginas: ["x"] }), nombre: "A.pdf" }); const sem = unaInstancia(); const b: string[] = [];
      const [, rb] = await Promise.all([llamar("A", { semaforo: sem, pdfHabilitado: false }, []), llamar("B", { semaforo: sem, pdfHabilitado: false }, b)]);
      lineas.length = 0; lineas.push(...b);
      return { status: rb.status, linea: b[b.length - 1] };
    } },
    { nombre: "T1: la subida desapareció", esperado: { status: 404, tipo: "ninguno", resultado: "no_encontrada", bytes: false }, correr: async () => {
      escenario(); const sem = unaInstancia(); const b: string[] = [];
      const borrar = async (n: PuntoDeCaida) => { if (n === "provisional_borrado") await db.collection("moddulo_projects").doc("p1").collection(COLECCION_SUBIDAS).doc(ID).delete(); };
      const [, rb] = await Promise.all([llamar("A", { semaforo: sem, punto: borrar }, []), llamar("B", { semaforo: sem }, b)]);
      lineas.length = 0; lineas.push(...b);
      return { status: rb.status, linea: b[b.length - 1] };
    } },
  ];
  for (const c of casos) {
    it(`${c.nombre}: ${c.esperado.status} y resultado=${c.esperado.resultado}, tipo=${c.esperado.tipo}${c.esperado.bytes ? "" : ", sin bytes"}`, async () => {
      const r = await c.correr();
      expect(r.status).toBe(c.esperado.status);
      expect(r.linea).not.toBeNull();
      lineas.length = 0; lineas.push(r.linea!);
      const l = ultima()!;
      expect(l.resultado).toBe(c.esperado.resultado);
      expect(l.tipo).toBe(c.esperado.tipo);
      expect(l.bytes !== null).toBe(c.esperado.bytes);
      expect(l.resultado.startsWith("error")).toBe(false); // ninguno de estos es un fallo real
      expect(esResultadoRegistro(l.resultado)).toBe(true);
    });
  }

  it("ENUMERACIÓN: ningún retorno que NO sea un fallo real termina con resultado=error (los atajos previos al semáforo no registran línea)", async () => {
    for (const c of casos) {
      const r = await c.correr();
      lineas.length = 0; lineas.push(r.linea!);
      expect(ultima()!.resultado, c.nombre).not.toMatch(/^error/);
    }
    // Atajos que contestan SIN línea (antes de pedir turno): tampoco dicen «error».
    for (const [nombre, ex] of [
      ["ya consumida", { subida: { estado: "consumida" as const, docId: docIdDe(DOC) } }],
      ["ya rechazada", { subida: { estado: "rechazada" as const, motivo: "tope_visibles" } }],
      ["vencida", { subida: { expiraEnMs: T0 - 1 } }],
      ["subida ajena", { uid: "coco" }],
    ] as const) {
      escenario(ex as never);
      const r = await ir("owner");
      expect(r.status, nombre).toBeGreaterThanOrEqual(200);
      expect(lineas.filter((l) => /resultado=error/.test(l)), nombre).toEqual([]);
    }
  });

  it("FALLO REAL (error propio que responde 500): SÍ se registra como error, con su clase", async () => {
    escenario();
    const ingerir = vi.fn(async () => ({ ok: false as const, motivo: "error_interno", texto: "x" }));
    await expect(ir("owner", { ingerir: ingerir as never })).rejects.toThrow();
    const l = parsear(lineas[lineas.length - 1]);
    expect(l.resultado).toBe("error:Error");
    expect(l.bytes).toBe(DOC.length); // ya se había leído el tamaño real del objeto
    todas.push(...lineas);
    escenario();
    await expect(ir("owner", { ingerir: (async () => { throw new RangeError("x"); }) as never })).rejects.toThrow();
    expect(parsear(lineas[lineas.length - 1]).resultado).toBe("error:RangeError");
    todas.push(...lineas);
    // un fallo ANTES de procesar (la transacción de reclamo falla) también es un error real
    escenario();
    const dbMala = { ...db, runTransaction: async () => { throw Object.assign(new Error("secreto sintetico"), { name: "ErrorDeFirestore" }); } };
    await expect(registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ db: dbMala as never }))).rejects.toThrow();
    expect(parsear(lineas[lineas.length - 1])).toMatchObject({ resultado: "error", tipo: "desconocido", bytes: null });
    todas.push(...lineas);
    expect(lineas.join("\n")).not.toContain("secreto sintetico");
  });

  it("VOCABULARIO CERRADO: todo resultado emitido pertenece a la lista y ninguna línea trae ids, nombres, uids ni rutas", async () => {
    todas.length = 0;
    for (const c of casos) {
      const r = await c.correr();
      todas.push(r.linea!);
    }
    expect(todas.length).toBeGreaterThanOrEqual(casos.length);
    for (const l of todas) {
      const { resultado } = parsear(l);
      expect(esResultadoRegistro(resultado), l).toBe(true);
      for (const prohibido of ["Informe", "Escaneo", "Otro.docx", ID, "moddulo/", "documentos/", "d_", "owner", "coco", "p1", ".docx", ".pdf"]) expect(l, prohibido).not.toContain(prohibido);
    }
    // La lista misma no contiene nada interpolable.
    for (const r of RESULTADOS_REGISTRO) expect(r).toMatch(/^[a-z0-9_]+$/);
    expect(new Set(RESULTADOS_REGISTRO).size).toBe(RESULTADOS_REGISTRO.length);
    expect(esResultadoRegistro("error:Cualquier Cosa con espacios")).toBe(false);
    expect(esResultadoRegistro("inventado")).toBe(false);
  });

  it("`bytes` solo sale cuando se LEYÓ del objeto: el tamaño DECLARADO nunca llega a la línea", async () => {
    escenario({ declarado: 4242, subirObjeto: false });
    await ir();
    expect(lineas[lineas.length - 1]).not.toContain("4242");
    expect(parsear(lineas[lineas.length - 1]).bytes).toBeNull();
  });
});

describe("carrera sobre la MISMA subida (caso 5 de R2): comportamiento intacto", () => {
  const unaInstancia = () => crearSemaforo({ programar: () => () => undefined });
  const escritasDeEstado = () => db.updates().filter((u) => u.path.endsWith(`/${COLECCION_SUBIDAS}/${ID}`)).map((u) => (u.data as { estado?: string }).estado).filter(Boolean);
  const intactos = (docId: string) => {
    expect(documentos()).toHaveLength(1);
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId, "original"))).toBe(true);
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId, "texto.txt"))).toBe(true);
    expect(subida()).toMatchObject({ estado: "consumida", docId });
    expect(alm.llamadas.borrar.filter((r) => r.includes("/documentos/d_"))).toEqual([]);
    expect(escritasDeEstado()).not.toContain("pendiente");
    invariante();
  };
  it("misma instancia: un 201 y un 200; el perdedor no descarga ni ingiere y su línea dice perdio_carrera_consumida", async () => {
    escenario();
    const sem = unaInstancia(); const a: string[] = [], b: string[] = [];
    const ingerir = vi.fn((await import("./ingerir")).ingerir);
    const llamarX = (lin: string[]) => registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ semaforo: sem, registrar: (l) => void lin.push(l), ingerir: ingerir as never }));
    const [ra, rb] = await Promise.all([llamarX(a), llamarX(b)]);
    expect([ra.status, rb.status]).toEqual([201, 200]);
    expect(rb.body).toMatchObject({ duplicado: true, docId: docIdDe(DOC) });
    expect(ingerir).toHaveBeenCalledTimes(1);
    expect(alm.llamadas.descargar).toBe(1);
    expect(a.at(-1)).toContain("resultado=ok");
    expect(b.at(-1)).toMatch(/tipo=ninguno ms=\d+ rssMB=\d+ resultado=perdio_carrera_consumida$/);
    intactos(docIdDe(DOC));
  });
  it("varias instancias, lease vigente: el perdedor da 409 subida_en_curso sin descargar, ni borrar, ni tocar la subida", async () => {
    escenario();
    let rb!: Respuesta; let borradosB = -1; let descargasB = -1; const b: string[] = [];
    const ra = await registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ semaforo: unaInstancia(), punto: async (n) => {
      if (n === "reclamada") {
        rb = await registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ semaforo: unaInstancia(), registrar: (l) => void b.push(l) }));
        borradosB = alm.llamadas.borrar.length; descargasB = alm.llamadas.descargar;
      }
    } }));
    expect([ra.status, rb.status, rb.body.error]).toEqual([201, 409, "subida_en_curso"]);
    expect([borradosB, descargasB]).toEqual([0, 0]);
    expect(b.at(-1)).toMatch(/tipo=ninguno ms=\d+ rssMB=\d+ resultado=perdio_carrera_en_curso$/);
    intactos(docIdDe(DOC));
  });
  it("varias instancias, tras T2 y antes de borrar el provisional: el perdedor da 200 duplicado (por el atajo) sin ingerir ni borrar nada", async () => {
    escenario();
    let rb!: Respuesta; const b: string[] = []; const ingerirB = vi.fn(); let borradosAntes = -1;
    const ra = await registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ semaforo: unaInstancia(), punto: async (n) => {
      if (n === "tx2_hecha") {
        borradosAntes = alm.llamadas.borrar.length;
        rb = await registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps({ semaforo: unaInstancia(), registrar: (l) => void b.push(l), ingerir: ingerirB as never }));
        expect(alm.llamadas.borrar.length).toBe(borradosAntes); // el perdedor no borró nada
      }
    } }));
    expect([ra.status, rb.status]).toEqual([201, 200]);
    expect(ingerirB).not.toHaveBeenCalled();
    expect(b).toEqual([]); // la subida ya estaba «consumida» al leerla: lo resuelve el atajo previo al semáforo, que no registra línea (y, desde luego, no dice «error»)
    intactos(docIdDe(DOC));
  });
});

describe("vocabulario cerrado: la lectura aislada de PDF (1a-1c-1)", () => {
  it("pdf_excede_limites y pdf_pausado son resultados válidos de la línea de registro y un valor inventado no", () => {
    expect(esResultadoRegistro("pdf_excede_limites")).toBe(true);
    expect(RESULTADOS_REGISTRO).toContain("pdf_excede_limites");
    expect(esResultadoRegistro("pdf_pausado")).toBe(true);
    expect(RESULTADOS_REGISTRO).toContain("pdf_pausado");
    expect(esResultadoRegistro("pdf_inventado")).toBe(false);
  });
});
