// lib/moddulo/documentos/presupuesto.ts
// Presupuesto de documentos por envío (1a-0b). Puro, importable desde el cliente. NUNCA recorta nada: si se excede, la pantalla avisa y la persona
// decide con «usar / no usar» cada documento.
import { CARACTERES_POR_TOKEN, PRESUPUESTO_TOKENS_ENVIO, TOKENS_POR_PAGINA } from "./constantes";

/** Tokens estimados de un texto (estimación: se calibra en el corte del chat). */
export const tokensEstimados = (caracteres: number): number => Math.ceil(Math.max(0, caracteres) / CARACTERES_POR_TOKEN);

/** «≈ N páginas de texto» equivalentes a esos tokens. */
export const paginasEquivalentes = (tokens: number): number => Math.round(Math.max(0, tokens) / TOKENS_POR_PAGINA);

export interface EstadoPresupuesto {
  documentos: number;
  tokens: number;
  /** «≈ N páginas de texto» del total. */
  paginas: number;
  presupuesto: number;
  excede: boolean;
  /** Tokens que sobran sobre el presupuesto (0 si no se excede). */
  exceso: number;
}

/** Total de los documentos EN USO (cada uno aporta sus tokens, redondeados hacia arriba por separado: lo que la pantalla muestra por fila suma lo que muestra el total). */
export function calcularPresupuesto(enUso: ReadonlyArray<{ chars: number }>, presupuesto: number = PRESUPUESTO_TOKENS_ENVIO): EstadoPresupuesto {
  const tokens = enUso.reduce((s, d) => s + tokensEstimados(d.chars), 0);
  return { documentos: enUso.length, tokens, paginas: paginasEquivalentes(tokens), presupuesto, excede: tokens > presupuesto, exceso: Math.max(0, tokens - presupuesto) };
}
