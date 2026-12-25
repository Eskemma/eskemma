// lib/moddulo/documentos/extraerPdf.ts
// Texto de un PDF con `pdf-parse` (v2, la misma librería que ya usa el chat) EN ESTE PROCESO, con las defensas de la ingesta. SOLO SERVIDOR.
// DESDE 1a-1c-1 las reglas viven en `pdf/nucleoPdf.mjs` (UNA copia, que también usa el hijo aislado); este archivo solo las adapta: guardia de tiempo, avisos con texto y registro.
// IMPORTANTE (H-V161): leer PDF EN PROCESO no tiene defensa contra un PDF malicioso (pdf.js bloquea el hilo y no acota memoria). Por eso esta función NO la usa la ruta
// `registrar` con el PDF encendido: lo hará `pdf/leerPdfAislado.ts` (1a-1c-2). Aquí queda para las pruebas del núcleo y el spike.
//
// DESENLACES (sin cambio): texto → `listo`; menos de `UMBRAL_TEXTO_PDF` caracteres = escaneo (`escaneo_pendiente` hasta `ESCANEO_PAGINAS_MAX` páginas; más → `escaneo_largo`);
// contraseña de USUARIO → `protegido` (la de solo propietario se lee: decisión de Raúl); «%PDF-1.x» que no es un PDF → `pdf_danado`; más de `CAPACIDAD_CARACTERES` →
// `tope_caracteres`; más de `TIEMPO_EXTRACCION_MAX_MS` → `tiempo_excedido`. La instancia de PDFParse SIEMPRE se libera (`destroy`).
import { aviso } from "./avisos";
import { TiempoExcedido, type Guardia } from "./guardiaTiempo";
import { claseDe, esFalloDeMemoria, leerPdf, motivoDeError, opcionesDeParser, type PdfParseLike } from "./pdf/nucleoPdf.mjs";
import { configNucleoPdf } from "./pdf/configNucleo";
import type { Aviso, EstadoIngesta, Rechazo } from "./tipos";

export { esFalloDeMemoria };
export type { PdfParseLike };

export interface OpcionesPdf {
  capacidad?: number;
  guardia?: Guardia;
  umbralPagina?: number;
  /** Para pruebas: otra forma de cargar la librería (por defecto, la real). */
  cargar?: () => Promise<{ PDFParse: new (o: { data: Uint8Array }) => PdfParseLike }>;
  /** Registro de la clase del error al cargar o leer (nunca contenido). */
  registrar?: (linea: string) => void;
}
export type ResultadoPdf =
  | { ok: true; estado: Extract<EstadoIngesta, "listo">; texto: string; paginas: number; avisos: Aviso[] }
  | { ok: true; estado: Extract<EstadoIngesta, "escaneo_pendiente">; texto: ""; paginas: number; avisos: Aviso[] }
  | Rechazo;

/** La librería no cargó (empaquetado, worker, módulo, o el hijo aislado no está disponible): es un problema NUESTRO, no del archivo. `infra` dice cuál (solo vocabulario cerrado). */
export class LectorPdfNoDisponible extends Error {
  constructor(readonly infra?: string) {
    super("lector_pdf_no_disponible");
    this.name = "LectorPdfNoDisponible";
  }
}

export async function extraerPdf(b: Buffer, op: OpcionesPdf = {}): Promise<ResultadoPdf> {
  const cfg = configNucleoPdf({ ...(op.capacidad !== undefined ? { capacidad: op.capacidad } : {}), ...(op.umbralPagina !== undefined ? { umbralPagina: op.umbralPagina } : {}) });
  const registrar = op.registrar ?? ((l: string) => console.warn(l));
  let PDFParse: new (o: { data: Uint8Array }) => PdfParseLike;
  try {
    PDFParse = (op.cargar ? await op.cargar() : ((await import("pdf-parse")) as unknown as Awaited<ReturnType<NonNullable<OpcionesPdf["cargar"]>>>)).PDFParse;
  } catch (e) {
    registrar(`[documentos] pdf-parse no se pudo cargar clase=${claseDe(e)}`);
    throw new LectorPdfNoDisponible();
  }
  const parser = new PDFParse(opcionesDeParser(b));
  const guardia = op.guardia;
  // La espera a pdf.js no se puede interrumpir desde dentro: se acota con el tiempo que le queda a la guardia.
  const conTiempo = <T>(p: Promise<T>): Promise<T> => {
    const restante = guardia?.restante?.();
    if (restante === undefined) return p;
    let t: ReturnType<typeof setTimeout>;
    const limite = new Promise<never>((_, rej) => {
      t = setTimeout(() => rej(new TiempoExcedido()), restante);
    });
    return Promise.race([p, limite]).finally(() => clearTimeout(t));
  };
  try {
    const r = await leerPdf(parser, cfg, { revisar: () => guardia?.revisar(), conTiempo });
    if (!r.ok) return r;
    return { ...r, avisos: r.avisos.map((a) => aviso(a.codigo, a.cantidad)) } as ResultadoPdf;
  } catch (e) {
    if (e instanceof TiempoExcedido) return { ok: false, motivo: "tiempo_excedido" };
    const m = motivoDeError(e);
    // Un fallo de MEMORIA nuestro (asignación imposible) NO es un archivo dañado: se relanza para que quien llama lo trate como error interno.
    if (m.tipo === "memoria") throw e;
    if (m.motivo === "pdf_danado") registrar(`[documentos] pdf ilegible clase=${m.clase ?? claseDe(e)}`);
    return { ok: false, motivo: m.motivo };
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
