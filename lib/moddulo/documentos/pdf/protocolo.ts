// lib/moddulo/documentos/pdf/protocolo.ts
// Lado del PADRE del protocolo con el hijo (1a-1c-1). TODO lo que sale del hijo es dato NO confiable: se valida la forma y los tamaños de cada línea y lo que no
// cuadra es «inválido» (nunca se usa a ciegas). Puro. El vocabulario compartido vive en `protocoloPdf.mjs`.
import { AVISOS_NUCLEO, ESTADOS_NUCLEO, FALLOS_HIJO, MENSAJE, MOTIVOS_NUCLEO, type ConfigNucleoPdf } from "./protocoloPdf.mjs";
import type { ResultadoNucleo } from "./nucleoPdf.mjs";

export type MensajeHijo =
  | { tipo: "listo" }
  | { tipo: "no_disponible" }
  | { tipo: "resultado"; r: ResultadoNucleo }
  | { tipo: "fallo_memoria" };

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const esEnteroNoNegativo = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;

/** Valida el cuerpo de un «resultado». `null` si algo no cuadra: un campo desconocido, un tipo equivocado o un texto más largo que la capacidad. */
export function validarResultado(r: unknown, cfg: Pick<ConfigNucleoPdf, "capacidad">): ResultadoNucleo | null {
  if (!esObjeto(r)) return null;
  if (r.ok === false) {
    const claves = Object.keys(r);
    if (claves.length !== 2 || typeof r.motivo !== "string" || !(MOTIVOS_NUCLEO as readonly string[]).includes(r.motivo)) return null;
    return { ok: false, motivo: r.motivo };
  }
  if (r.ok !== true || typeof r.estado !== "string" || !(ESTADOS_NUCLEO as readonly string[]).includes(r.estado)) return null;
  if (typeof r.texto !== "string" || r.texto.length > cfg.capacidad || !esEnteroNoNegativo(r.paginas) || !Array.isArray(r.avisos) || r.avisos.length > 1) return null;
  const avisos: { codigo: "paginas_sin_texto"; cantidad: number }[] = [];
  for (const a of r.avisos) {
    if (!esObjeto(a) || typeof a.codigo !== "string" || !(AVISOS_NUCLEO as readonly string[]).includes(a.codigo) || !esEnteroNoNegativo(a.cantidad) || a.cantidad > (r.paginas as number)) return null;
    avisos.push({ codigo: "paginas_sin_texto", cantidad: a.cantidad });
  }
  if (r.estado === "escaneo_pendiente") {
    if (r.texto !== "" || avisos.length > 0) return null;
    return { ok: true, estado: "escaneo_pendiente", texto: "", paginas: r.paginas as number, avisos: [] };
  }
  return { ok: true, estado: "listo", texto: r.texto, paginas: r.paginas as number, avisos };
}

/** Interpreta UNA línea de la salida del hijo. `null` = línea inválida (no es JSON, tipo desconocido o cuerpo que no cuadra). */
export function parsearLineaHijo(linea: string, cfg: Pick<ConfigNucleoPdf, "capacidad">): MensajeHijo | null {
  let o: unknown;
  try {
    o = JSON.parse(linea);
  } catch {
    return null;
  }
  if (!esObjeto(o) || typeof o.t !== "string") return null;
  switch (o.t) {
    case MENSAJE.LISTO:
      return Object.keys(o).length === 1 ? { tipo: "listo" } : null;
    case MENSAJE.NO_DISPONIBLE:
      return Object.keys(o).length === 1 ? { tipo: "no_disponible" } : null;
    case MENSAJE.FALLO:
      return o.clase === FALLOS_HIJO.MEMORIA && Object.keys(o).length === 2 ? { tipo: "fallo_memoria" } : null;
    case MENSAJE.RESULTADO: {
      if (Object.keys(o).length !== 2) return null;
      const r = validarResultado(o.r, cfg);
      return r ? { tipo: "resultado", r } : null;
    }
    default:
      return null;
  }
}
