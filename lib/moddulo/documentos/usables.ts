// lib/moddulo/documentos/usables.ts
// LA función única que decide qué documentos de un proyecto puede LEER un proceso (chat, análisis…) (1a-2a). Puro y sin E/S. Quien lea documentos DEBE pasar por aquí:
// solo la versión vigente, con «usar» encendido (ausente = encendido), con texto leído (un escaneo pendiente no se puede leer todavía). Un documento anterior, quitado o
// «no usar» nunca entra.
export interface DocumentoParaUsar {
  estado: string;
  usar?: boolean;
  tieneTexto?: boolean;
}
export const esUsable = (d: DocumentoParaUsar): boolean => d.estado === "vigente" && d.usar !== false && d.tieneTexto === true;
export const documentosUsables = <T extends DocumentoParaUsar>(docs: ReadonlyArray<T>): T[] => docs.filter(esUsable);
