// lib/moddulo/autorizacionIA.ts
// C4c-0b-3 — PURE (client and server). Product rule: EVERY call to the model is authorized explicitly by the person.
// «Nuevo análisis» (generate-m1-express) asks for it in its modal, also on a clean project; the server refuses a
// generation without it (409, before reading sources or calling the model: it costs nothing).
//
// One authorization covers ONE generation: the two halves and, at most, the automatic retry of one half (at most 3
// calls of the generation). Outside México the route also asks the web context (Brave + up to 2 short extraction
// calls) when it is not cached: covered by the same authorization (see CLAUDE.md, C4c-0b-3).

/** `error` of the 409 when the request did not carry the authorization. */
export const CODIGO_REQUIERE_AUTORIZACION_IA = "requiere_autorizacion_ia";

export const MENSAJE_REQUIERE_AUTORIZACION_IA =
  "La generación con inteligencia artificial necesita tu autorización. No se generó nada; vuelve a pulsar «Nuevo análisis».";

/** Only the boolean `true` authorizes (never "true", 1 or a missing field). */
export function autorizaIA(valor: unknown): boolean {
  return valor === true;
}

/**
 * One-shot lock for the «Autorizar y generar» button: two clicks in the same frame (before React re-renders the
 * disabled button) would be two payments to the model. The first `intentar` runs the action; every later one is
 * ignored until `liberar`. Synchronous on purpose: it must not wait for a state update.
 */
export function crearConfirmacionUnica() {
  let tomada = false;
  return {
    intentar(accion: () => void): boolean {
      if (tomada) return false;
      tomada = true;
      accion();
      return true;
    },
    tomada: () => tomada,
    liberar() {
      tomada = false;
    },
  };
}
