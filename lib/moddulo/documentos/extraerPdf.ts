// lib/moddulo/documentos/extraerPdf.ts
// Texto de un PDF con `pdf-parse` (v2, la misma librería que ya usa el chat) y las defensas de la ingesta. SOLO SERVIDOR.
//
// DESENLACES
//  • Texto normal → `listo`. Si algunas páginas casi no traen texto, un AVISO `paginas_sin_texto` con la cantidad (nunca un descarte en silencio).
//  • En total menos de `UMBRAL_TEXTO_PDF` caracteres = escaneo: hasta `ESCANEO_PAGINAS_MAX` páginas → `escaneo_pendiente` (se guarda sin texto hasta el
//    corte de visión); más → rechazo `escaneo_largo`.
//  • Contraseña de USUARIO → rechazo `protegido`. Contraseña SOLO de propietario → SE LEE: pdf.js abre el documento con la contraseña de usuario vacía y
//    no aplica las restricciones (copiar, imprimir…). DECISIÓN de Raúl, declarada en CLAUDE.md: la restricción de copia se ignora.
//  • Lo que empieza como «%PDF-1.x» pero no es un PDF (o está dañado) → `pdf_danado`.
//  • Más de `CAPACIDAD_CARACTERES` → `tope_caracteres`; más de `TIEMPO_EXTRACCION_MAX_MS` → `tiempo_excedido`.
// Las páginas se leen por bloques de `LOTE_PAGINAS_PDF`: entre bloque y bloque se revisan el tiempo y la capacidad (un PDF enorme se corta pronto en
// vez de leerse entero). La instancia de PDFParse SIEMPRE se libera (`destroy`) en `finally`.
// H-V161 (PDF malicioso, memoria sin límite) NO se resuelve aquí: pdf.js no acota memoria ni tiempo POR DOCUMENTO; la guardia de tiempo solo acota la espera.
import { CAPACIDAD_CARACTERES, ESCANEO_PAGINAS_MAX, HOLGURA_CONTEO, LOTE_PAGINAS_PDF, UMBRAL_TEXTO_PAGINA_PDF, UMBRAL_TEXTO_PDF } from "./constantes";
import { aviso } from "./avisos";
import { TiempoExcedido, type Guardia } from "./guardiaTiempo";
import type { Aviso, EstadoIngesta, Rechazo } from "./tipos";

export interface OpcionesPdf {
  capacidad?: number;
  guardia?: Guardia;
  umbralPagina?: number;
  /** Para pruebas: otra forma de cargar la librería (por defecto, la real). */
  cargar?: () => Promise<{ PDFParse: new (o: { data: Uint8Array }) => PdfParseLike }>;
  /** Registro de la clase del error al cargar o leer (nunca contenido). */
  registrar?: (linea: string) => void;
}
export interface PdfParseLike {
  getText(p?: { partial?: number[] }): Promise<{ total: number; pages: { text: string; num: number }[] }>;
  destroy(): Promise<void>;
}
export type ResultadoPdf =
  | { ok: true; estado: Extract<EstadoIngesta, "listo">; texto: string; paginas: number; avisos: Aviso[] }
  | { ok: true; estado: Extract<EstadoIngesta, "escaneo_pendiente">; texto: ""; paginas: number; avisos: Aviso[] }
  | Rechazo;

/** `RangeError` (p. ej. «Array buffer allocation failed» / «Invalid array length») y los códigos de Node de asignación o tamaño imposible. */
export const esFalloDeMemoria = (e: unknown): boolean => {
  const x = e as { name?: string; code?: string } | null;
  return x?.name === "RangeError" || x?.code === "ERR_BUFFER_TOO_LARGE" || x?.code === "ERR_STRING_TOO_LONG" || x?.code === "ERR_OUT_OF_MEMORY";
};
const claseDe = (e: unknown) => (e as { name?: string } | null)?.name ?? "desconocida";

