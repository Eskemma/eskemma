// lib/moddulo/documentos/ingerir.ts
// Orquesta la ingesta de UN documento (1a-0b). SOLO SERVIDOR. Sin rutas, sin Firestore y sin Storage: todo lo externo entra por `deps`.
//
// ORDEN: (a) identificar (detectar + sha-256 → docId y huella ANTES de extraer) → (b) `yaExiste(docId)`: si ya está, no se extrae → (c) semáforo →
// (d) aviso de CRC32 (una vez por proceso) → (e) extraer según el tipo → (f) resultado. Los bytes se leen UNA vez: todo sale de ESTOS bytes.
// UNA línea de registro por ingesta: tipo, bytes, ms, rssMB y resultado (nunca nombres, ids ni contenido).
import { detectar } from "./detectar";
import { extraerDocx, motivoDeError } from "./extraerDocx";
import { extraerTexto } from "./extraerTexto";
import { extraerXlsx } from "./extraerXlsx";
import { crearGuardia, type Guardia } from "./guardiaTiempo";
import { LectorPdfNoDisponible } from "./pdf/errores";
import { leerPdfAislado, type ResultadoPdfAislado } from "./pdf/leerPdfAislado";
import { tokensEstimados } from "./presupuesto";
import { Ocupado, semaforoDeInstancia, type Semaforo } from "./semaforo";
import { textoRechazo } from "./textos";
import type { Aviso, EstadoIngesta, Tipo } from "./tipos";
import { docIdDeHuella, huellaDeBytes } from "./versiones";
import { avisarSiFaltaCrc32 } from "./zipSeguro";

export interface DepsIngesta {
  /** Si el llamador ya tiene ese `docId`, no se extrae nada (ahorra la lectura y la memoria). */
  yaExiste?: (docId: string) => Promise<boolean> | boolean;
  /** Un semáforo propio, o `"ya_tomado"`: quien llama (la ruta de `registrar`) ya tomó el turno ANTES de descargar y NO se espera dos veces. Por omisión, el de la instancia. */
  semaforo?: Semaforo | "ya_tomado";
  registrar?: (linea: string) => void;
  /** Reloj en milisegundos (inyectable para las pruebas). */
  ahora?: () => number;
  /** Memoria residente del proceso en MB. */
  rssMB?: () => number;
  crearGuardia?: () => Guardia;
  /** Aviso (una vez por proceso) de que el runtime no trae CRC32. */
  avisarCrc32?: () => void;
  /**
   * Cómo se lee un PDF. Por omisión, la lectura AISLADA (`leerPdfAislado`: un proceso aparte que se vigila y se mata por tiempo y memoria). Desde 1a-1c-2 la ingesta NO tiene
   * camino en proceso para PDF (H-V161): inyectar otra función solo sirve para las pruebas.
   */
  leerPdf?: (bytes: Buffer) => Promise<ResultadoPdfAislado>;
  /** El archivo se llama «.md»: si su CONTENIDO es texto, se lee como Markdown (fiel, sin recortar). El contenido manda: un PDF o un binario con nombre «.md» NO se lee como Markdown. */
  markdown?: boolean;
}

export type ResultadoIngesta =
  | {
      ok: true;
      omitido?: false;
      docId: string;
      huella: string;
      tipo: Tipo;
      estado: EstadoIngesta;
      texto: string;
      avisos: Aviso[];
      chars: number;
      tokens: number;
      paginas?: number;
    }
  /** El llamador ya tenía ese documento: no se extrajo nada. */
  | { ok: true; omitido: true; docId: string; huella: string; tipo: Tipo }
  /** `cuentaParaFreno`: el rechazo lo causó NUESTRO vigilante (tiempo, memoria o salida): cuenta para el freno por persona (H-V170). */
  | { ok: false; motivo: string; texto: string; docId?: string; cuentaParaFreno?: true };

/** Lo que devuelve cualquier lector: el PDF añade `estado` y `páginas`. */
type Extraido = { ok: true; texto: string; avisos: Aviso[]; estado?: EstadoIngesta; paginas?: number } | { ok: false; motivo: string; cuentaParaFreno?: boolean };

let crcAvisado = false;
/** Solo para pruebas: vuelve a permitir el aviso de CRC32. */
export function _reiniciarAvisoCrc32(): void {
  crcAvisado = false;
}
function avisarCrc32UnaVez(deps: DepsIngesta): void {
  if (crcAvisado) return;
  crcAvisado = true;
  (deps.avisarCrc32 ?? (() => void avisarSiFaltaCrc32()))();
}

