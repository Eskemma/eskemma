import type { ConfigNucleoPdf } from "./protocoloPdf.mjs";
export interface PdfParseLike {
  getText(p?: { partial?: number[] }): Promise<{ total: number; pages: { text: string; num: number }[] }>;
  destroy(): Promise<void>;
}
export interface AvisoCrudo {
  codigo: "paginas_sin_texto";
  cantidad: number;
}
export type ResultadoNucleo =
  | { ok: true; estado: "listo"; texto: string; paginas: number; avisos: AvisoCrudo[] }
  | { ok: true; estado: "escaneo_pendiente"; texto: ""; paginas: number; avisos: AvisoCrudo[] }
  | { ok: false; motivo: string };
export declare const esFalloDeMemoria: (e: unknown) => boolean;
export declare const claseDe: (e: unknown) => string;
export declare const opcionesDeParser: (bytes: Uint8Array) => { data: Uint8Array; isEvalSupported: false; verbosity: 0 };
export declare function leerPdf(
  parser: PdfParseLike,
  cfg: ConfigNucleoPdf,
  ganchos?: { revisar?: () => void; conTiempo?: <T>(p: Promise<T>) => Promise<T> },
): Promise<ResultadoNucleo>;
export declare function motivoDeError(e: unknown): { tipo: "memoria" } | { tipo: "rechazo"; motivo: "protegido" | "pdf_danado"; clase?: string };
