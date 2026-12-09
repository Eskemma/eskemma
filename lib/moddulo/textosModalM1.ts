// lib/moddulo/textosModalM1.ts
// PURE. The wording of the M1 confirmation modals, built from the SAME state and the SAME lines the
// server uses (impactoM1.ts): a line appears only when it applies to the real state, and a clean
// project gets no loss lines at all. The screen renders what these return; it writes no text of
// its own. When the server answers a 409 with its own `lineas` (authoritative: they were computed
// from the state at that moment) pass them as `lineasServidor` and they replace the local ones.
// No internal words ("huella", "payload", "linkedSource") ever reach the user.

import {
  lineasImpactoM1,
  type AccionM1,
  type EstadoParaImpactoM1,
} from "./impactoM1";
import type { EstadoM1 } from "./m1Aprobacion";
import { MENSAJE_FASE_CERRADA_REEMPLAZO } from "./guardadoHonesto";
import { CONFIRMAR_ORIGEN, INTRO_CONFIRMAR_ORIGEN, TITULO_CONFIRMAR_ORIGEN, textosDeRazones } from "@/lib/centinela/pestel/textosOrigen";
import type { RazonImportabilidad } from "@/lib/centinela/pestel/importabilidad";

export interface TextoModalM1 {
  titulo: string;
  /** Opening paragraph(s). */
  intro: string[];
  /** What is lost / paused, only the lines that apply (may be empty). */
  lineas: string[];
  /** Closing sentence (what is kept if it fails); null when it does not apply. */
  cierre: string | null;
  confirmar: string;
  cancelar: string;
  /** T7 C2: lo que el gate de origen dice del análisis que se va a importar (ya redactado; puede faltar). */
  avisos?: { intro: string; items: string[] };
}

export interface OpcionesModalM1 {
  /** Name of the Centinela analysis being imported ("Vincular con análisis independiente"). */
  nombre?: string;
  /** Lines the server returned in its 409; they replace the locally computed ones. */
  lineasServidor?: string[];
  /** T4: el análisis que se importa es el MISMO que ya estaba, pero su contenido cambió en Centinela. */
  origenCambio?: boolean;
  /** T7 C2: las razones del gate de origen, ya redactadas y sin duplicar el aviso de origen (`avisosDeOrigenParaModal`). */
  avisosOrigen?: string[];
  /** C4c-0b — the server said there is no analysis in the PESTEL project being linked. */
  sinAnalisis?: boolean;
}

/** C4c-0b-3 — «Nuevo análisis»: the modal that authorizes the call to the model (PROVISIONAL texts). */
export const TITULO_NUEVO_ANALISIS_IA = {
  limpio: "Generar análisis con inteligencia artificial",
  reemplaza: "¿Generar un análisis nuevo con inteligencia artificial?",
} as const;
export const LINEA_USO_MODELO = "La generación usa un modelo de inteligencia artificial y puede tardar algunos minutos. Una vez autorizada, espera a que termine.";
export const CONFIRMAR_NUEVO_ANALISIS_IA = "Autorizar y generar";

export const MENSAJE_VINCULAR_CENTINELA_CON_EDICIONES =
  "Este proyecto tiene un análisis con ediciones o aprobación. Ábrelo en Moddulo y usa «Vincular con análisis independiente» para confirmar el reemplazo.";

/** Modal for "Nuevo análisis ↺", "Vincular con análisis independiente", "Editar narrativas" and "Desvincular". */
export function textoModalM1(accion: AccionM1, e: EstadoParaImpactoM1, o: OpcionesModalM1 = {}): TextoModalM1 {
  const texto = textoBaseModalM1(accion, e, o);
  const avisos = o.avisosOrigen ?? [];
  if (accion !== "vincular" || avisos.length === 0) return texto;
  const bloque = { intro: INTRO_CONFIRMAR_ORIGEN, items: avisos };
  // Solo el gate de origen (nada que perder por el reemplazo): el modal pregunta por el origen, no por un reemplazo.
  if (texto.lineas.length === 0 && !o.origenCambio) {
    return {
      ...texto,
      titulo: TITULO_CONFIRMAR_ORIGEN,
      intro: [o.nombre ? `Se importará «${o.nombre}» en este proyecto.` : "Se importará el análisis de Centinela en este proyecto."],
      cierre: null,
      confirmar: CONFIRMAR_ORIGEN,
      avisos: bloque,
    };
  }
  return { ...texto, confirmar: CONFIRMAR_ORIGEN, avisos: bloque };
}

