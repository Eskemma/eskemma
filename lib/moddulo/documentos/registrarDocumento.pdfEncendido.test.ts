// lib/moddulo/documentos/registrarDocumento.pdfEncendido.test.ts
// 1a-1c-4: `PDF_HABILITADO = true`. Un PDF subido a documentos deja de rechazarse con `pdf_apagado` y pasa por el lector aislado (hijo REAL con pdf.js en los casos de lectura
// y en la bomba por tiempo; lector simulado donde el resultado no se puede provocar sin gastar memoria), el semáforo y el freno por persona. Ninguna prueba pasa `pdfHabilitado`:
// se usa el valor de la constante, que es lo que cambia este corte. Firestore y Storage simulados (todo-o-nada). Los hijos reales corren en SERIE (~80 a 220 MB cada uno).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { crearPdf } from "./__tests__/fixtures/pdfPrueba";
import { PDF_HABILITADO, VIGENCIA_SUBIDA_MS } from "./constantes";
import { COLECCION_FRENO } from "./freno";
import { ingerir as ingerirReal, type DepsIngesta } from "./ingerir";
import { crearPdfBomba } from "./pdf/__fixtures__/pdfBomba";
import { leerPdfAislado } from "./pdf/leerPdfAislado";
import { registrarSubida, type DepsRegistrar, type Respuesta } from "./registrarDocumento";
import { crearSemaforo } from "./semaforo";
import { COLECCION_SUBIDAS, rutaDefinitiva, rutaSubida, type SubidaPendiente } from "./subidas";
import { textoRechazo } from "./textos";

const H = 60 * 60_000;
const T0 = Date.UTC(2026, 11, 28, 12, 0, 0);
let t = T0;
const db = createMockAdminDb();
let alm = crearAlmacenMemoria(() => t);
const P = "moddulo_projects/p1";
const ID = "c".repeat(32);
const COLABS = [{ uid: "owner", role: "owner" }, { uid: "coco", role: "co-consultant" }];
const lineas: string[] = [];
const TEXTO = "La educación pública del municipio mejoró durante 2025. ".repeat(6);
const FRENO = (uid: string) => `${COLECCION_FRENO}/${uid}`;
const sub = (bytes: Buffer, nombre: string, uid: string): SubidaPendiente => ({ uid, nombre, bytesDeclarados: bytes.length, estado: "pendiente", creadaEnMs: t, expiraEnMs: t + VIGENCIA_SUBIDA_MS, leaseHastaMs: null, docId: null });

function escenario(o: { bytes: Buffer; nombre?: string; uid?: string; freno?: Record<string, unknown>; subida?: Partial<SubidaPendiente> }) {
  const uid = o.uid ?? "owner";
  db.reset({
    [P]: { name: "Proyecto", userId: "owner", collaborators: COLABS },
    [`${P}/${COLECCION_SUBIDAS}/${ID}`]: { ...sub(o.bytes, o.nombre ?? "Informe.pdf", uid), ...(o.subida ?? {}) },
    ...(o.freno ? o.freno : {}),
  });
  db.atomico(true);
  db.rechazarUndefined(true);
  alm = crearAlmacenMemoria(() => t);
  alm.poner(rutaSubida(uid, "p1", ID), o.bytes);
  lineas.length = 0;
}
const snap = () => db.snapshot() as Record<string, unknown>;
const subida = () => snap()[`${P}/${COLECCION_SUBIDAS}/${ID}`] as SubidaPendiente;
const freno = (uid = "owner") => snap()[FRENO(uid)] as { golpes: number[] } | undefined;
const documentos = () => Object.keys(snap()).filter((k) => k.startsWith(`${P}/documentos/d_`));
// SIN `pdfHabilitado` ni `ingerir`: la constante y el lector real (lo que cambia este corte).
const deps = (extra: Partial<DepsRegistrar> = {}): DepsRegistrar => ({
  db: db as never, almacen: alm.almacen, semaforo: crearSemaforo({ programar: () => () => undefined }), ahora: () => t, registrar: (l) => lineas.push(l), rssMB: () => 100, ...extra,
});
const ir = (extra: Partial<DepsRegistrar> = {}, uid = "owner"): Promise<Respuesta> => registrarSubida({ proyectoId: "p1", uid, subidaId: ID }, deps(extra));
/** Lector real pero con el tiempo reducido (bomba pequeña); el resto del camino es el de producción. */
const conLimites = (limites: NonNullable<Parameters<typeof leerPdfAislado>[1]>["limites"]) =>
  vi.fn((b: Buffer, di: DepsIngesta = {}) => ingerirReal(b, { ...di, leerPdf: (x) => leerPdfAislado(x, { limites, registrar: () => undefined }) }));
