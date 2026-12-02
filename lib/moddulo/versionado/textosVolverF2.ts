// lib/moddulo/versionado/textosVolverF2.ts
// C4c-2a — texts of «volver a una versión anterior del análisis de la Fase 2» that the SCREEN also needs. Client-safe
// (no imports): `restaurarF2.ts` is server-only (node:crypto) and re-exports these two so the server keeps one source.
// The server sends the copy date as ISO; the client formats it (`formatearFechaFila`) and replaces `{fechaCopia}`.

export const TEXTO_EXITO_COPIA_CON_FECHA =
  "Se guardó una copia de los motores. Para recuperarla, abre «Historial», elige la versión del análisis del {fechaCopia} y marca «Recuperar también los motores».";
export const TEXTO_EXITO_COPIA_SIN_FECHA =
  "Se guardó una copia de los motores. Para recuperarla, abre «Historial», elige la versión del análisis con la que se generaron y marca «Recuperar también los motores».";

/**
 * 2c-1 — número de versión de un `versionId` de `f2M1` (`f2M1__000003` → 3). Cualquier otra cosa (otro artefacto, sin
 * dígitos, 0, ausente) → null: quien lo use OMITE el número; nunca se muestra «Versión null» ni «Versión NaN».
 */
export function versionDeIdF2(versionId: unknown): number | null {
  const m = typeof versionId === "string" ? /^f2M1__(\d{1,9})$/.exec(versionId) : null;
  const n = m ? Number(m[1]) : 0;
  return n >= 1 ? n : null;
}
