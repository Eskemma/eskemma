// lib/moddulo/documentos/pdf/protocoloPdf.mjs
// Vocabulario ÚNICO del protocolo entre el padre y el hijo que lee PDF (1a-1c-1). Lo importan AMBOS lados: el hijo (.mjs plano, sin TypeScript) y el padre.
// NINGÚN número de dominio vive aquí ni en `nucleoPdf.mjs`/`hijoPdf.mjs`: el padre manda la configuración en el primer mensaje (H-V162: una sola definición).
//
// FLUJO: hijo → «listo» (ya cargó la librería) | «no_disponible» (no pudo cargarla) → padre → UNA línea de cabecera con la configuración y el largo, y luego los bytes →
// hijo → «resultado» | «fallo». El padre trata TODO lo que sale del hijo como dato no confiable (se valida en `protocolo.ts`).

/** Separador de líneas del protocolo (el código de «\n»): se define UNA vez, para que ningún lado escriba el número suelto. */
export const SALTO_DE_LINEA = "\n".charCodeAt(0);

export const MENSAJE = Object.freeze({
  LISTO: "listo",
  NO_DISPONIBLE: "no_disponible",
  RESULTADO: "resultado",
  FALLO: "fallo",
});
/** Fallos que el hijo reporta él mismo: la asignación de memoria imposible (RangeError y códigos de Node). */
export const FALLOS_HIJO = Object.freeze({ MEMORIA: "memoria" });
/** Causas de muerte (vocabulario CERRADO del registro, `causa=`): las tres primeras las provoca NUESTRO vigilante; «otro» es todo lo demás. */
export const CAUSAS_MUERTE = Object.freeze(["tiempo", "memoria", "salida", "otro"]);
/** Motivos de infraestructura (vocabulario cerrado, `infra=`): el problema es NUESTRO, no del archivo. */
export const MOTIVOS_INFRA = Object.freeze(["no_lanzado", "antes_de_listo", "sin_medicion", "lector_no_disponible", "arranque_lento", "sin_memoria"]);
/** Rechazos de dominio que el núcleo puede devolver (los códigos de siempre de la ingesta de PDF). */
export const MOTIVOS_NUCLEO = Object.freeze(["protegido", "pdf_danado", "tope_caracteres", "escaneo_largo"]);
export const AVISOS_NUCLEO = Object.freeze(["paginas_sin_texto"]);
export const ESTADOS_NUCLEO = Object.freeze(["listo", "escaneo_pendiente"]);

/** Campos de la configuración de dominio que el padre manda al hijo (todos números positivos). */
export const CAMPOS_CONFIG = Object.freeze(["capacidad", "holgura", "lote", "umbralTexto", "umbralPagina", "escaneoMax", "bytesMax"]);

/** Valida la configuración recibida: lanza si falta un campo o no es un número finito positivo (el hijo NO tiene valores por omisión). */
export function validarConfig(cfg) {
  if (cfg === null || typeof cfg !== "object") throw new TypeError("config_invalida");
  for (const k of CAMPOS_CONFIG) {
    const v = cfg[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) throw new TypeError("config_invalida");
  }
  return cfg;
}