/** La librería no cargó (empaquetado, worker, módulo): es un problema NUESTRO, no del archivo. */
export class LectorPdfNoDisponible extends Error {
  constructor() {
    super("lector_pdf_no_disponible");
    this.name = "LectorPdfNoDisponible";
  }
}

export async function extraerPdf(b: Buffer, op: OpcionesPdf = {}): Promise<ResultadoPdf> {
  const capacidad = op.capacidad ?? CAPACIDAD_CARACTERES;
  const umbralPagina = op.umbralPagina ?? UMBRAL_TEXTO_PAGINA_PDF;
  const registrar = op.registrar ?? ((l: string) => console.warn(l));
  let PDFParse: new (o: { data: Uint8Array }) => PdfParseLike;
  try {
    PDFParse = (op.cargar ? await op.cargar() : ((await import("pdf-parse")) as unknown as Awaited<ReturnType<NonNullable<OpcionesPdf["cargar"]>>>)).PDFParse;
  } catch (e) {
    registrar(`[documentos] pdf-parse no se pudo cargar clase=${claseDe(e)}`);
    throw new LectorPdfNoDisponible();
  }
  // Una COPIA de los bytes, no una vista: en Node real pdf.js TRANSFIERE a su lector una vista que cubre todo su ArrayBuffer (medido con un PDF de 18 KB: el
  // buffer original quedó con longitud 0, «detached»; con un Buffer directo o con una copia, intacto). La copia deja los bytes originales enteros para guardarlos
  // o releerlos y cuesta lo que pesa el archivo (≤ BYTES_MAX) mientras dura la lectura. En vitest NO se reproduce: lo fija una prueba con un lector simulado.
  const parser = new PDFParse({ data: new Uint8Array(b) });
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
    const paginas: string[] = [];
    let total = 0;
    let largo = 0;
    for (let desde = 1; total === 0 || desde <= total; desde += LOTE_PAGINAS_PDF) {
      guardia?.revisar();
      const hasta = desde + LOTE_PAGINAS_PDF - 1;
      const lote = Array.from({ length: LOTE_PAGINAS_PDF }, (_, i) => desde + i);
      // `partial` con páginas que no existen se ignora; `total` llega en la primera respuesta.
      const r = await conTiempo(parser.getText({ partial: lote }));
      total = r.total;
      if (total === 0) return { ok: false, motivo: "pdf_danado" };
      for (const p of r.pages) {
        const t = p.text.trim();
        paginas.push(t);
        largo += t.length;
      }
      if (largo > capacidad + HOLGURA_CONTEO + paginas.length * 2) return { ok: false, motivo: "tope_caracteres" };
      if (hasta >= total) break;
    }
    const texto = paginas.join("\n\n").trim();
    if (texto.length < UMBRAL_TEXTO_PDF) {
      return total <= ESCANEO_PAGINAS_MAX
        ? { ok: true, estado: "escaneo_pendiente", texto: "", paginas: total, avisos: [] }
        : { ok: false, motivo: "escaneo_largo" };
    }
    if (texto.length > capacidad) return { ok: false, motivo: "tope_caracteres" };
    const sinTexto = paginas.filter((t) => t.length < umbralPagina).length;
    return { ok: true, estado: "listo", texto, paginas: total, avisos: sinTexto > 0 ? [aviso("paginas_sin_texto", sinTexto)] : [] };
  } catch (e) {
    if (e instanceof TiempoExcedido) return { ok: false, motivo: "tiempo_excedido" };
    // Un fallo de MEMORIA nuestro (asignación imposible) NO es un archivo dañado: se relanza para que quien llama lo trate como error interno.
    if (esFalloDeMemoria(e)) throw e;
    // pdf.js nombra el caso: pide contraseña (o la que hay no sirve) → protegido; cualquier otra falla del documento → dañado.
    if (claseDe(e) === "PasswordException") return { ok: false, motivo: "protegido" };
    registrar(`[documentos] pdf ilegible clase=${claseDe(e)}`);
    return { ok: false, motivo: "pdf_danado" };
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
