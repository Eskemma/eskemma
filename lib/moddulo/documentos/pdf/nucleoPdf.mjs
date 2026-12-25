// lib/moddulo/documentos/pdf/nucleoPdf.mjs
// La lectura de un PDF con `pdf-parse` (v2) y sus reglas de dominio: UNA sola copia, la usan el hijo aislado y `extraerPdf.ts` (en proceso, solo pruebas y spike).
// No tiene números de dominio: todo llega en `cfg` (ver `protocoloPdf.mjs`). Es JavaScript plano porque el hijo se lanza con `node` sin compilar.
import { validarConfig } from "./protocoloPdf.mjs";

/** `RangeError` (p. ej. «Array buffer allocation failed») y los códigos de Node de asignación o tamaño imposible. */
export const esFalloDeMemoria = (e) => {
  const x = e ?? null;
  return x?.name === "RangeError" || x?.code === "ERR_BUFFER_TOO_LARGE" || x?.code === "ERR_STRING_TOO_LONG" || x?.code === "ERR_OUT_OF_MEMORY";
};
export const claseDe = (e) => (e ?? null)?.name ?? "desconocida";

/**
 * Opciones con las que se abre el documento. Una COPIA de los bytes, no una vista: en Node real pdf.js TRANSFIERE a su lector una vista que cubre todo su
 * ArrayBuffer (medido con un PDF de 18 KB: el buffer original quedó con longitud 0). `isEvalSupported: false`: pdf.js no compila código que venga del PDF;
 * `verbosity` mínimo: ningún aviso de pdf.js sale por la salida estándar (que en el hijo es el canal del protocolo).
 */
export const opcionesDeParser = (bytes) => ({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 });

/**
 * Lee todas las páginas por bloques y aplica las reglas de dominio. Devuelve un resultado de dominio (nunca lanza por reglas de dominio); los errores del lector
 * (contraseña, archivo dañado, memoria) SE LANZAN y los clasifica `motivoDeError`. `ganchos.revisar()` se llama entre bloques (tiempo) y `ganchos.conTiempo(p)` acota
 * la espera de cada bloque.
 */
export async function leerPdf(parser, cfg, ganchos = {}) {
  validarConfig(cfg);
  const paginas = [];
  let total = 0;
  let largo = 0;
  for (let desde = 1; total === 0 || desde <= total; desde += cfg.lote) {
    ganchos.revisar?.();
    const hasta = desde + cfg.lote - 1;
    const lote = Array.from({ length: cfg.lote }, (_, i) => desde + i);
    // `partial` con páginas que no existen se ignora; `total` llega en la primera respuesta.
    const pendiente = parser.getText({ partial: lote });
    const r = await (ganchos.conTiempo ? ganchos.conTiempo(pendiente) : pendiente);
    total = r.total;
    if (total === 0) return { ok: false, motivo: "pdf_danado" };
    for (const p of r.pages) {
      const t = p.text.trim();
      paginas.push(t);
      largo += t.length;
    }
    // Un documento legítimo con demasiado texto se rechaza AQUÍ, por el tope de caracteres de siempre (no es una bomba).
    if (largo > cfg.capacidad + cfg.holgura + paginas.length * 2) return { ok: false, motivo: "tope_caracteres" };
    if (hasta >= total) break;
  }
  const texto = paginas.join("\n\n").trim();
  if (texto.length < cfg.umbralTexto) {
    if (total > cfg.escaneoMax) return { ok: false, motivo: "escaneo_largo" };
    return { ok: true, estado: "escaneo_pendiente", texto: "", paginas: total, avisos: [] };
  }
  if (texto.length > cfg.capacidad) return { ok: false, motivo: "tope_caracteres" };
  const sinTexto = paginas.filter((t) => t.length < cfg.umbralPagina).length;
  return { ok: true, estado: "listo", texto, paginas: total, avisos: sinTexto > 0 ? [{ codigo: "paginas_sin_texto", cantidad: sinTexto }] : [] };
}

/** Clasifica un error LANZADO por el lector: «memoria» (nuestro, no del archivo), «protegido» (contraseña) o «pdf_danado» (cualquier otra falla del documento). */
export function motivoDeError(e) {
  if (esFalloDeMemoria(e)) return { tipo: "memoria" };
  if (claseDe(e) === "PasswordException") return { tipo: "rechazo", motivo: "protegido" };
  return { tipo: "rechazo", motivo: "pdf_danado", clase: claseDe(e) };
}
