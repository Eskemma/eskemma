// lib/moddulo/documentos/pdf/lecturaCompartida.ts
// Lectura de los PDF de UN MENSAJE del chat de Moddulo por el lector AISLADO y el MISMO semáforo que la ingesta (1a-1c-3b; H-V171). SOLO SERVIDOR.
//
// REGLAS (decididas por Raúl, 26-12-27):
//  • El semáforo del proceso (`semaforoDeInstancia`, N=1) se toma UNA SOLA VEZ por mensaje y los PDF se leen EN SERIE: los PDF de una misma persona no se esperan entre sí.
//  • Presupuesto de lectura por mensaje (`PRESUPUESTO_LECTURA_MENSAJE_MS`, 30 s): lo que no quepa se rechaza con «demasiados PDF pesados».
//  • Freno por persona (H-V170): se LEE antes de lanzar nada (una persona bloqueada no lanza ningún hijo) y los rechazos del vigilante anotan golpe (misma regla que `registrar`).
//  • Sin respaldo en proceso: si el lector no está disponible es un problema NUESTRO (nunca se lee el PDF en este proceso). Ningún texto culpa a otros ni afirma lo que no se hizo.
//  • SIN BLOQUEO MUTUO: esta función toma el semáforo; NO debe llamarse desde código que ya lo tenga (la ingesta lo tiene y llama a `leerPdfAislado` directo). Lo vigilan pruebas
//    estáticas y una dinámica (un semáforo de cupo 1 ocupado devuelve «ocupado» sin esperar de más).
// Solo se registra clase, estado y fase (nunca ids, nombres ni contenido).
import { anotarGolpesFreno, estadoFreno, leerMarcasFreno, segundosParaReintentar, type DbParaGolpe } from "../freno";
import { Ocupado, semaforoDeInstancia, type Semaforo } from "../semaforo";
import { textoRechazo } from "../textos";
import { leerPdfAislado, type ResultadoPdfAislado } from "./leerPdfAislado";
import {
  CODIGO_PDF_DANADO,
  CODIGO_PDF_DEMASIADOS_PESADOS,
  CODIGO_PDF_ESCANEO_LARGO,
  CODIGO_PDF_OCUPADO,
  CODIGO_PDF_PESADO,
  CODIGO_PDF_PROBLEMA_NUESTRO,
  CODIGO_PDF_PROTEGIDO,
  CODIGO_PDF_TEXTO_LARGO,
  textoPdfDanado,
  textoPdfDemasiadosPesados,
  textoPdfEscaneoLargo,
  textoPdfOcupado,
  textoPdfPesado,
  textoPdfProblemaNuestro,
  textoPdfProtegido,
  textoPdfTextoLargo,
} from "../../adjuntosChat";

/** Tiempo de LECTURA máximo (suma de los PDF) por mensaje. Con la espera del semáforo (20 s) deja el chat dentro de `maxDuration` 180 s. */
export const PRESUPUESTO_LECTURA_MENSAJE_MS = 30_000;

export interface PdfDeMensaje {
  nombre: string;
  buffer: Buffer;
}
export type LecturaPdfDeMensaje =
  | { tipo: "texto"; texto: string; paginas: number }
  | { tipo: "escaneo"; paginas: number }
  | { tipo: "rechazo"; status: 400 | 429 | 503; codigo: string; mensaje: string; headers?: Record<string, string> };

export interface DepsLecturaMensaje {
  uid: string;
  db: DbParaGolpe & { collection: (n: string) => { doc: (id: string) => { get: () => Promise<{ exists: boolean; data: () => unknown }> } } };
  /** Fase del chat (solo para el registro). */
  fase?: string;
  semaforo?: Semaforo;
  leerPdf?: (bytes: Buffer) => Promise<ResultadoPdfAislado>;
  ahora?: () => number;
  registrar?: (linea: string) => void;
  presupuestoMs?: number;
}

/** Fases del chat: la ÚNICA lista que se acepta para el registro. Cualquier otro valor (p. ej. el parámetro de la URL con saltos de línea o «=») se registra como «otra»: nunca texto de la persona (mismo criterio que H-V169). */
export const FASES_CHAT_REGISTRO = ["proposito", "exploracion", "investigacion"] as const;
export const faseParaRegistro = (f: unknown): string => (typeof f === "string" && (FASES_CHAT_REGISTRO as readonly string[]).includes(f) ? f : "otra");

const rechazo = (status: 400 | 429 | 503, codigo: string, mensaje: string, headers?: Record<string, string>): LecturaPdfDeMensaje => ({ tipo: "rechazo", status, codigo, mensaje, ...(headers ? { headers } : {}) });
const claseDe = (e: unknown) => (e as { name?: string } | null)?.name ?? "desconocida";

function rechazoDeMotivo(motivo: string, nombre: string): LecturaPdfDeMensaje | null {
  switch (motivo) {
    case "protegido": return rechazo(400, CODIGO_PDF_PROTEGIDO, textoPdfProtegido(nombre));
    case "pdf_danado": return rechazo(400, CODIGO_PDF_DANADO, textoPdfDanado(nombre));
    case "tope_caracteres": return rechazo(400, CODIGO_PDF_TEXTO_LARGO, textoPdfTextoLargo(nombre));
    case "escaneo_largo": return rechazo(400, CODIGO_PDF_ESCANEO_LARGO, textoPdfEscaneoLargo(nombre));
    case "pdf_excede_limites": return rechazo(400, CODIGO_PDF_PESADO, textoPdfPesado(nombre));
    default: return null; // motivo que no conocemos: quien llama lo registra (sin el motivo) y responde «problema de nuestra parte»
  }
}

