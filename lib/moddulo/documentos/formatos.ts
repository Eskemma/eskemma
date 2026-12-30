// lib/moddulo/documentos/formatos.ts
// docs-1b-B3b — ÚNICA fuente de la lista de formatos que admite la subida de documentos. Puro (sin Buffer ni Node): lo importan el cliente (selector `accept`, ayuda de la pantalla) y el servidor (texto del rechazo,
// reconocimiento de Markdown). Agregar un formato es agregar UNA fila aquí; todo lo demás se deriva. La extensión del selector es solo una AYUDA: el servidor decide por el CONTENIDO (`detectar`); la única excepción es
// Markdown, que por dentro es texto y solo se distingue por su extensión (`esNombreMarkdown`).
export interface FormatoDocumento {
  ext: string;
  /** Cómo se nombra en la ayuda corta de la pantalla («PDF, Word, Excel, texto, Markdown o CSV»). */
  corto: string;
  /** Cómo se nombra en el texto del rechazo («Word (.docx)»). */
  largo: string;
}

export const FORMATOS_DOCUMENTOS: readonly FormatoDocumento[] = [
  { ext: ".pdf", corto: "PDF", largo: "PDF" },
  { ext: ".docx", corto: "Word", largo: "Word (.docx)" },
  { ext: ".xlsx", corto: "Excel", largo: "Excel (.xlsx)" },
  { ext: ".txt", corto: "texto", largo: "texto (.txt)" },
  { ext: ".md", corto: "Markdown", largo: "Markdown (.md)" },
  { ext: ".csv", corto: "CSV", largo: "CSV" },
];

const unir = (xs: string[]): string => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} o ${xs[xs.length - 1]}`);

/** Extensiones que ofrece el selector de archivos. */
export const EXTENSIONES_ADMITIDAS: readonly string[] = FORMATOS_DOCUMENTOS.map((f) => f.ext);
/** Valor del atributo `accept` del selector. */
export const ACCEPT_DOCUMENTOS = EXTENSIONES_ADMITIDAS.join(",");
/** «PDF, Word, Excel, texto, Markdown o CSV» (ayuda corta de la pantalla). */
export const FORMATOS_CORTOS = unir(FORMATOS_DOCUMENTOS.map((f) => f.corto));
/** «PDF, Word (.docx), Excel (.xlsx), texto (.txt), Markdown (.md) o CSV» (texto del rechazo de tipo no admitido). */
export const FORMATOS_LARGOS = unir(FORMATOS_DOCUMENTOS.map((f) => f.largo));

/** ¿El nombre del archivo termina en «.md»? (mayúsculas o minúsculas). Solo se usa DESPUÉS de que el contenido resultó ser texto. */
export const esNombreMarkdown = (nombre: string): boolean => /\.md$/i.test(nombre.trim());
/** Tipo de contenido con el que se guarda el `original` en Storage. */
export const tipoContenidoOriginal = (nombre: string, tipoDetectado: string): string => (tipoDetectado === "texto" && esNombreMarkdown(nombre) ? "text/markdown" : "application/octet-stream");
