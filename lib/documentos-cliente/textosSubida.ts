// lib/documentos-cliente/textosSubida.ts
// docs-1b-B — Textos de la SUBIDA (estados por archivo y fallos por código) y la CLASIFICACIÓN de las respuestas del servidor. Español cotidiano, sin jerga ni ids. TODOS PROVISIONALES.
// HONESTIDAD: «listo» solo lo dice el servidor; un resultado ambiguo se dice como tal; ningún texto promete que el chat lea los documentos (H-V204 sigue pendiente).
// Puro y genérico: los textos de los rechazos del servidor (que viven en Moddulo) se INYECTAN con `textoServidor`; aquí solo están los de la pantalla.
import type { NotaListo } from "./cola";

export const TEXTOS_SUBIDA = {
  titulo: "Subir archivos",
  boton: "Elegir archivos",
  ayuda: (max: number, formatos: string) => `Puedes elegir hasta ${max} archivos a la vez (${formatos}). Se suben de uno en uno.`,
  excedidos: (max: number, n: number) => (n === 1 ? `Solo caben ${max} archivos por tanda: 1 archivo no se agregó. Elígelo de nuevo cuando termine la tanda.` : `Solo caben ${max} archivos por tanda: ${n} archivos no se agregaron. Elígelos de nuevo cuando termine la tanda.`),
  listaLlenaSubida: (max: number) => `La lista ya tiene ${max} documentos. Puedes subir una versión nueva de un documento que ya está, pero un documento con otro nombre se rechazará hasta que quites alguno.`,
  totalLleno: (max: number) => `Este proyecto ya guarda ${max} documentos en total (cuentan las versiones anteriores y los quitados), así que no se pueden subir más por ahora.`,
  enCola: "En cola",
  solicitando: "Preparando…",
  subiendo: "Subiendo…",
  procesando: "Procesando…",
  listo: "Listo: guardado en el proyecto.",
  fallo: "No se pudo subir",
  quitar: "Quitar de la cola",
  reintentar: "Reintentar",
  limpiar: "Quitar los terminados",
  region: "Estado de las subidas",
  progresoDe: (nombre: string) => `Progreso de «${nombre}»`,
  avisoSalida: "Hay archivos subiéndose. Si sales ahora, se cancelan. ¿Quieres salir?",
  seguirSubiendo: "Seguir subiendo",
  salirYCancelar: "Salir y cancelar",
  volver: "Volver",
  descartar: "Descartar",
  genericoFallo: "No se pudo subir este archivo. Inténtalo de nuevo.",
} as const;

export const TEXTOS_NOTA_LISTO: Record<Exclude<NotaListo, null>, string> = {
  escaneo: "Guardado. Es un escaneo (imágenes de páginas, sin texto) y todavía no se puede leer.",
  duplicado: "Este documento ya estaba en el proyecto.",
  aparece_en_lista: "El servidor no confirmó el resultado, pero el documento aparece en la lista.",
};

/** Fallos que pone la propia pantalla (no vienen del servidor). */
const TEXTOS_PROPIOS: Record<string, string> = {
  red_solicitar: "No se pudo conectar con el servidor. No se subió el archivo.",
  sesion: "Tu sesión expiró. Vuelve a iniciar sesión.",
  sin_acceso: "Ya no tienes acceso a este proyecto, o no puedes subir documentos en él.",
  sin_permiso_storage: "No se pudo subir el archivo: no hay permiso para guardarlo. Avísanos si vuelve a pasar.",
  red_subida: "Se cortó la subida. El archivo no quedó guardado en el proyecto.",
  subida_fallida: "No se pudo subir el archivo. No quedó guardado en el proyecto.",
  ambiguo: "El servidor no confirmó el resultado. Revisa la lista antes de intentarlo de nuevo.",
  no_aparece: "El servidor no confirmó el resultado y el documento no aparece en la lista. Puedes intentarlo de nuevo.",
  respuesta_invalida: "El servidor respondió algo inesperado. Revisa la lista antes de intentarlo de nuevo.",
};

/**
 * Texto de un fallo por código. `textoServidor` entrega el texto de los rechazos que conoce el servidor (o `null`).
 * Un código desconocido cae al texto genérico, que NO afirma nada sobre qué pasó.
 */
