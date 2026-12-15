// lib/moddulo/textosAutorizacionIA.ts
// H-V112 — PURE (client and server). Texts of the generic authorization modal (`ModalAutorizacionIA`), one entry per
// paid action. The first one is the web electoral context of F2 (outside México). «Nuevo análisis» keeps its own
// texts (`textosModalM1.ts`, verified in 0b-3); they move here when ModalM1 migrates to the common modal.
// The texts are PROVISIONAL until Raúl sees them in a capture.

export type AccionAutorizacionIA = "contexto_electoral_web";

export interface TextosModalAutorizacionIA {
  titulo: string;
  parrafos: string[];
  confirmar: string;
  cancelar: string;
}

export function textosModalAutorizacionIA(accion: AccionAutorizacionIA, ctx: { territorio: string }): TextosModalAutorizacionIA {
  switch (accion) {
    case "contexto_electoral_web":
      return {
        titulo: "Buscar contexto electoral en la web",
        parrafos: [
          `Se buscará en la web información electoral de ${ctx.territorio} y un modelo de inteligencia artificial extraerá los datos.`,
          "Cada búsqueda tiene un costo. Si hay una consulta reciente guardada, se usa esa y no se vuelve a buscar.",
        ],
        confirmar: "Autorizar y buscar",
        cancelar: "Cancelar",
      };
  }
}

/** `mensaje` of the 409 `requiere_autorizacion_ia` of each action (the server never searched). */
export const MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION: Record<AccionAutorizacionIA, string> = {
  contexto_electoral_web:
    "La búsqueda del contexto electoral en la web necesita tu autorización. No se buscó nada; vuelve a pulsar «Buscar contexto electoral».",
};
