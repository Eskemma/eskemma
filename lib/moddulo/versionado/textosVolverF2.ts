// lib/moddulo/versionado/textosVolverF2.ts
// C4c-2a — texts of «volver a una versión anterior del análisis de la Fase 2» that the SCREEN also needs. Client-safe
// (no imports): `restaurarF2.ts` is server-only (node:crypto) and re-exports these two so the server keeps one source.
// The server sends the copy date as ISO; the client formats it (`formatearFechaFila`) and replaces `{fechaCopia}`.

export const TEXTO_EXITO_COPIA_CON_FECHA =
  "Se guardó una copia de los motores. Para recuperarla, abre «Historial», elige la versión del análisis del {fechaCopia} y marca «Recuperar también los motores».";
export const TEXTO_EXITO_COPIA_SIN_FECHA =
  "Se guardó una copia de los motores. Para recuperarla, abre «Historial», elige la versión del análisis con la que se generaron y marca «Recuperar también los motores».";
