// lib/moddulo/documentos/detectar.ts
// Detección del tipo por CONTENIDO (nunca por la extensión ni por el tipo MIME que manda el cliente). SOLO SERVIDOR (Buffer, zipSeguro).
import { BYTES_MAX } from "./constantes";
import type { EntradaZip } from "./zipSeguro";
import { abrirZip } from "./zipSeguro";
import type { Rechazo, Tipo } from "./tipos";

export interface InfoTexto {
  codificacion: "utf-8" | "utf-16le" | "utf-16be" | "windows-1252";
  /** Bytes que se saltan al decodificar (la marca de orden de bytes). */
  saltar: number;
}
export type Detectado = { ok: true; tipo: Tipo; zip?: Map<string, EntradaZip>; texto?: InfoTexto } | Rechazo;

const MUESTRA_UTF8 = 1 << 20;
const OLE = 0xd0cf11e0;
/** Un contenedor OLE con `EncryptedPackage` es un Office moderno protegido con contraseña; sin él es un .doc/.xls antiguo. */
const FIRMA_PAQUETE_CIFRADO = Buffer.from("EncryptedPackage", "utf16le");

/** ¿Los primeros bytes son la firma de un PDF? (misma regla que `detectar`: «%PDF-n.n» en los primeros 16 bytes). Sirve para decidir leyendo SOLO el inicio de un objeto. */
export const pareceFirmaPdf = (inicio: Buffer): boolean => /^[\s\S]{0,16}%PDF-\d\.\d/.test(inicio.subarray(0, 24).toString("latin1"));

export function detectar(b: Buffer): Detectado {
  if (b.length === 0) return { ok: false, motivo: "vacio" };
  if (b.length > BYTES_MAX) return { ok: false, motivo: "tope_bytes" };
  // La firma debe estar AL INICIO (hasta 16 bytes: marca de orden de bytes o espacios) y con su versión («%PDF-1.7»). Un texto que solo menciona «%PDF-» no es un PDF.
  if (pareceFirmaPdf(b)) return { ok: true, tipo: "pdf" };
  if (b.length >= 4 && b.readUInt32BE(0) === 0x504b0304) {
    const z = abrirZip(b);
    if (!z.ok) return z;
    if (!z.mapa.has("[Content_Types].xml")) return { ok: false, motivo: "formato_no_admitido" };
    if (z.mapa.has("word/document.xml")) return { ok: true, tipo: "docx", zip: z.mapa };
    if (z.mapa.has("xl/workbook.xml")) return { ok: true, tipo: "xlsx", zip: z.mapa };
    // Un libro de Excel binario (.xlsb) es un ZIP con `xl/workbook.bin`: tiene su propio texto («guárdalo como .xlsx»).
    if (z.mapa.has("xl/workbook.bin")) return { ok: false, motivo: "formato_xlsb" };
    return { ok: false, motivo: "formato_no_admitido" };
  }
  if (b.length >= 8 && b.readUInt32BE(0) === OLE) return { ok: false, motivo: b.includes(FIRMA_PAQUETE_CIFRADO) ? "protegido" : "formato_antiguo" };
  // Texto. La marca de orden de bytes va ANTES de la regla de bytes nulos (UTF-16 trae nulos).
  let texto: InfoTexto | null = null;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) texto = { codificacion: "utf-8", saltar: 3 };
  else if (b[0] === 0xff && b[1] === 0xfe) texto = { codificacion: "utf-16le", saltar: 2 };
  else if (b[0] === 0xfe && b[1] === 0xff) texto = { codificacion: "utf-16be", saltar: 2 };
  if (!texto) {
    const muestra = b.subarray(0, 8192);
    if (muestra.includes(0)) return { ok: false, motivo: "formato_no_admitido" };
    try {
      // Si el archivo es más grande que la muestra, el corte puede caer a mitad de una letra de varios bytes: con `stream: true` el
      // decodificador espera el resto en vez de fallar. Con el archivo completo (≤ 1 MiB) no se usa: una letra truncada al final SÍ es inválida.
      const corta = b.length > MUESTRA_UTF8;
      new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, Math.min(b.length, MUESTRA_UTF8)), { stream: corta });
      texto = { codificacion: "utf-8", saltar: 0 };
    } catch {
      let raros = 0;
      for (const x of muestra) if (x < 32 && x !== 9 && x !== 10 && x !== 13) raros++;
      if (raros / muestra.length >= 0.01) return { ok: false, motivo: "formato_no_admitido" };
      texto = { codificacion: "windows-1252", saltar: 0 };
    }
  }
  return { ok: true, tipo: "texto", texto };
}
