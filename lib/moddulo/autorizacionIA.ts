// lib/moddulo/autorizacionIA.ts
// C4c-0b-3 — PURE (client and server). Product rule: EVERY call to the model is authorized explicitly by the person.
// «Nuevo análisis» (generate-m1-express) asks for it in its modal, also on a clean project; the server refuses a
// generation without it (409, before reading sources or calling the model: it costs nothing).
//
// One authorization covers ONE generation: the two halves and, at most, the automatic retry of one half (at most 3
// calls of the generation). Outside México the route also asks the web context (Brave + up to 2 short extraction
// calls) when it is not cached: covered by the same authorization (see CLAUDE.md, C4c-0b-3).

// Variants of the same pattern (the 409 body may carry a `motivo`; the request field is always `autorizarIA: true`):
//   · «Nuevo análisis» (no motivo) — one generation.
//   · `motivo: "adjuntos"` (chat de Moddulo, corte de adjuntos) — ONE message with attached files: the files are read with the
//     model (vision for images and scanned PDFs) and their text goes into the answer. The server answers 409 BEFORE downloading,
//     reading or calling the model, and deletes the files the client had already uploaded.
//   · web context of F2 (`ContextoWebElectoral`) and the territory helpers use the same code and field (see textosAutorizacionIA).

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

/** Body of the 409 for a request that needed authorization and did not carry it. `motivo` tells which variant (optional). */
export function cuerpoRequiereAutorizacionIA(mensaje: string, motivo?: string) {
  return { error: CODIGO_REQUIERE_AUTORIZACION_IA, ...(motivo ? { motivo } : {}), mensaje };
}