function textoBaseModalM1(accion: AccionM1, e: EstadoParaImpactoM1, o: OpcionesModalM1): TextoModalM1 {
  const lineas = o.lineasServidor ?? lineasImpactoM1(e, accion);
  const hayAlgoQueConservar = e.hayPayload; // there is a current analysis that survives a failure
  const base = { lineas, cancelar: "Cancelar" };

  switch (accion) {
    case "nuevo_analisis":
      // C4c-0b-3: this modal IS the authorization to call the model (product rule), also on a clean project. Texts
      // PROVISIONAL (approved as such by Raúl; reviewed on screenshots during the verification).
      return {
        ...base,
        titulo: hayAlgoQueConservar || lineas.length > 0 ? TITULO_NUEVO_ANALISIS_IA.reemplaza : TITULO_NUEVO_ANALISIS_IA.limpio,
        intro: [
          hayAlgoQueConservar
            ? "Se generará un análisis PESTEL con inteligencia artificial a partir de las fuentes consultadas y de tu XPCTO, y reemplazará al actual."
            : "Se generará un análisis PESTEL con inteligencia artificial a partir de las fuentes consultadas y de tu XPCTO.",
          LINEA_USO_MODELO,
        ],
        cierre: hayAlgoQueConservar ? "Si la generación falla, tu análisis actual se conserva." : null,
        confirmar: CONFIRMAR_NUEVO_ANALISIS_IA,
      };
    case "vincular":
      if (o.sinAnalisis) {
        const base0 = "No se encontró un análisis en ese proyecto de PESTEL, la app del Hub Centinela.";
        return {
          ...base,
          titulo: "¿Vincular sin análisis?",
          intro: [e.hayPayload ? `${base0} Se vinculará y se quitará el análisis actual de este proyecto.` : `${base0} Se vinculará; no se importará nada.`],
          cierre: null,
          confirmar: "Vincular",
        };
      }
      if (o.origenCambio) {
        return {
          ...base,
          titulo: "¿Actualizar el análisis con los cambios de Centinela?",
          intro: ["El análisis de Centinela que importaste cambió después de importarlo (por ejemplo, por un ajuste del analista). Se importará de nuevo y reemplazará al actual."],
          cierre: "Si la importación falla, tu análisis actual se conserva.",
          confirmar: "Actualizar",
        };
      }
      return {
        ...base,
        titulo: "¿Reemplazar el análisis actual por el de Centinela?",
        intro: [o.nombre ? `Se importará «${o.nombre}» y reemplazará al actual.` : "Se importará el análisis de Centinela y reemplazará al actual."],
        cierre: "Si la importación falla, tu análisis actual se conserva.",
        confirmar: "Reemplazar",
      };
    case "reabrir":
      return {
        ...base,
        titulo: "¿Editar las narrativas del análisis?",
        // The "M2–M5 en pausa / si es idéntico se conservan" sentences are lines (impactoM1): they
        // appear only when motors exist, so a project without motors is not told about a pause.
        intro: ["M1 quedará abierto para edición."],
        cierre: null,
        confirmar: "Editar narrativas",
      };
    case "desvincular":
      return {
        ...base,
        titulo: "¿Desvincular del análisis de Centinela PESTEL?",
        intro: ["Se quitará el análisis PESTEL (M1) de este proyecto. El análisis de Centinela no cambia y podrás restaurar este vínculo después."],
        cierre: null,
        confirmar: "Desvincular",
      };
  }
}

/**
 * C4c-0b — first step of «Vincular con análisis independiente», built by the screen. The screen does not know whether the
 * chosen PESTEL project has an analysis, so it promises nothing (no import, no losses, no history copy): the true lines
 * come with the server's confirmation.
 */
