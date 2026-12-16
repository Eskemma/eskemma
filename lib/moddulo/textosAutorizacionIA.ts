// lib/moddulo/textosAutorizacionIA.ts
// H-V112 — PURE (client and server). Texts of the generic authorization modal (`ModalAutorizacionIA`), one entry per
// paid action. The first one is the web electoral context of F2 (outside México). «Nuevo análisis» keeps its own
// texts (`textosModalM1.ts`, verified in 0b-3); they move here when ModalM1 migrates to the common modal.
// The texts are PROVISIONAL until Raúl sees them in a capture.

export type AccionAutorizacionIA = "contexto_electoral_web" | "verificar_territorio_libre" | "sugerir_territorio";

export interface TextosModalAutorizacionIA {
  titulo: string;
  parrafos: string[];
  confirmar: string;
  cancelar: string;
}

/** `territorio` is the label of the territory (web actions); `avisos` are extra paragraphs the caller must say (for
 *  example that the input will be cut to the limit: never in silence). */
export interface ContextoTextosModal {
  territorio?: string;
  avisos?: string[];
}

export function textosModalAutorizacionIA(accion: AccionAutorizacionIA, ctx: ContextoTextosModal = {}): TextosModalAutorizacionIA {
  const avisos = ctx.avisos ?? [];
  switch (accion) {
    case "verificar_territorio_libre":
      // What is saved (checked in TerritorySelector): NOTHING. The result is only shown under the button as a
      // reference; it does not change what the person typed, is not written to the project and is not reused.
      // Camino A (26-12-15): the text says what the check is FOR and does not promise a result that does not
      // always happen («no se pudo verificar con fuentes confiables»). While «C» (save the check with its source)
      // does not exist, it must not promise that it is saved or reused. 26-12-15 (0b-4b): the last paragraph also says what the
      // person GAINS (confirm the name and correct it before continuing).
      return {
        titulo: "Verificar el territorio con fuentes de la web",
        parrafos: [
          `Se buscará en la web información sobre ${ctx.territorio ?? "este territorio"} y un modelo de inteligencia artificial extraerá los datos.`,
          "Esto sirve para comprobar si el territorio que escribiste existe y cómo se llama oficialmente. Si lo encuentra, te muestra el nombre con un enlace a la fuente y tú decides si corriges lo que escribiste.",
          "Cada verificación tiene un costo. A cambio, si encuentra una fuente, confirmas que el nombre del territorio es correcto y puedes corregirlo antes de continuar, para que las búsquedas y el análisis de tu proyecto usen el nombre exacto. Por ahora el resultado solo se muestra aquí: no cambia lo que escribiste ni se guarda en tu proyecto.",
          ...avisos,
        ],
        confirmar: "Autorizar y verificar",
        cancelar: "Cancelar",
      };
    case "sugerir_territorio":
      return {
        titulo: "Sugerir el nivel territorial con IA",
        parrafos: [
          "Un modelo de inteligencia artificial leerá el nombre y la descripción de tu proyecto para sugerir su nivel territorial. No busca en la web y solo usa lo que ya escribiste.",
          "Cada sugerencia tiene un costo pequeño. Si la aplicas, puedes cambiar el nivel después; no se guarda hasta que continúes con el formulario.",
          ...avisos,
        ],
        confirmar: "Autorizar y sugerir",
        cancelar: "Cancelar",
      };
    case "contexto_electoral_web":
      return {
        titulo: "Buscar contexto electoral en la web",
        parrafos: [
          `Se buscará en la web información electoral de ${ctx.territorio ?? "este territorio"} y un modelo de inteligencia artificial extraerá los datos.`,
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
  verificar_territorio_libre:
    "La verificación del territorio necesita tu autorización. No se buscó nada; vuelve a pulsar «Verificar con asistente».",
  sugerir_territorio:
    "La sugerencia con IA necesita tu autorización. No se consultó nada; vuelve a pulsar «Sugerir con IA».",
};