/**
 * VOCABULARIO CERRADO de `resultado=` en las líneas de ingesta (H-V169). Sin ids, nombres ni rutas. Además de estos, los MOTIVOS de rechazo de `textos.ts`
 * (`TEXTOS_RECHAZO`) y `error:<Clase>` (solo la clase del error NUESTRO) son válidos; `error` solo se usa para fallos reales.
 * `tipo=`: el tipo detectado, `duplicado` (duplicado de CONTENIDO), `desconocido` (falló antes de saberse) o `ninguno` (nunca se determinó: la petición perdió la carrera
 * o no llegó a leer el objeto).
 */
export const RESULTADOS_INGESTA_BASE = ["ok", "escaneo_pendiente", "duplicado", "ocupado", "lector_no_disponible", "error"] as const;

/** `bytes` es opcional: solo se incluye cuando se LEYÓ del objeto (metadatos) o de los bytes recibidos; nunca el tamaño que la persona declaró sin verificar. */
export function lineaDeIngesta(d: { tipo: string; bytes: number | null; ms: number; rssMB: number; resultado: string }): string {
  const bytes = d.bytes === null ? "" : ` bytes=${d.bytes}`;
  return `[documentos] ingesta tipo=${d.tipo}${bytes} ms=${Math.round(d.ms)} rssMB=${Math.round(d.rssMB)} resultado=${d.resultado}`;
}

export async function ingerir(bytes: Buffer, deps: DepsIngesta = {}): Promise<ResultadoIngesta> {
  const ahora = deps.ahora ?? (() => performance.now());
  const rssMB = deps.rssMB ?? (() => process.memoryUsage().rss / (1024 * 1024));
  const registrar = deps.registrar ?? ((l: string) => console.info(l));
  const semaforoDado = deps.semaforo ?? semaforoDeInstancia;
  const ejecutar = <T>(f: () => Promise<T>): Promise<T> => (semaforoDado === "ya_tomado" ? f() : semaforoDado.ejecutar(f));
  const inicio = ahora();
  let tipoLog: string = "desconocido";
  let resultadoLog = "error";
  try {
    // (a) Identificar.
    const det = detectar(bytes);
    if (!det.ok) {
      resultadoLog = det.motivo;
      return { ok: false, motivo: det.motivo, texto: textoRechazo(det.motivo) };
    }
    tipoLog = det.tipo;
    const huella = huellaDeBytes(bytes);
    const docId = docIdDeHuella(huella);
    // (b) ¿Ya existe?
    if (deps.yaExiste && (await deps.yaExiste(docId))) {
      resultadoLog = "duplicado";
      return { ok: true, omitido: true, docId, huella, tipo: det.tipo };
    }
    // (c) Semáforo + (d) CRC32 + (e) extraer.
    const r = await ejecutar<Extraido>(async () => {
      avisarCrc32UnaVez(deps);
      const guardia = (deps.crearGuardia ?? (() => crearGuardia()))();
      if (det.tipo === "pdf") return (deps.leerPdf ?? ((b) => leerPdfAislado(b)))(bytes);
      if (det.tipo === "docx") return extraerDocx(bytes, det.zip!, { guardia });
      if (det.tipo === "xlsx") return extraerXlsx(bytes, det.zip!, { guardia });
      return extraerTexto(bytes, det.texto!, { markdown: deps.markdown === true });
    });
    if (!r.ok) {
      resultadoLog = r.motivo;
      return { ok: false, motivo: r.motivo, texto: textoRechazo(r.motivo), docId, ...(r.cuentaParaFreno ? { cuentaParaFreno: true as const } : {}) };
    }
    const estado: EstadoIngesta = r.estado ?? "listo";
    resultadoLog = estado === "listo" ? "ok" : estado;
    const chars = r.texto.length;
    return {
      ok: true,
      docId,
      huella,
      tipo: det.tipo,
      estado,
      texto: r.texto,
      avisos: r.avisos,
      chars,
      tokens: tokensEstimados(chars),
      ...(r.paginas !== undefined ? { paginas: r.paginas } : {}),
    };
  } catch (e) {
    if (e instanceof Ocupado) {
      resultadoLog = "ocupado";
      return { ok: false, motivo: "ocupado", texto: textoRechazo("ocupado") };
    }
    // Los errores conocidos de los lectores salen como rechazo; el resto es un problema NUESTRO (solo se registra la clase).
    const conocido = motivoDeError(e);
    if (conocido) {
      resultadoLog = conocido;
      return { ok: false, motivo: conocido, texto: textoRechazo(conocido) };
    }
    resultadoLog = e instanceof LectorPdfNoDisponible ? "lector_no_disponible" : `error:${(e as { name?: string } | null)?.name ?? "desconocida"}`;
    return { ok: false, motivo: "error_interno", texto: textoRechazo("error_interno") };
  } finally {
    registrar(lineaDeIngesta({ tipo: tipoLog, bytes: bytes.length, ms: ahora() - inicio, rssMB: rssMB(), resultado: resultadoLog }));
  }
}