const leyendo = (leerPdf: DepsIngesta["leerPdf"]) => vi.fn((b: Buffer, di: DepsIngesta = {}) => ingerirReal(b, { ...di, leerPdf }));

beforeEach(() => {
  t = T0;
});

describe.sequential("la constante está encendida y un PDF de texto SE REGISTRA con el lector real (antes: 422 pdf_apagado)", () => {
  it("PDF_HABILITADO es true", () => expect(PDF_HABILITADO).toBe(true));
  it("201 pdf, 1 página; original y texto.txt guardados; la subida consumida; el objeto provisional ya no existe", async () => {
    escenario({ bytes: crearPdf({ paginas: [TEXTO] }) });
    const r = await ir();
    expect(r).toMatchObject({ status: 201, body: { tipo: "pdf", paginas: 1, duplicado: false, version: 1 } });
    expect(documentos()).toHaveLength(1);
    const docId = r.body.docId as string;
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId, "original"))).toBe(true);
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId, "texto.txt"))).toBe(true);
    expect(subida()).toMatchObject({ estado: "consumida", docId });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
    expect(freno()).toBeUndefined(); // un PDF normal no suma golpes
    expect(lineas.some((l) => /tipo=pdf .*resultado=ok$/.test(l))).toBe(true);
  }, 60_000);
  it("el mismo PDF subido otra vez es duplicado de contenido: 200, SIN lanzar el lector", async () => {
    const bytes = crearPdf({ paginas: [TEXTO] });
    escenario({ bytes });
    await ir();
    db.reset({ ...snap(), [`${P}/${COLECCION_SUBIDAS}/${ID}`]: sub(bytes, "Otra copia.pdf", "owner") });
    alm.poner(rutaSubida("owner", "p1", ID), bytes);
    const ingerir = vi.fn();
    const r = await ir({ ingerir: ingerir as never });
    expect([r.status, r.body.duplicado]).toEqual([200, true]);
    expect(ingerir).not.toHaveBeenCalled();
  }, 60_000);
});

describe.sequential("lo que NO es un PDF legible se rechaza con su texto, sin suma al freno, y los archivos subidos se borran", () => {
  const rechazado = (r: Respuesta, motivo: string, status = 422) => {
    expect([r.status, r.body.error, r.body.texto]).toEqual([status, motivo, textoRechazo(motivo)]);
    expect(subida()).toMatchObject({ estado: "rechazada", motivo });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false); // el objeto provisional se borra
    expect(documentos()).toHaveLength(0); // nada se registró
    expect(Object.keys(snap()).some((k) => k.includes("/documentos/") && k.includes("original"))).toBe(false);
    expect(freno()).toBeUndefined(); // un rechazo de DOMINIO no cuenta para el freno
  };
  it("con contraseña de usuario → protegido", async () => {
    escenario({ bytes: crearPdf({ paginas: [TEXTO], cifrado: { usuario: "u", propietario: "p" } }) });
    rechazado(await ir(), "protegido");
  }, 60_000);
  it("«%PDF-1.7» que no es un PDF y un PDF truncado → pdf_danado", async () => {
    escenario({ bytes: Buffer.from("%PDF-1.7\nesto es solo texto, no un PDF") });
    rechazado(await ir(), "pdf_danado");
    const b = crearPdf({ paginas: [TEXTO] });
    escenario({ bytes: b.subarray(0, Math.floor(b.length / 2)) });
    rechazado(await ir(), "pdf_danado");
  }, 60_000);
  it("sin texto y de más de 20 páginas → escaneo_largo", async () => {
    escenario({ bytes: crearPdf({ paginas: Array.from({ length: 21 }, () => "") }) });
    rechazado(await ir(), "escaneo_largo");
  }, 60_000);
  it("sin texto y de hasta 20 páginas NO se rechaza: se guarda como escaneo_pendiente (original sin texto.txt) y no suma golpes", async () => {
    escenario({ bytes: crearPdf({ paginas: ["", ""] }) });
    const r = await ir();
    expect(r).toMatchObject({ status: 201, body: { tipo: "pdf", paginas: 2 } });
    const docId = r.body.docId as string;
    expect(snap()[`${P}/documentos/${docId}`]).toMatchObject({ estadoIngesta: "escaneo_pendiente", tieneTexto: false });
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId, "original"))).toBe(true);
    expect(alm.existe(rutaDefinitiva("owner", "p1", docId, "texto.txt"))).toBe(false);
    expect(freno()).toBeUndefined();
  }, 60_000);
});

