// lib/moddulo/borradorCopia.ts
// C4c-2a — PURE and client-safe. The rule «does the motors copy fit in the history?» (a version whose content passes
// LIMITE_CONTENIDO_BYTES keeps only its fingerprint and cannot be restored), extracted from `copiaMotoresRestaurable`
// (artefactosF2.ts) so the screen (C4c-2b: the modal sentence «Se guardará una copia en el historial») and the server
// share ONE rule. It must not use `Buffer` (the browser has none): UTF-8 bytes come from `TextEncoder`, and a test
// proves it equals `estimarBytes` of the server (`lib/versionado/tamano.ts`) on multibyte text and at the boundary.

import { LIMITE_CONTENIDO_BYTES } from "@/lib/versionado/tipos";

/** UTF-8 bytes of the JSON of a value (same measure as `estimarBytes`, no Node globals). */
export function bytesJsonUtf8(valor: unknown): number {
  return new TextEncoder().encode(JSON.stringify(valor ?? null)).length;
}

/** Does a copy with this content fit (≤ LIMITE_CONTENIDO_BYTES) and so would be saved with its content? */
export function contenidoCabeEnCopia(contenido: unknown): boolean {
  return bytesJsonUtf8(contenido) <= LIMITE_CONTENIDO_BYTES;
}

/**
 * Would the copy of a motors draft be saved restorable? The copy content is `{draftDVS, motorAprobaciones, m1Huella}`;
 * pass exactly that object (the server's `estadoF2Motores(exp).contenido`). A draft that is not an object has no copy.
 */
export function borradorCabeEnCopia(contenidoCopia: { draftDVS: unknown } & Record<string, unknown>): boolean {
  if (contenidoCopia.draftDVS === null || typeof contenidoCopia.draftDVS !== "object" || Array.isArray(contenidoCopia.draftDVS)) {
    return false;
  }
  return contenidoCabeEnCopia(contenidoCopia);
}
