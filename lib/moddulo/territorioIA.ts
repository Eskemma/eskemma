// lib/moddulo/territorioIA.ts
// Ronda ABCD (26-12-15) — PURE (client and server). The two paid helpers of the territory form, now behind the
// authorization modal: «Verificar con asistente» (web + model, outside México) and «Sugerir con IA» (model only).
// Holds the input limits (cost guard), the explicit cut of an over-long text (never in silence) and what the screen
// shows after each answer. The texts of failures with a stage are PROVISIONAL (pending Raúl), like those of HV112.
import { decidirResultadoGuardado, type RespuestaGuardado } from "./guardadoHonesto";
import { TEXTO_FALLO_BUSQUEDA, TEXTO_FALLO_MODELO } from "./contextoWebElectoral";
import type { NivelTerritorial } from "@/types/pestel.types";
import type { WebContextResult } from "@/lib/search/SearchProvider";

/** Each text of the territory sent to the verification (country, state, municipality). Over it = the server answers 400. */
export const LIMITE_TEXTO_TERRITORIO = 200;
export const LIMITE_NOMBRE_SUGERENCIA = 200;
export const LIMITE_DESCRIPCION_SUGERENCIA = 1000;

export interface EntradaSugerencia {
  nombre: string;
  descripcion: string;
  /** What the modal must say BEFORE the person authorizes: the cut is explicit, never silent. Empty = nothing was cut. */
  avisos: string[];
}

/**
 * Prepares the text sent to the suggestion. The SERVER never cuts (it answers 400 over the limit); the cut happens
 * here, in front of the person: the first characters are kept (the territory is usually named early) and the modal says
 * how many were left out. Hiding the button was discarded: it would remove the only path for a long description.
 */
export function prepararEntradaSugerencia(nombre: string, descripcion: string): EntradaSugerencia {
  const n = nombre.trim();
  const d = descripcion.trim();
  const avisos: string[] = [];
  if (n.length > LIMITE_NOMBRE_SUGERENCIA) {
    avisos.push(`El nombre tiene ${n.length} caracteres: solo se usarán los primeros ${LIMITE_NOMBRE_SUGERENCIA}.`);
  }
  if (d.length > LIMITE_DESCRIPCION_SUGERENCIA) {
    avisos.push(`La descripción tiene ${d.length} caracteres: solo se usarán los primeros ${LIMITE_DESCRIPCION_SUGERENCIA}.`);
  }
  return { nombre: n.slice(0, LIMITE_NOMBRE_SUGERENCIA), descripcion: d.slice(0, LIMITE_DESCRIPCION_SUGERENCIA), avisos };
}

// ── Verification ────────────────────────────────────────────────────────────────────────────────────────────────
export const TEXTO_SIN_VERIFICACION = "No se pudo verificar con fuentes confiables — puedes continuar con el texto que ya escribiste.";

export type VistaVerificacion =
  | { fase: "datos"; resultado: WebContextResult }
  | { fase: "sin_resultados"; mensaje: string }
  | { fase: "error"; mensaje: string };

const esResultado = (r: unknown): r is WebContextResult =>
  !!r && typeof r === "object" && typeof (r as WebContextResult).disponible === "boolean" && Array.isArray((r as WebContextResult).indicadores);

/** After POST verificar-territorio-libre. A failure is never shown as «no data»: it says where it failed and whether it was paid. */
export function vistaTrasVerificacion(resp: RespuestaGuardado, datos: Record<string, unknown>): VistaVerificacion {
  if (resp.tipo === "respuesta" && resp.ok && esResultado(datos)) {
    return datos.disponible && datos.indicadores.length > 0
      ? { fase: "datos", resultado: datos }
      : { fase: "sin_resultados", mensaje: TEXTO_SIN_VERIFICACION };
  }
  if (resp.tipo === "respuesta" && !resp.ok && resp.codigo === "consulta_fallida") {
    if (datos.etapa === "busqueda") return { fase: "error", mensaje: TEXTO_FALLO_BUSQUEDA };
    if (datos.etapa === "modelo") return { fase: "error", mensaje: TEXTO_FALLO_MODELO };
  }
  const d = decidirResultadoGuardado("verificar_territorio_libre", resp.tipo === "respuesta" && resp.ok ? { ...resp, cuerpoValido: false } : resp);
  return { fase: "error", mensaje: d.mensajeError ?? "No se pudo verificar el territorio." };
}

// ── Suggestion ──────────────────────────────────────────────────────────────────────────────────────────────────
export const TEXTO_SIN_SENAL =
  "La IA no encontró una pista territorial suficiente en el nombre y la descripción. Elige el nivel tú.";

export type VistaSugerencia =
  | { fase: "aplicar"; nivel: NivelTerritorial; esPlural: boolean }
  | { fase: "sin_senal"; mensaje: string }
  /** The model suggested a level but the person chose one while waiting: nothing was applied. */
  | { fase: "sin_aplicar"; mensaje: string }
  | { fase: "error"; mensaje: string };

export const ETIQUETA_NIVEL: Record<string, string> = {
  nacional: "Nacional",
  estatal: "Estatal",
  municipal: "Municipal",
  distrito_federal: "Distrito electoral federal",
  distrito_local: "Distrito electoral local",
};

/**
 * The suggestion is applied only if the person did NOT touch the level while the model answered. `edicionesAlPedir` and
 * `edicionesAhora` are the value of a counter that grows on every manual change of the level (a counter, not a copy of
 * the level, so that choosing another level and going back also counts as «touched»). If touched, the answer (already
 * paid) is shown as information and never overwrites the choice.
 */
export function resolverAplicacionSugerencia(vista: VistaSugerencia, edicionesAlPedir: number, edicionesAhora: number): VistaSugerencia {
  if (vista.fase !== "aplicar" || edicionesAlPedir === edicionesAhora) return vista;
  return {
    fase: "sin_aplicar",
    mensaje: `La IA sugería el nivel «${ETIQUETA_NIVEL[vista.nivel] ?? vista.nivel}», pero ya habías elegido uno mientras esperabas: no se cambió nada.`,
  };
}

const NIVELES: readonly string[] = ["nacional", "estatal", "municipal", "distrito_federal", "distrito_local"];

/** After POST sugerir-territorio. Only a «alta» confidence with a valid level is applied (as before); the rest never changes the form. */
export function vistaTrasSugerencia(resp: RespuestaGuardado, datos: Record<string, unknown>): VistaSugerencia {
  if (resp.tipo === "respuesta" && resp.ok) {
    if (datos.confianza === "alta" && typeof datos.nivel === "string" && NIVELES.includes(datos.nivel)) {
      return { fase: "aplicar", nivel: datos.nivel as NivelTerritorial, esPlural: datos.esPlural === true };
    }
    if (datos.confianza === "alta" || datos.confianza === "baja" || datos.confianza === "ninguna") {
      return { fase: "sin_senal", mensaje: TEXTO_SIN_SENAL };
    }
  }
  const d = decidirResultadoGuardado("sugerir_territorio", resp.tipo === "respuesta" && resp.ok ? { ...resp, cuerpoValido: false } : resp);
  return { fase: "error", mensaje: d.mensajeError ?? "No se pudo obtener la sugerencia." };
}