describe.sequential("bombas: el vigilante las mata, el rechazo es terminal con su texto y SUMA al freno", () => {
  it("TIEMPO (hijo real, bomba de 60 MB con límite de 1,2 s): 422 pdf_excede_limites, objeto borrado, un golpe, nada registrado", async () => {
    escenario({ bytes: crearPdfBomba(60 * 1024 * 1024), nombre: "Bomba.pdf" });
    const r = await ir({ ingerir: conLimites({ tiempoMaxMs: 1_200 }) });
    expect([r.status, r.body.error, r.body.texto]).toEqual([422, "pdf_excede_limites", textoRechazo("pdf_excede_limites")]);
    expect(subida()).toMatchObject({ estado: "rechazada", motivo: "pdf_excede_limites", leaseHastaMs: null });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
    expect(freno()).toEqual({ golpes: [T0] });
    expect(documentos()).toHaveLength(0);
    expect(lineas.at(-1)).toMatch(/tipo=pdf .*resultado=pdf_excede_limites$/);
  }, 60_000);
  it("MEMORIA y SALIDA (lector simulado: producir el consumo real exigiría ~1 GB): mismo desenlace y un golpe cada una", async () => {
    for (const causa of ["memoria", "salida"] as const) {
      escenario({ bytes: crearPdf({ paginas: [TEXTO] }) });
      const r = await ir({ ingerir: leyendo((async () => ({ ok: false, motivo: "pdf_excede_limites", causa, cuentaParaFreno: true })) as never) });
      expect([r.status, r.body.error], causa).toEqual([422, "pdf_excede_limites"]);
      expect(freno(), causa).toEqual({ golpes: [T0] });
      expect(alm.existe(rutaSubida("owner", "p1", ID)), causa).toBe(false);
    }
  });
  it("H-V177 opción 3, de punta a punta: DOS muertes seguidas «por otro motivo» suman UN golpe; UNA sola no suma", async () => {
    const muerte = { tipo: "muerte" as const, causa: "otro" as const, picoMb: 600, ms: 900, senal: "SIGABRT" };
    const lector = (...salidas: unknown[]) => (b: Buffer) => leerPdfAislado(b, { ejecutar: (async () => salidas.shift()) as never, registrar: () => undefined, memoria: { constrainedBytes: () => undefined, cgroupBytes: () => undefined, totalBytes: () => undefined, rssPadreMb: () => 300 } });
    escenario({ bytes: crearPdf({ paginas: [TEXTO] }) });
    const dos = await ir({ ingerir: leyendo(lector(muerte, muerte)) });
    expect([dos.status, dos.body.error]).toEqual([422, "pdf_excede_limites"]);
    expect(freno()).toEqual({ golpes: [T0] });
    escenario({ bytes: crearPdf({ paginas: [TEXTO] }) });
    const una = await ir({ ingerir: leyendo(lector(muerte, { tipo: "resultado", resultado: { ok: true, estado: "listo", texto: "ok", paginas: 1, avisos: [] }, picoMb: 80, ms: 300 })) });
    expect(una.status).toBe(201); // un «otro» seguido de una lectura buena: ni rechazo ni golpe
    expect(freno()).toBeUndefined();
  });
});

