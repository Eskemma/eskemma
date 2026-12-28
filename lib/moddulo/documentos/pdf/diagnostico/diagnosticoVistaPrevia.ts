// RUTA TEMPORAL (vista-previa-diag; se elimina en el corte que registre las mediciones, ver CLAUDE.md). Núcleo de la ruta de diagnóstico de las vistas previas de Vercel: mide el padre con Next,
// que el lector aislado de PDF ARRANQUE dentro de la función desplegada y si dos peticiones comparten instancia (H-V176, H-V179).
// NO toca Firestore, Storage, el modelo ni la red; NO usa `documentosFreno` (llama a `leerPdfAislado` directo, con el semáforo de instancia). La salida son SOLO números, clases cerradas y
// booleanos: nunca rutas, nombres de archivo, valores de variables ni contenido.
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import { PDF_HIJO_SCRIPT } from "../../constantes";
import { Ocupado, semaforoDeInstancia, type Semaforo } from "../../semaforo";
import { leerPdfAislado, type DepsLeerPdfAislado, type ResultadoPdfAislado } from "../leerPdfAislado";
import { crearPdfEscaneado, crearPdfTexto } from "./pdfsSinteticos";

/** La ruta existe SOLO en vistas previas de Vercel: producción, local y cualquier otro valor → 404. */
export const esVistaPrevia = (env: Record<string, string | undefined> = process.env): boolean => env.VERCEL_ENV === "preview";

const MB = 1048576;
const mb = (bytes: number): number => Math.round((bytes / MB) * 10) / 10;

export type CasoDiagnostico = { id: "texto_1p" | "texto_50p" | "escaneo_20p"; pdf: () => Buffer };
export const CASOS: CasoDiagnostico[] = [
  { id: "texto_1p", pdf: () => crearPdfTexto(1) },
  { id: "texto_50p", pdf: () => crearPdfTexto(50) },
  { id: "escaneo_20p", pdf: () => crearPdfEscaneado(20) },
];

// ── estado del proceso (vive mientras viva la instancia: sirve para ver si dos pestañas caen en la misma) ──
let peticionesAtendidas = 0;
export const contarPeticion = (): number => ++peticionesAtendidas;
export const _reiniciarContador = (): void => {
  peticionesAtendidas = 0;
};

export interface DepsDiagnostico {
  leer?: (bytes: Buffer, deps: DepsLeerPdfAislado) => Promise<ResultadoPdfAislado>;
  semaforo?: Semaforo;
  rss?: () => number;
  ahora?: () => number;
  /** Importa los módulos pesados que el chat también carga (solo se importan: nada se inicializa ni se llama). */
  importarPesados?: () => Promise<void>;
  existe?: (ruta: string) => boolean;
  listar?: (ruta: string) => string[];
  cwd?: () => string;
  muestreoMs?: number;
}

/** Los mismos módulos pesados de bibliotecas que carga la ruta del chat, SIN `getFirestore`, sin inicializar la app y sin crear el cliente del modelo. */
async function importarPesadosReales(): Promise<void> {
  await Promise.all([import("firebase-admin/app"), import("firebase-admin/firestore"), import("firebase-admin/storage"), import("@anthropic-ai/sdk")]);
}

const FRAGMENTO = /^[a-z_]+$/;
/** De las líneas de registro del lector solo se toman números y palabras de un vocabulario cerrado. */
export function resumirRegistro(lineas: string[]): { intentos: number; hijoPicoMb: number | null; topeMb: number | null; origenTope: string | null; infra: string | null; causa: string | null; senal: string | null } {
  let intentos = 0;
  let hijoPicoMb: number | null = null;
  let topeMb: number | null = null;
  let origenTope: string | null = null;
  let infra: string | null = null;
  let causa: string | null = null;
  let senal: string | null = null;
  const palabra = (l: string, k: string): string | null => {
    const v = l.match(new RegExp(`${k}=([A-Za-z_]+)`))?.[1];
    return v && (FRAGMENTO.test(v) || /^SIG[A-Z0-9]+$/.test(v)) ? v : null;
  };
  for (const l of lineas) {
    if (l.includes("pdf aislado intento=")) {
      intentos++;
      const p = Number(l.match(/picoMB=(\d+)/)?.[1]);
      if (Number.isFinite(p)) hijoPicoMb = Math.max(hijoPicoMb ?? 0, p);
      infra = palabra(l, "infra") ?? infra;
      causa = palabra(l, "causa") ?? causa;
      senal = palabra(l, "senal") ?? senal;
    } else if (l.includes("pdf tope memoria")) {
      const t = Number(l.match(/topeMB=(-?\d+)/)?.[1]);
      if (Number.isFinite(t)) topeMb = t;
      origenTope = palabra(l, "origen") ?? origenTope;
    }
  }
  return { intentos, hijoPicoMb, topeMb, origenTope, infra, causa, senal };
}

interface ResultadoCaso {
  caso: string;
  resultado: string;
  ms: number;
  esperaSemaforoMs: number;
  paginas: number | null;
  padreRssMb: { antes: number; pico: number; despues: number };
  hijoPicoMb: number | null;
  topeMb: number | null;
  origenTope: string | null;
  intentos: number;
  causa: string | null;
  infra: string | null;
  senal: string | null;
}