export function textoPrimerPasoVincular(nombre?: string): TextoModalM1 {
  return {
    titulo: "¿Vincular este proyecto de PESTEL, la app del Hub Centinela?",
    intro: [
      `Vas a vincular ${nombre ? `«${nombre}»` : "ese proyecto"} con este proyecto, que ya tiene trabajo en la Fase 2.`,
      "Al continuar, si algo se fuera a reemplazar o quitar, te lo mostraremos antes de hacer cualquier cambio.",
    ],
    lineas: [],
    cierre: null,
    confirmar: "Continuar",
    cancelar: "Cancelar",
  };
}

/** H-V123 — the F2 picker cannot confirm the origin gate yet: at least it says why nothing was linked. */
export function mensajeOrigenSinConfirmacionEnSelector(razones: readonly RazonImportabilidad[]): string {
  return `No se vinculó nada: este análisis pide una confirmación que esta ventana todavía no ofrece. ${textosDeRazones(razones).join(" ")}`;
}

/** Facts the screen already has (project GET + its `m1` summary) to build the modal state. */
export interface DatosPantallaM1 {
  estado: EstadoM1;
  aprobacionValida: boolean;
  /** Codes of the dimensions with an edit in force (`m1.dimensionesEditadas` of the GET). */
  dimensionesEditadas: string[];
  totalDimensiones: number;
  /** Motors approved right now, e.g. ["M2", "M3"]. */
  motoresAprobados: string[];
  hayBorrador: boolean;
  hayDvs: boolean;
  /** C4c-2b: el borrador cabe en la copia del historial (solo se usa al desvincular). */
  copiaSeGuardara?: boolean;
}

/**
 * The state the modal functions need, from what the screen has. The fingerprints are not needed to
 * word a modal (only the server's confirmation check uses them), so they are left null here.
 */
export function estadoImpactoDesdePantalla(d: DatosPantallaM1): EstadoParaImpactoM1 {
  return {
    estado: d.estado,
    hayPayload: d.estado !== "sin_m1" && d.estado !== "sin_m1_con_restos",
    aprobada: d.aprobacionValida,
    huellaPayload: null,
    huellaAprobacion: null,
    huellaGeneracion: null,
    dimensionesEditadas: d.dimensionesEditadas,
    totalDimensiones: d.totalDimensiones,
    motoresAprobados: d.motoresAprobados,
    hayBorrador: d.hayBorrador,
    hayDvs: d.hayDvs,
    ...(d.copiaSeGuardara !== undefined ? { copiaSeGuardara: d.copiaSeGuardara } : {}),
  };
}

/**
 * The 409 that the Centinela-side link (ModduloButton → link-moddulo) returns when the Moddulo
 * project has edits or an approval: the screen shows THIS text (not the server's wording). The
 * server emits it from commit 4; until then the branch never fires.
 */
export function mensajeRechazoVincularCentinela(resp: { status: number; codigo?: string }): string | null {
  if (resp.status !== 409) return null;
  if (resp.codigo === "fase_cerrada") return MENSAJE_FASE_CERRADA_REEMPLAZO;
  return resp.codigo === "reemplazo_requiere_confirmacion" || resp.codigo === "reemplazo_huella_vencida"
    ? MENSAJE_VINCULAR_CENTINELA_CON_EDICIONES
    : null;
}

/** T5: confirmación corta de «Cancelar vínculo pendiente» (sin H15: no se pierde ningún análisis de F2). */
export function textoModalPendiente(o: { archivado?: boolean; huerfano?: boolean } = {}): TextoModalM1 {
  return {
    titulo: "¿Cancelar el vínculo pendiente con Centinela?",
    intro: [
      o.huerfano
        ? "El proyecto de Centinela vinculado ya no existe. Se quitará el vínculo de este proyecto."
        : "Se quitará el vínculo de este proyecto con su proyecto de Centinela PESTEL. El proyecto de Centinela y sus datos se conservan; ningún análisis de la Fase 2 se pierde.",
    ],
    lineas: [],
    cierre: null,
    cancelar: "No, mantenerlo",
    confirmar: "Cancelar vínculo",
  };
}
