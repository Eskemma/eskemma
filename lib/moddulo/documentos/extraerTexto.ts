// lib/moddulo/documentos/extraerTexto.ts
// TXT y CSV (1a-0b). SOLO SERVIDOR (Buffer). La codificación y la marca de orden de bytes ya las decidió `detectar()`.
import { CAPACIDAD_CARACTERES, TEXTO_BYTES_MAX } from "./constantes";
import type { InfoTexto } from "./detectar";
import type { ResultadoExtraccion } from "./tipos";

export interface OpcionesTexto {
  capacidad?: number;
  bytesMax?: number;
}

export function extraerTexto(b: Buffer, info: InfoTexto, op: OpcionesTexto = {}): ResultadoExtraccion {
  const capacidad = op.capacidad ?? CAPACIDAD_CARACTERES;
  // Más bytes de los que pueden caber en la capacidad (hasta 4 bytes por carácter): se rechaza ANTES de decodificar (no se gasta memoria en un texto que se va a rechazar).
  if (b.length > (op.bytesMax ?? TEXTO_BYTES_MAX)) return { ok: false, motivo: "tope_caracteres" };
  // Decodificación tolerante: un byte inválido es «�» y no un error (en windows-1252 no hay bytes inválidos).
  const crudo = new TextDecoder(info.codificacion).decode(b.subarray(info.saltar));
  // Saltos de línea normalizados; sin caracteres de control (salvo tabulación y salto) ni el carácter nulo.
  const texto = crudo.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (texto.length === 0) return { ok: false, motivo: "sin_texto" };
  if (texto.length > capacidad) return { ok: false, motivo: "tope_caracteres" };
  return { ok: true, texto, avisos: [] };
}