describe.sequential("el freno por persona: al llegar a 3 golpes se bloquea ANTES de lanzar el lector", () => {
  it("2 golpes vigentes + una bomba real = 3 → el siguiente PDF recibe 429 pdf_pausado con Retry-After, sin lanzar el lector, y el objeto se borra", async () => {
    escenario({ bytes: crearPdfBomba(60 * 1024 * 1024), freno: { [FRENO("owner")]: { golpes: [T0 - 3 * H, T0 - 2 * H] } } });
    const tercera = await ir({ ingerir: conLimites({ tiempoMaxMs: 1_200 }) });
    expect(tercera.status).toBe(422);
    expect(freno()!.golpes).toEqual([T0 - 3 * H, T0 - 2 * H, T0]);

    escenario({ bytes: crearPdf({ paginas: [TEXTO] }), freno: { [FRENO("owner")]: { golpes: [T0 - 3 * H, T0 - 2 * H, T0] } } });
    const ingerir = vi.fn();
    const r = await ir({ ingerir: ingerir as never });
    expect([r.status, r.body.error, r.body.texto]).toEqual([429, "pdf_pausado", textoRechazo("pdf_pausado")]);
    expect(r.headers?.["Retry-After"]).toBe(String(21 * 3600)); // hasta que el golpe más viejo cumpla 24 h
    expect(ingerir).not.toHaveBeenCalled();
    expect(subida()).toMatchObject({ estado: "rechazada", motivo: "pdf_pausado" });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(false);
    expect(freno()!.golpes).toHaveLength(3); // bloqueado: no suma un cuarto
  }, 60_000);
  it("el bloqueo es POR PERSONA: otra persona del mismo proyecto sigue pudiendo subir PDF", async () => {
    escenario({ bytes: crearPdf({ paginas: [TEXTO] }), uid: "coco", freno: { [FRENO("owner")]: { golpes: [T0 - 3 * H, T0 - 2 * H, T0 - H] } } });
    const r = await ir({}, "coco");
    expect(r.status).toBe(201);
  }, 60_000);
  it("un DOCX no se ve afectado por el bloqueo de PDF", async () => {
    const { docx, p } = await import("./__tests__/fixtures/ooxmlPrueba");
    escenario({ bytes: docx(p("Hola mundo")), nombre: "Nota.docx", freno: { [FRENO("owner")]: { golpes: [T0 - 3 * H, T0 - 2 * H, T0 - H] } } });
    expect((await ir()).status).toBe(201);
  });
});

describe("subidas rechazadas ANTES de este corte: reintentarlas ya no repite el motivo viejo", () => {
  it("rechazada con pdf_pausado y la pausa ya terminó → 410 pdf_pausa_terminada («sube el archivo otra vez»), nunca pdf_pausado", async () => {
    escenario({ bytes: crearPdf({ paginas: [TEXTO] }), subida: { estado: "rechazada", motivo: "pdf_pausado", leaseHastaMs: null } });
    const r = await ir();
    expect([r.status, r.body.error]).toEqual([410, "pdf_pausa_terminada"]);
    expect(JSON.stringify(r.body)).not.toMatch(/pdf_pausado/);
  });
  it("rechazada con pdf_apagado cuando el PDF estaba apagado → 410 pdf_pausa_terminada con el PDF encendido; con el interruptor de emergencia apagado conserva el 422", async () => {
    escenario({ bytes: crearPdf({ paginas: [TEXTO] }), subida: { estado: "rechazada", motivo: "pdf_apagado", leaseHastaMs: null } });
    const r = await ir();
    expect([r.status, r.body.error, r.body.texto]).toEqual([410, "pdf_pausa_terminada", textoRechazo("pdf_pausa_terminada")]);
    const apagado = await ir({ pdfHabilitado: false });
    expect([apagado.status, apagado.body.error]).toEqual([422, "pdf_apagado"]);
  });
});