/** Una lectura aislada, con el semáforo de instancia y el RSS del padre muestreado cada `muestreoMs` mientras dura. */
export async function medirCaso(id: string, pdf: Buffer, d: Required<Pick<DepsDiagnostico, "leer" | "semaforo" | "rss" | "ahora" | "muestreoMs">>): Promise<ResultadoCaso> {
  const lineas: string[] = [];
  const antes = d.rss();
  let pico = antes;
  const t0 = d.ahora();
  const timer = setInterval(() => {
    pico = Math.max(pico, d.rss());
  }, d.muestreoMs);
  let resultado = "";
  let paginas: number | null = null;
  let entro = t0;
  try {
    const r = await d.semaforo.ejecutar(async () => {
      entro = d.ahora();
      return d.leer(pdf, { registrar: (l) => lineas.push(l) });
    });
    resultado = r.ok ? r.estado : r.motivo;
    paginas = r.ok && typeof (r as { paginas?: number }).paginas === "number" ? (r as { paginas?: number }).paginas! : null;
  } catch (e) {
    // Solo la CLASE y un motivo cerrado: nunca el mensaje.
    resultado = e instanceof Ocupado ? "ocupado" : e instanceof Error && FRAGMENTO.test((e as { motivo?: string }).motivo ?? "") ? `error_${(e as { motivo?: string }).motivo}` : `error_${e instanceof Error ? e.name.replace(/[^A-Za-z]/g, "") : "desconocido"}`;
    entro = d.ahora();
  } finally {
    clearInterval(timer);
  }
  const t1 = d.ahora();
  pico = Math.max(pico, d.rss());
  const reg = resumirRegistro(lineas);
  return {
    caso: id,
    resultado,
    ms: Math.round(t1 - t0),
    esperaSemaforoMs: Math.round(entro - t0),
    paginas,
    padreRssMb: { antes: mb(antes), pico: mb(pico), despues: mb(d.rss()) },
    hijoPicoMb: reg.hijoPicoMb,
    topeMb: reg.topeMb,
    origenTope: reg.origenTope,
    intentos: reg.intentos,
    causa: reg.causa,
    infra: reg.infra,
    senal: reg.senal,
  };
}

// `turbopackIgnore`: sin él, el rastreo de Next lee estas rutas dinámicas como «cualquier archivo del proyecto» y mete ~24 000 archivos (todo el repo) en la función (medido en este corte).
const existeReal = (r: string): boolean => existsSync(/* turbopackIgnore: true */ r);
const listarReal = (r: string): string[] => {
  try {
    return readdirSync(/* turbopackIgnore: true */ r);
  } catch {
    return [];
  }
};

/** Existencia (booleanos, sin imprimir rutas) del script del hijo y del binario nativo de @napi-rs/canvas para Linux. */
export function existenciaArchivos(d: Pick<DepsDiagnostico, "existe" | "listar" | "cwd"> = {}): { scriptHijo: boolean; canvasLinuxGnu: boolean; canvasLinuxMusl: boolean; canvasLinuxOtro: boolean } {
  const cwd = (d.cwd ?? process.cwd)();
  const existe = d.existe ?? existeReal;
  const listar = d.listar ?? listarReal;
  // OJO: cadenas simples, no `path.join(process.cwd(), …)` (el rastreo de Next lo leería como «todo el repo»: ver `leerPdfAislado.ts`).
  const scriptHijo = existe(`${cwd}/${PDF_HIJO_SCRIPT}`);
  const dirs = listar(`${cwd}/node_modules/@napi-rs`);
  const conNode = (dir: string) => listar(`${cwd}/node_modules/@napi-rs/${dir}`).some((f) => f.endsWith(".node"));
  const linux = dirs.filter((x) => x.startsWith("canvas-linux-x64"));
  return {
    scriptHijo,
    canvasLinuxGnu: linux.some((x) => x.endsWith("-gnu") && conNode(x)),
    canvasLinuxMusl: linux.some((x) => x.endsWith("-musl") && conNode(x)),
    canvasLinuxOtro: dirs.some((x) => x.startsWith("canvas-") && !x.startsWith("canvas-linux-x64") && conNode(x)),
  };
}

export async function ejecutarDiagnostico(opciones: { paralelo?: number; soloCaso?: string | null }, deps: DepsDiagnostico = {}) {
  const peticion = contarPeticion();
  const rss = deps.rss ?? (() => process.memoryUsage().rss);
  const ahora = deps.ahora ?? (() => performance.now());
  const d = { leer: deps.leer ?? leerPdfAislado, semaforo: deps.semaforo ?? semaforoDeInstancia, rss, ahora, muestreoMs: deps.muestreoMs ?? 100 };
  const rssInicio = rss();
  await (deps.importarPesados ?? importarPesadosReales)();
  const rssTrasImports = rss();
  const casos: ResultadoCaso[] = [];
  const elegidos = CASOS.filter((c) => !opciones.soloCaso || c.id === opciones.soloCaso);
  for (const c of elegidos) casos.push(await medirCaso(c.id, c.pdf(), d));
  let paralelo: ResultadoCaso[] | null = null;
  const n = Math.min(Math.max(Math.floor(opciones.paralelo ?? 0), 0), 2);
  if (n >= 2) {
    const base = CASOS[1];
    const pdf = base.pdf();
    paralelo = await Promise.all([medirCaso(`${base.id}_a`, pdf, d), medirCaso(`${base.id}_b`, pdf, d)]);
  }
  return {
    globales: {
      node: process.version,
      totalMemMb: Math.round(os.totalmem() / MB),
      cpus: os.cpus().length,
      constrainedMemMb: typeof process.constrainedMemory === "function" ? Math.round(process.constrainedMemory() / MB) : null,
      vidaProcesoS: Math.round(process.uptime()),
      peticionesAtendidas: peticion,
      padreRssMb: { alInicio: mb(rssInicio), trasImportarPesados: mb(rssTrasImports), alFinal: mb(rss()) },
      semaforo: d.semaforo.estado(),
      ...existenciaArchivos(deps),
    },
    casos,
    paralelo,
  };
}