/** Lee TODOS los PDF de un mensaje (una sola toma del semáforo, en serie). Nunca lanza: todo desenlace es un resultado. Devuelve un resultado por PDF, en el mismo orden. */
export async function leerPdfsDeMensaje(pdfs: PdfDeMensaje[], d: DepsLecturaMensaje): Promise<LecturaPdfDeMensaje[]> {
  if (pdfs.length === 0) return [];
  const registrar = d.registrar ?? ((l: string) => console.info(l));
  const ahora = d.ahora ?? (() => Date.now());
  const leer = d.leerPdf ?? ((b: Buffer) => leerPdfAislado(b));
  const semaforo = d.semaforo ?? semaforoDeInstancia;
  const presupuesto = d.presupuestoMs ?? PRESUPUESTO_LECTURA_MENSAJE_MS;
  const fase = faseParaRegistro(d.fase);
  const todos = (r: LecturaPdfDeMensaje) => pdfs.map(() => r);
  const linea = (estado: string, extra = "") => registrar(`[adjuntos] pdf resultado=${estado} fase=${fase} pdfs=${pdfs.length}${extra}`);

  // 1. Freno por persona: se LEE antes de tomar el semáforo y de lanzar nada. Si no se puede leer, no se lanza nada (fallo nuestro, nunca se asume «sin bloqueo»).
  let marcas: number[];
  try {
    marcas = await leerMarcasFreno(d.db, d.uid);
  } catch (e) {
    linea("freno_no_leido", ` clase=${claseDe(e)}`);
    return todos(rechazo(503, CODIGO_PDF_PROBLEMA_NUESTRO, textoPdfProblemaNuestro()));
  }
  const bloqueoDe = (m: number[]) => {
    const f = estadoFreno(m, ahora());
    if (!f.bloqueado) return null;
    const seg = segundosParaReintentar(f.liberaEnMs);
    return rechazo(429, "pdf_pausado", textoRechazo("pdf_pausado"), { "Retry-After": String(seg) });
  };
  const pausado = bloqueoDe(marcas);
  if (pausado) {
    linea("pdf_pausado");
    return todos(pausado);
  }

  // 2. UNA toma del semáforo para todo el mensaje; lectura en serie con presupuesto.
  try {
    return await semaforo.ejecutar(async () => {
      const salida: LecturaPdfDeMensaje[] = [];
      let usado = 0;
      let golpes = 0;
      let marcasActuales = marcas;
      for (const pdf of pdfs) {
        const bloqueo = golpes > 0 ? bloqueoDe(marcasActuales) : null;
        if (bloqueo) { salida.push(bloqueo); continue; }
        if (usado >= presupuesto) {
          salida.push(rechazo(400, CODIGO_PDF_DEMASIADOS_PESADOS, textoPdfDemasiadosPesados()));
          continue;
        }
        const inicio = ahora();
        try {
          const r = await leer(pdf.buffer);
          usado += Math.max(0, ahora() - inicio);
          if (r.ok) {
            salida.push(r.estado === "listo" ? { tipo: "texto", texto: r.texto, paginas: r.paginas } : { tipo: "escaneo", paginas: r.paginas });
          } else {
            const conocido = rechazoDeMotivo(r.motivo, pdf.nombre);
            // Un motivo desconocido NUNCA se muestra ni se registra tal cual (podría traer texto ajeno): solo el literal `motivo_desconocido`.
            if (!conocido) linea("motivo_desconocido");
            salida.push(conocido ?? rechazo(503, CODIGO_PDF_PROBLEMA_NUESTRO, textoPdfProblemaNuestro()));
            if (r.motivo === "pdf_excede_limites" && (r as { cuentaParaFreno?: boolean }).cuentaParaFreno === true) {
              golpes += 1;
              marcasActuales = [...marcasActuales, ahora()];
            }
          }
        } catch (e) {
          usado += Math.max(0, ahora() - inicio);
          // Lector no disponible o fallo inesperado: problema NUESTRO; nunca lectura en proceso.
          linea("lector_no_disponible", ` clase=${claseDe(e)}`);
          salida.push(rechazo(503, CODIGO_PDF_PROBLEMA_NUESTRO, textoPdfProblemaNuestro()));
        }
      }
      if (golpes > 0) {
        try {
          await anotarGolpesFreno(d.db, d.uid, ahora(), golpes);
        } catch (e) {
          linea("golpe_no_anotado", ` clase=${claseDe(e)}`); // no cambia lo ya decidido; solo queda el registro
        }
      }
      linea("leido", ` golpes=${golpes}`);
      return salida;
    });
  } catch (e) {
    if (e instanceof Ocupado) {
      linea("ocupado");
      return todos(rechazo(503, CODIGO_PDF_OCUPADO, textoPdfOcupado(), { "Retry-After": "5" }));
    }
    linea("error", ` clase=${claseDe(e)}`);
    return todos(rechazo(503, CODIGO_PDF_PROBLEMA_NUESTRO, textoPdfProblemaNuestro()));
  }
}