export function textoDeFallo(codigo: string | null, textoServidor: (c: string) => string | null): string {
  if (!codigo) return TEXTOS_SUBIDA.genericoFallo;
  if (Object.prototype.hasOwnProperty.call(TEXTOS_PROPIOS, codigo)) return TEXTOS_PROPIOS[codigo];
  return textoServidor(codigo) ?? TEXTOS_SUBIDA.genericoFallo;
}

/** Códigos para los que reintentar tiene sentido (el archivo en sí no fue rechazado). Los demás son rechazos del archivo: reintentar daría lo mismo. */
export const CODIGOS_REINTENTABLES: ReadonlySet<string> = new Set([
  "ocupado", "archivo_no_subido", "subida_en_curso", "subida_expirada", "se_esta_eliminando", "error_interno", "red_solicitar", "red_subida", "subida_fallida", "ambiguo", "no_aparece",
  "subidas_pendientes", "subidas_pendientes_persona", "pdf_pausado", "respuesta_invalida",
]);

export type FaseFallo = "solicitar" | "subir" | "registrar";
export interface Respuesta {
  status: number;
  cuerpo: unknown;
}
export interface Clasificado {
  codigo: string;
  ambiguo: boolean;
  reintentable: boolean;
  /** La subida pedida ya no sirve (venció): el reintento pide otra. */
  descartarSubida: boolean;
}
const codigoDe = (cuerpo: unknown): string | null => {
  const e = typeof cuerpo === "object" && cuerpo !== null ? (cuerpo as { error?: unknown }).error : null;
  return typeof e === "string" && /^[a-z0-9_]{1,60}$/.test(e) ? e : null;
};

/** Clasifica un fallo. `red` = la petición ni siquiera obtuvo respuesta. */
export function clasificarFallo(fase: FaseFallo, r: Respuesta | "red" | { storage: string }): Clasificado {
  const f = (codigo: string, ambiguo = false, descartarSubida = false): Clasificado => ({ codigo, ambiguo, reintentable: CODIGOS_REINTENTABLES.has(codigo) || ambiguo, descartarSubida });
  if (r === "red") return fase === "registrar" ? f("ambiguo", true) : f(fase === "solicitar" ? "red_solicitar" : "red_subida");
  if ("storage" in r) {
    if (r.storage === "storage/unauthorized" || r.storage === "storage/unauthenticated") return f("sin_permiso_storage");
    if (r.storage === "storage/retry-limit-exceeded" || r.storage === "storage/canceled" || r.storage === "storage/network-request-failed") return f("red_subida");
    return f("subida_fallida");
  }
  if (r.status === 401) return f("sesion");
  if (r.status === 404) return f("sin_acceso");
  const c = codigoDe(r.cuerpo);
  // Un 5xx SIN código del servidor (o con error_interno) no dice si se guardó: en el paso de confirmar es AMBIGUO.
  if (fase === "registrar" && r.status >= 500 && (c === null || c === "error_interno")) return f("ambiguo", true);
  if (c) return f(c, false, c === "subida_expirada");
  return f(fase === "registrar" ? "ambiguo" : "respuesta_invalida", fase === "registrar");
}

/** Interpreta la respuesta de «registrar»: éxito (con su nota) o fallo clasificado. */
export function interpretarRegistro(r: Respuesta | "red"): { ok: true; nota: NotaListo } | ({ ok: false } & Clasificado) {
  if (r !== "red" && (r.status === 200 || r.status === 201)) {
    const b = typeof r.cuerpo === "object" && r.cuerpo !== null ? (r.cuerpo as Record<string, unknown>) : null;
    if (b && typeof b.docId === "string") {
      if (b.duplicado === true) return { ok: true, nota: "duplicado" };
      return { ok: true, nota: b.estado === "solo_imagen" || b.estadoIngesta === "escaneo_pendiente" ? "escaneo" : null };
    }
    // Un «éxito» sin la forma esperada no se presenta como listo.
    return { ok: false, ...clasificarFallo("registrar", { status: 500, cuerpo: null }) };
  }
  return { ok: false, ...clasificarFallo("registrar", r) };
}
