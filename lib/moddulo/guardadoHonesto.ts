// lib/moddulo/guardadoHonesto.ts
// Pure decision logic for "what should the screen say after a save-like request".
// Pages only perform effects (fetch, setState); every decision lives here so it
// can be tested without a DOM. Principle: the UI never claims a success the
// server did not confirm (bitácora H17).
//
// Extensible by design: add a new `AccionGuardado` and its label in ETIQUETAS.
// Out of scope on purpose: authorship, dates, roles (Grupo 2 / H03 / H-M7).

import { motivoBloqueoF3, type VerboF3 } from "./impactoReemplazoDVS";
import { MENSAJE_PENDIENTE_CAMBIO, MENSAJE_PENDIENTE_NO_ENCONTRADO } from "./textosVinculo";
/** F2 closed = read-only: generate-m1-express, import-pestel and link-moddulo answer 409 `fase_cerrada`. */
export const MENSAJE_FASE_CERRADA_REEMPLAZO = "La Fase 2 está cerrada: no se puede reemplazar el análisis. No se guardó nada.";

import { estadoHttpValido, TEXTO_SESION } from "./textosAcceso";
import { CODIGO_REQUIERE_AUTORIZACION_IA, MENSAJE_REQUIERE_AUTORIZACION_IA } from "./autorizacionIA";

import type { CausaFallo, OrigenAnalisis } from "./registroModelo";

export type AccionGuardado =
  | "aprobar_motor"
  | "guardar_borrador"
  | "finalizar_analisis"
  | "cerrar_fase"
  | "registrar_aprobacion"
  | "actualizar_proyecto"
  | "eliminar_proyecto"
  | "importar_adjuntos_moddulo"
  | "reemplazar_analisis"
  | "generar_analisis"
  | "guardar_analisis"
  | "generar_sintesis"
  | "generar_veredicto"
  | "generar_tablero"
  | "sincronizar_tablero"
  | "aprobar_veredicto"
  // Commit 5b (H25): single writes whose result the screen used to ignore.
  | "revisar_territorio_fuente"
  | "eliminar_sesion"
  | "eliminar_tarjeta_canvas"
  | "aceptar_condicion_rda"
  // Commit 6b (H25): the pending single writes of PESTEL, Fontana and Moddulo F2.
  | "eliminar_cadena_impacto"
  | "eliminar_reporte_sesion"
  | "desvincular_sesion"
  | "cambiar_monitoreo_automatico"
  | "desvincular_pestel"
  // Commit 6c (H25): the sibling writes found by the repo-wide audit.
  | "agregar_cadena_impacto"
  | "marcar_alerta_leida"
  | "aprobar_resultado"
  // C3b: la entrega de Fontana a F3 (canal1/entregar).
  | "entregar_canal1"
  // C4b-1b: «volver a una versión anterior» de un resultado de F3 (resultados/volver).
  | "volver_a_version"
  // C4c-2a: «volver a una versión anterior» del análisis de la Fase 2 (f2/m1/volver). Cableado PARALELO al de F3 (H-V100).
  | "volver_a_version_f2"
  // H-V112: la búsqueda autorizada del contexto electoral de la web en F2 (f2/web-context, modo «buscar»).
  | "buscar_contexto_web"
  // Ronda ABCD: la verificación del territorio libre con fuentes de la web y la sugerencia de nivel con IA, ambas
  // detrás de «Autorizar y …» (verificar-territorio-libre y sugerir-territorio).
  | "verificar_territorio_libre"
  | "sugerir_territorio"
  | "cambiar_asignacion"
  | "reconocer_sesgo"
  | "editar_exploracion"
  | "archivar_exploracion"
  // M1 de F2 (commit 3a): review and approval of the Análisis PESTEL.
  | "guardar_edicion_m1"
  | "aprobar_m1"
  | "generar_motores"
  | "reabrir_m1"
  | "generar_m1";

/**
 * Single catalog of every action and the group that decides how its failure is worded
 * (6a, H25). `satisfies Record<AccionGuardado, …>` makes a NEW action a compile error
 * until it is classified here; the group arrays below are derived from it, so they
 * cannot drift from the union. The compiler forces a classification, not the RIGHT one:
 * only the "simple" group is further guarded (its `TEXTOS_SIMPLES` must exist); one
 * wrongly tagged "clasica" would fall into the generic branch of `mensajeDeFallo`.
 *   - "clasica": the original actions, worded by the branches of `mensajeDeFallo`;
 *   - "f3": F3 writers (H-M3), written only when nothing was there, no confirmation;
 *   - "simple": single writes with their own table of texts (`TEXTOS_SIMPLES`, which is a
 *     `Record<AccionSimple, …>`, so a new "simple" action also fails to compile until it
 *     has its texts). `sujeto` and `consecuencia` are exhaustive switches as well.
 */
type GrupoAccion = "clasica" | "f3" | "simple";
export const GRUPO_ACCION = {
  aprobar_motor: "clasica",
  guardar_borrador: "clasica",
  finalizar_analisis: "clasica",
  cerrar_fase: "clasica",
  registrar_aprobacion: "clasica",
  actualizar_proyecto: "clasica",
  eliminar_proyecto: "clasica",
  importar_adjuntos_moddulo: "clasica",
  reemplazar_analisis: "clasica",
  generar_analisis: "clasica",
  guardar_analisis: "clasica",
  generar_sintesis: "f3",
  generar_veredicto: "f3",
  generar_tablero: "f3",
  sincronizar_tablero: "f3",
  aprobar_veredicto: "f3",
  revisar_territorio_fuente: "simple",
  eliminar_sesion: "simple",
  eliminar_tarjeta_canvas: "simple",
  aceptar_condicion_rda: "simple",
  eliminar_cadena_impacto: "simple",
  eliminar_reporte_sesion: "simple",
  desvincular_sesion: "simple",
  cambiar_monitoreo_automatico: "simple",
  desvincular_pestel: "simple",
  agregar_cadena_impacto: "simple",
  marcar_alerta_leida: "simple",
  aprobar_resultado: "simple",
  entregar_canal1: "simple",
  volver_a_version: "simple",
  volver_a_version_f2: "simple",
  buscar_contexto_web: "simple",
  verificar_territorio_libre: "simple",
  sugerir_territorio: "simple",
  cambiar_asignacion: "simple",
  reconocer_sesgo: "simple",
  editar_exploracion: "simple",
  archivar_exploracion: "simple",
  // M1 de F2 (3a). Simple: one write whose failure is worded from the table below (it has its own
  // 409s). Clásicas: reabrir_m1 and generar_m1 follow the reemplazar_analisis family — the server
  // answers the 3 H15 409s (requires confirmation / fingerprint expired / blocked) that open a
  // modal and retry with the fingerprint, and their failure wording depends on whether the
  // request carried the user's confirmation (a request without it never writes).
  guardar_edicion_m1: "simple",
  aprobar_m1: "simple",
  generar_motores: "simple",
  reabrir_m1: "clasica",
  generar_m1: "clasica",
} as const satisfies Record<AccionGuardado, GrupoAccion>;

const accionesDelGrupo = (g: GrupoAccion): readonly AccionGuardado[] =>
  (Object.keys(GRUPO_ACCION) as AccionGuardado[]).filter((a) => GRUPO_ACCION[a] === g);

/** F3 writers (H-M3): they write only when nothing was there; no confirmation exists. */
export const ACCIONES_F3: readonly AccionGuardado[] = accionesDelGrupo("f3");
const esAccionF3 = (a: AccionGuardado) => GRUPO_ACCION[a] === "f3";

/** Actions whose failure must NOT stop the flow: show a notice only. */
export const ACCIONES_NO_BLOQUEANTES = [
  "registrar_aprobacion",
  "importar_adjuntos_moddulo",
] as const satisfies readonly AccionGuardado[];
const esNoBloqueante = (a: AccionGuardado) => (ACCIONES_NO_BLOQUEANTES as readonly AccionGuardado[]).includes(a);

export type RespuestaGuardado =
  | {
      tipo: "respuesta";
      ok: boolean;
      status: number;
      /** Only for requests whose success body is read (finalizar_analisis). */
      cuerpoValido?: boolean;
      /** `error` field of the JSON body (e.g. "reemplazo_bloqueado"), when present. */
      codigo?: string;
      /** `motor` field of the JSON body (the Claude motor that failed), when present. */
      motor?: string;
      /** `origen` of the analysis (express | centinela | desconocido), sent with `mapa_demasiado_grande`. */
      origen?: OrigenAnalisis;
      /** `causa` of a model failure (saldo | limite | sobrecarga | otro); absent or unknown reads as «otro». */
      causa?: CausaFallo;
      /** `mensaje` field of the JSON body (e.g. the block reason), when present. */
      mensaje?: string;
      /** `dimensiones` of the JSON body (generate-m1-express: the dimensions of the half that failed). */
      dimensiones?: string;
    }
  | { tipo: "error_red" };

export interface ContextoGuardado {
  /** M2..M5 for motor actions. */
  motor?: string;
  /** "Fase 1" / "Fase 2" / "Fase 3" for cerrar_fase. */
  fase?: string;
  /** Approval value before the optimistic update (edit mode starts approved). */
  aprobadoPrevio?: boolean;
  /** For actualizar_proyecto: what changed ("el cambio de estado del proyecto"). */
  cambio?: string;
  /**
   * For the confirmation family (reemplazar_analisis, reabrir_m1, generar_m1): whether the request
   * carried the user's confirmation. Pass `false` ONLY when the project had something to replace
   * and the request carried no confirmation (the server then never writes); leave it undefined
   * when no confirmation is required (e.g. the very first analysis), where a lost response is
   * ambiguous.
   */
  confirmado?: boolean;
  /**
   * For generar_m1: there is an analysis (M1 or finalized report) that survives a failure. Only then
   * does the message say «Tu análisis actual se conserva»; with `false` it claims nothing is kept.
   * Undefined keeps the former wording.
   */
  hayAnalisisPrevio?: boolean;
  /** For cerrar_fase of F2: a finalized Reporte F2 is on screen (it decides which `m1_no_aprobado` text applies). */
  hayReporte?: boolean;
  /** For aceptar_condicion_rda: the name of the RDA item, shown in the message. */
  nombre?: string;
  /** For guardar_edicion_m1: label of the dimension being edited ("Político"). */
  dimension?: string;
}

export interface DecisionGuardado {
  exito: boolean;
  /** Message to show; null on success. */
  mensajeError: string | null;
  /** Undo the optimistic approval. */
  revertirAprobacion: boolean;
  /** Value to restore when `revertirAprobacion` (previous value, not blindly false). */
  valorRestaurado: boolean | undefined;
  /** Whether the UI may stamp "guardado ✓ hora". */
  marcarGuardado: boolean;
  /** Whether a page may continue (navigate / next step). Equals `exito`. */
  continuar: boolean;
  /**
   * false when the failure must NOT stop the flow (e.g. the second step of a
   * phase close, once the phase is already closed): show a notice only.
   */
  bloqueante: boolean;
}

function sujeto(accion: AccionGuardado, ctx: ContextoGuardado): string {
  switch (accion) {
    case "aprobar_motor":
      return `la aprobación de ${ctx.motor ?? "este motor"}`;
    case "guardar_borrador":
      return "tu edición del borrador";
    case "finalizar_analisis":
      return "la finalización del análisis";
    case "cerrar_fase":
      return `el cierre de ${ctx.fase ?? "la fase"}`;
    case "registrar_aprobacion":
      return "la fecha de aprobación";
    case "actualizar_proyecto":
      return ctx.cambio ?? "el cambio en el proyecto";
    case "importar_adjuntos_moddulo":
      return "la importación automática de los documentos de Moddulo F2";
    case "eliminar_proyecto":
      return "la eliminación del proyecto";
    case "reemplazar_analisis":
      return "el reemplazo del análisis finalizado";
    case "generar_analisis":
      return "la generación del análisis";
    case "guardar_analisis":
      return "el guardado de los cambios del análisis";
    case "generar_sintesis":
      return "la generación de la síntesis";
    case "generar_veredicto":
      return "la generación del veredicto";
    case "generar_tablero":
      return "la generación del tablero";
    case "sincronizar_tablero":
      return "la sincronización del tablero";
    case "aprobar_veredicto":
      return "la aprobación del veredicto";
    case "revisar_territorio_fuente":
      return "la revisión del territorio de la fuente";
    case "eliminar_sesion":
      return "la eliminación de la exploración";
    case "eliminar_tarjeta_canvas":
      return "la eliminación de la tarjeta";
    case "aceptar_condicion_rda":
      return `la aceptación de ${ctx.nombre ? `«${ctx.nombre}»` : "este ítem"} como condición`;
    case "eliminar_cadena_impacto":
      return "la eliminación de la cadena de impacto";
    case "eliminar_reporte_sesion":
      return "la eliminación del reporte";
    case "desvincular_sesion":
      return "la desvinculación de la exploración";
    case "cambiar_monitoreo_automatico":
      return ctx.cambio ?? "el cambio del monitoreo automático";
    case "desvincular_pestel":
      return "la desvinculación del análisis de Centinela PESTEL";
    case "agregar_cadena_impacto":
      return "la adición de la cadena de impacto";
    case "marcar_alerta_leida":
      return "el marcado de la alerta como leída";
    case "aprobar_resultado":
      return "la aprobación del resultado";
    case "entregar_canal1":
      return "la entrega a Moddulo F3";
    case "volver_a_version":
      return "la vuelta a la versión anterior";
    case "volver_a_version_f2":
      return "la vuelta a la versión anterior del análisis";
    case "buscar_contexto_web":
      return "la búsqueda del contexto electoral en la web";
    case "verificar_territorio_libre":
      return "la verificación del territorio con fuentes de la web";
    case "sugerir_territorio":
      return "la sugerencia del nivel territorial con IA";
    case "cambiar_asignacion":
      return ctx.cambio ?? "el cambio de la asignación";
    case "reconocer_sesgo":
      return "el reconocimiento del sesgo";
    case "editar_exploracion":
      return "el guardado de los cambios de la exploración";
    case "archivar_exploracion":
      return ctx.cambio ?? "el archivado de la exploración";
    case "guardar_edicion_m1":
      return ctx.dimension ? `tu edición de «${ctx.dimension}»` : "tu edición de la categoría";
    case "aprobar_m1":
      return "la aprobación del análisis";
    case "generar_motores":
      return "la generación de los motores M2–M5";
    case "reabrir_m1":
      return "la reapertura del análisis";
    case "generar_m1":
      return "la generación del análisis nuevo";
  }
}

function consecuencia(accion: AccionGuardado): string {
  switch (accion) {
    case "aprobar_motor":
      return "Se revirtió la aprobación; inténtalo de nuevo.";
    case "guardar_borrador":
      return "Tus cambios siguen en pantalla pero NO se guardaron; vuelve a guardar.";
    case "finalizar_analisis":
      return "El análisis no se finalizó; inténtalo de nuevo.";
    case "cerrar_fase":
      return "La fase sigue abierta; inténtalo de nuevo.";
    case "registrar_aprobacion":
    case "importar_adjuntos_moddulo":
      return "";
    case "actualizar_proyecto":
      return "Se conserva el valor anterior; inténtalo de nuevo.";
    case "eliminar_proyecto":
      return "El proyecto sigue en tu lista; inténtalo de nuevo.";
    case "reemplazar_analisis":
      return "El análisis anterior sigue vigente; inténtalo de nuevo.";
    case "generar_analisis":
      return "Los cambios del formulario sí se guardaron; vuelve a intentarlo.";
    case "guardar_analisis":
      return "Sigues en modo edición y tus cambios siguen en pantalla; el análisis anterior sigue vigente. Inténtalo de nuevo.";
    case "generar_sintesis":
    case "generar_veredicto":
    case "generar_tablero":
    case "sincronizar_tablero":
      return "No se guardó nada; la Fase 3 sigue como estaba. Inténtalo de nuevo.";
    case "aprobar_veredicto":
      return "No se aprobó nada; la Fase 3 sigue como estaba. Inténtalo de nuevo.";
    case "revisar_territorio_fuente":
      return "Tu veredicto de territorio anterior sigue como estaba; inténtalo de nuevo.";
    case "eliminar_sesion":
      return "La exploración sigue en tu lista; inténtalo de nuevo.";
    case "eliminar_tarjeta_canvas":
      return "La tarjeta sigue en tu Canvas; inténtalo de nuevo.";
    case "aceptar_condicion_rda":
      return "El ítem sigue activo; inténtalo de nuevo.";
    case "eliminar_cadena_impacto":
      return "La cadena sigue en la lista.";
    case "eliminar_reporte_sesion":
      return "El reporte sigue en tu exploración; inténtalo de nuevo.";
    case "desvincular_sesion":
      return "La exploración sigue vinculada; inténtalo de nuevo.";
    case "cambiar_monitoreo_automatico":
      return "El monitoreo automático queda como estaba; inténtalo de nuevo.";
    case "desvincular_pestel":
      return "El proyecto sigue vinculado; inténtalo de nuevo.";
    case "agregar_cadena_impacto":
      return "La cadena no se agregó; lo que escribiste sigue en el formulario.";
    case "marcar_alerta_leida":
      return "La alerta sigue sin leer; inténtalo de nuevo.";
    case "aprobar_resultado":
      return "El resultado sigue sin aprobar; inténtalo de nuevo.";
    case "entregar_canal1":
      return "La entrega anterior no cambió; inténtalo de nuevo.";
    case "volver_a_version":
      return "El resultado sigue como estaba.";
    case "volver_a_version_f2":
      return "El análisis sigue como estaba.";
    case "buscar_contexto_web":
      return "No se guardó ningún contexto nuevo.";
    case "verificar_territorio_libre":
      return "No se guardó nada; el territorio que escribiste sigue como estaba.";
    case "sugerir_territorio":
      return "No se cambió nada; tu territorio sigue como lo tenías.";
    case "cambiar_asignacion":
      return "La asignación queda como estaba; inténtalo de nuevo.";
    case "reconocer_sesgo":
      return "El sesgo sigue sin reconocer; inténtalo de nuevo.";
    case "editar_exploracion":
      return "Se conservan los datos anteriores; tus cambios siguen en el formulario. Inténtalo de nuevo.";
    case "archivar_exploracion":
      return "La exploración queda como estaba; inténtalo de nuevo.";
    case "guardar_edicion_m1":
      return "Tu texto sigue en pantalla, sin guardar; inténtalo de nuevo.";
    case "aprobar_m1":
      return "El análisis sigue sin aprobar; inténtalo de nuevo.";
    case "generar_motores":
      return "Tu análisis sigue aprobado; M2–M5 no se generaron. Reintentar generación.";
    case "reabrir_m1":
      return "El análisis sigue aprobado; inténtalo de nuevo.";
    case "generar_m1":
      return "Tu análisis actual se conserva; inténtalo de nuevo.";
  }
}

function motivo(resp: RespuestaGuardado): string {
  if (resp.tipo === "error_red") return "Sin conexión con el servidor.";
  if (resp.ok) return "El servidor respondió algo inesperado.";
  // 401 = the session is invalid/expired; 403 = permission (textosAcceso). Never the same message.
  if (resp.status === 401) return TEXTO_SESION;
  if (resp.status === 403) {
    return "No tienes permiso para guardar en este proyecto.";
  }
  if (resp.status === 404) return "El proyecto ya no existe o no tienes acceso.";
  if (resp.status === 400) return "El servidor no aceptó el cambio.";
  return "El servidor no pudo completar la operación.";
}


// ── "Simple" actions (commits 5b and 6b, H25) ────────────────────────────────
// Single writes (territory review, deleting a Fontana exploration, deleting a Canvas card,
// accepting an RDA item and, from 6b, chain/report deletion, unlinking, monitoring toggle). Same rule as the rest of the series:
//   - network error, any 5xx (a route that throws answers a bare 500) and a 200
//     whose body is not usable are ALWAYS ambiguous ("No se pudo CONFIRMAR…");
//   - only a 4xx may say "stays as it was" / "stays active" — and a 404 or a
//     "no longer active" 400 never does: after an ambiguous network failure it
//     usually means the FIRST request already did the work (H22).
type AccionSimple = {
  [K in AccionGuardado]: (typeof GRUPO_ACCION)[K] extends "simple" ? K : never;
}[AccionGuardado];

export const ACCIONES_SIMPLES: readonly AccionGuardado[] = accionesDelGrupo("simple");
const esAccionSimple = (a: AccionGuardado): a is AccionSimple => GRUPO_ACCION[a] === "simple";

/**
 * Text for «the analysis is too large for the motors». No figures. The action is the one that really exists for
 * the origin: Express can shorten narratives («Editar narrativas», only with the analysis approved) or generate a
 * new one («Nuevo análisis»); an analysis imported from Centinela cannot be edited here. Unknown origin: no action.
 */
export function textoMapaDemasiadoGrande(origen: unknown): string {
  const base = "El análisis es demasiado extenso para generar los motores. No se generó nada.";
  if (origen === "express") return `${base} Puedes acortar las narrativas con «Editar narrativas» o generar un análisis nuevo con «Nuevo análisis».`;
  if (origen === "centinela") return `${base} El análisis importado de Centinela no se puede editar aquí: genera un análisis nuevo en Centinela y vuelve a importarlo.`;
  return base;
}

/** Text for a model failure by cause; null for «otro», absent or unknown (the caller keeps its own text). */
export function textoPorCausa(causa: unknown): string | null {
  switch (causa) {
    case "saldo":
      return "El servicio de generación no está disponible por un problema con la cuenta del proveedor. Avisa al equipo de Eskemma y vuelve a intentarlo más tarde.";
    case "limite":
      return "El servicio está recibiendo demasiadas solicitudes. Espera unos minutos y reintenta.";
    case "sobrecarga":
      return "El servicio está saturado en este momento. Espera unos minutos y reintenta.";
    default:
      return null;
  }
}

const TEXTOS_SIMPLES: Record<
  AccionSimple,
  {
    /** Past participle used in "Puede que sí se haya …". */
    hecho: string;
    /** What to do to verify the real state. */
    verificar: string;
    noEncontrado: string;
    /** Wording for a 401/403 when "guardar en este proyecto" does not fit the action. */
    permiso?: string;
    /** Specific 4xx with their own text (checked before the generic one). */
    especifico: (resp: Extract<RespuestaGuardado, { tipo: "respuesta" }>) => string | null;
    /**
     * A failure the server CERTIFIES happened before any write (e.g. a 500 that names the Claude
     * motor that failed). Checked BEFORE the ambiguity rule for 5xx; null when it does not apply.
     */
    certero?: (resp: Extract<RespuestaGuardado, { tipo: "respuesta" }>) => string | null;
  }
> = {
  revisar_territorio_fuente: {
    hecho: "registrado",
    verificar: "vuelve a pulsar «Revisar» para repetirla.",
    noEncontrado: "No se encontró la fuente; puede que ya no esté vinculada. Recarga la página para verificar.",
    especifico: (r) =>
      r.status === 400 && (r.codigo ?? "").includes("Canal 3")
        ? "Esta fuente no es de Canal 3: no aplica la revisión de territorio."
        : null,
  },
  eliminar_sesion: {
    hecho: "eliminado",
    verificar: "recarga la lista para verificar.",
    noEncontrado: "No se encontró la exploración; puede que ya se haya eliminado. Recarga la lista para verificar.",
    especifico: (r) =>
      r.status === 409 && r.codigo === "sesion_vinculada"
        ? "Esta exploración ya está vinculada a un proyecto de Moddulo y no se puede eliminar desde aquí. Recarga la lista."
        : null,
  },
  eliminar_tarjeta_canvas: {
    hecho: "eliminado",
    verificar: "recarga el Canvas para verificar.",
    noEncontrado: "No se encontró la tarjeta; puede que ya se haya eliminado. Recarga el Canvas para verificar.",
    especifico: () => null,
  },
  aceptar_condicion_rda: {
    hecho: "aceptado",
    verificar: "recarga la página para verificar.",
    noEncontrado: "No se encontró el proyecto; puede que ya no exista o no tengas acceso. Recarga la página para verificar.",
    especifico: (r) =>
      r.status === 400 && r.codigo === "item_no_activo"
        ? "Este ítem ya no está activo; puede que ya se haya aceptado. Recarga la página para verificar."
        : null,
  },
  // 6b/7a. Since 7a an impact chain is deleted by its id (the position is only a fallback for
  // chains without one), so a retry can no longer delete a DIFFERENT chain; the text is kept
  // (no screen text changed): after an ambiguous failure it is still right to look at the
  // (refreshed) list to see whether the chain is gone.
  eliminar_cadena_impacto: {
    hecho: "eliminado",
    verificar: "revisa la lista antes de volver a intentarlo.",
    noEncontrado: "No se encontró la cadena; puede que ya se haya eliminado. La lista se actualizó.",
    permiso: "No tienes permiso para eliminarla.",
    especifico: () => null,
  },
  eliminar_reporte_sesion: {
    hecho: "eliminado",
    verificar: "recarga la página para verificar.",
    noEncontrado: "No se encontró la exploración; puede que ya se haya eliminado el reporte. Recarga la página para verificar.",
    permiso: "No tienes permiso para eliminar este reporte.",
    especifico: () => null,
  },
  desvincular_sesion: {
    hecho: "desvinculado",
    verificar: "recarga la lista para verificar.",
    noEncontrado: "No se encontró la exploración; puede que ya no exista. Recarga la lista para verificar.",
    permiso: "No tienes permiso para desvincular esta exploración.",
    especifico: (r) => {
      if (r.status === 400 && r.codigo === "sesion_no_vinculada") {
        return "Esta exploración ya no está vinculada a ningún proyecto; puede que ya se haya desvinculado. Recarga la lista para verificar.";
      }
      if (r.status === 409 && r.codigo === "escenario_a_no_desvinculable") {
        return "Esta exploración nace de una tarea del PIP de un proyecto y no se puede desvincular desde aquí. Recarga la lista.";
      }
      return null;
    },
  },
  cambiar_monitoreo_automatico: {
    hecho: "registrado",
    verificar: "recarga la página para verificar el estado.",
    noEncontrado: "No se encontró el proyecto; puede que ya no exista o no tengas acceso. Recarga la página para verificar.",
    permiso: "No tienes permiso para cambiar este ajuste.",
    especifico: () => null,
  },
  desvincular_pestel: {
    hecho: "desvinculado",
    verificar: "recarga la página para verificar.",
    noEncontrado: "No se encontró el proyecto; puede que ya no exista o no tengas acceso. Recarga la página para verificar.",
    permiso: "No tienes permiso para desvincular este proyecto.",
    especifico: (r) =>
      r.status === 400 && r.codigo === "not_linked"
        ? "Este proyecto ya no está vinculado a ningún análisis de Centinela PESTEL; puede que ya se haya desvinculado. Recarga la página para verificar."
        : // T5: cancelar un vínculo PENDIENTE (mismo texto que el servidor).
          r.status === 400 && r.codigo === "pendiente_no_encontrado"
          ? MENSAJE_PENDIENTE_NO_ENCONTRADO
          : r.status === 409 && r.codigo === "estado_cambio"
            ? MENSAJE_PENDIENTE_CAMBIO
            : null,
  },
  // 6c. POST of an analyst chain: the form keeps what the user typed on any failure.
  agregar_cadena_impacto: {
    hecho: "agregado",
    verificar: "revisa la lista de cadenas antes de volver a intentarlo; lo que escribiste sigue en el formulario.",
    noEncontrado: "No se encontró el análisis; puede que ya no exista. Recarga la página para verificar.",
    permiso: "No tienes permiso para agregar cadenas a este análisis.",
    especifico: () => null,
  },
  marcar_alerta_leida: {
    hecho: "marcado",
    verificar: "recarga la página para verificar.",
    noEncontrado: "No se encontró la alerta; puede que ya no exista. Recarga la página para verificar.",
    permiso: "No tienes permiso para marcar esta alerta.",
    especifico: () => null,
  },
  // 6c → 7b-4. `resultados/aprobar` used to WRITE `aprobado` before looking for the assignment in
  // the board (its "Asignación no encontrada" 404 was ambiguous). Since 7b-4 it validates first
  // inside one transaction, so that 404 means THIS request wrote nothing. The text claims only that
  // (never the state of the data): after an ambiguous network failure the first attempt may have
  // approved, which is why it says "recarga para ver el estado real".
  aprobar_resultado: {
    hecho: "aprobado",
    verificar: "recarga la página para verificar el estado.",
    noEncontrado: "No se encontró el resultado o el proyecto; puede que ya no exista. Recarga la página para verificar.",
    permiso: "No tienes permiso para aprobar este resultado.",
    especifico: (r) =>
      r.status === 404 && (r.codigo ?? "").startsWith("Asignación no encontrada")
        ? "No se encontró la asignación en el tablero; puede que el tablero haya cambiado. Esta solicitud no registró ningún cambio. Recarga la página para ver el estado real."
        : null,
  },
  // C3b. El archivo ya se subió a Storage cuando falla; un 4xx/404 del servidor conserva su motivo (antes el botón
  // mostraba `message ?? error`: p. ej. «Asignación de Canal 1 (T10) no encontrada en el tablero»). Los dos 409
  // especiales (`reemplazo_requiere_confirmacion`, `historial_no_confirmado`) NO llegan aquí: los decide
  // `decidirRespuestaEntregaCanal1` antes de pedir este texto.
  entregar_canal1: {
    hecho: "entregado",
    verificar: "recarga la página para verificar el estado.",
    noEncontrado: "El resultado se subió pero no se encontró la sesión o el proyecto; puede que ya no exista. Recarga la página para verificar.",
    permiso: "No tienes permiso para entregar a este proyecto.",
    especifico: (r) =>
      (r.status === 400 || r.status === 403 || r.status === 404) && r.codigo
        ? `El resultado se subió pero no se pudo registrar la entrega: ${r.codigo}.`
        : null,
  },
  // C4b-1b. Los textos de FALLO los arma `mensajeDeFalloVolver` (exactos, ver abajo); esta entrada solo completa
  // la tabla que exige el compilador.
  volver_a_version: {
    hecho: "hecho",
    verificar: "abre el historial y revisa antes de intentarlo de nuevo.",
    noEncontrado: "No se encontró el resultado o esa versión; puede que ya no se conserve. Recarga el historial.",
    permiso: "No tienes permiso para hacer este cambio.",
    especifico: () => null,
  },
  // C4c-2a. Los textos de FALLO los arma `mensajeDeFalloVolverF2`; esta entrada solo completa la tabla del compilador.
  volver_a_version_f2: {
    hecho: "hecho",
    verificar: "abre el historial y revisa antes de intentarlo de nuevo.",
    noEncontrado: "No se encontró el proyecto o esa versión; puede que ya no se conserve. Recarga el historial.",
    permiso: "No tienes permiso para hacer este cambio.",
    especifico: () => null,
  },
  // H-V112. Una búsqueda que se perdió en el camino PUDO hacerse y cobrarse: el texto lo dice y no ofrece reintentar a
  // ciegas. Lo que el servidor CERTIFICA (503 sin servicio, 502 consulta fallida) dice «no se pudo consultar».
  buscar_contexto_web: {
    hecho: "hecho (y cobrado)",
    verificar: "recarga la página: si encontró información, aparecerá guardada.",
    noEncontrado: "No se encontró el proyecto; puede que ya no exista o que no colabores en él. Recarga la página.",
    permiso: "No tienes permiso para consultar el contexto de este proyecto.",
    especifico: (r) =>
      r.status === 409 && r.codigo === "requiere_autorizacion_ia"
        ? "La búsqueda del contexto electoral en la web necesita tu autorización. No se buscó nada; vuelve a pulsar «Buscar contexto electoral»."
        : r.status === 409 && r.codigo === "no_aplica"
          ? "El contexto electoral de la web solo aplica a proyectos fuera de México de tipo electoral, gubernamental o legislativo. No se buscó nada."
          : null,
    certero: (r) =>
      r.codigo === "servicio_no_configurado"
        ? "No se pudo consultar el contexto electoral de la web: el servicio de búsqueda no está configurado. No se buscó nada; avisa al equipo de Eskemma."
        : r.codigo === "consulta_fallida"
          ? "No se pudo consultar el contexto electoral de la web. No se encontró ni se descartó información; puedes intentarlo de nuevo."
          : null,
  },
  // Ronda ABCD. Nada se guarda en ninguna de las dos (el resultado solo se muestra); una consulta que se perdió en el
  // camino PUDO hacerse y cobrarse, así que el texto no ofrece reintentar a ciegas. Lo que el servidor CERTIFICA
  // (503 sin servicio) dice «no se buscó nada».
  verificar_territorio_libre: {
    hecho: "hecho (y cobrado)",
    verificar: "si lo intentas de nuevo se hará una búsqueda nueva y se cobrará otra vez.",
    noEncontrado: "No se pudo verificar: el servicio no está disponible. No se verificó nada.",
    permiso: "No tienes permiso para verificar territorios.",
    especifico: (r) =>
      r.status === 409 && r.codigo === "requiere_autorizacion_ia"
        ? "La verificación del territorio necesita tu autorización. No se buscó nada; vuelve a pulsar «Verificar con asistente»."
        : r.status === 409 && r.codigo === "no_aplica"
          ? "La verificación con fuentes de la web solo aplica a territorios fuera de México. No se buscó nada."
          : r.status === 400 && r.codigo === "entrada_demasiado_larga"
            ? "Uno de los datos del territorio es demasiado largo para verificarlo. No se buscó nada."
            : null,
    certero: (r) =>
      r.codigo === "servicio_no_configurado"
        ? "No se pudo verificar el territorio: el servicio de búsqueda no está configurado. No se buscó nada; avisa al equipo de Eskemma."
        : r.codigo === "consulta_fallida"
          ? "No se pudo verificar el territorio. No se confirmó ni se descartó nada; puedes intentarlo de nuevo."
          : null,
  },
  sugerir_territorio: {
    hecho: "hecho (y cobrado)",
    verificar: "si lo intentas de nuevo se hará otra consulta y se cobrará otra vez.",
    noEncontrado: "No se pudo obtener la sugerencia: el servicio no está disponible. No se consultó nada.",
    permiso: "No tienes permiso para pedir una sugerencia.",
    especifico: (r) =>
      r.status === 409 && r.codigo === "requiere_autorizacion_ia"
        ? "La sugerencia con IA necesita tu autorización. No se consultó nada; vuelve a pulsar «Sugerir con IA»."
        : r.status === 400 && r.codigo === "entrada_demasiado_larga"
          ? "El nombre o la descripción son demasiado largos para sugerir con IA. No se consultó nada."
          : null,
    certero: (r) =>
      r.codigo === "consulta_fallida"
        ? "No se pudo obtener la sugerencia: el modelo de inteligencia artificial no respondió como se esperaba. La consulta pudo tener costo; elige el nivel tú o vuelve a intentarlo."
        : null,
  },
  cambiar_asignacion: {
    hecho: "registrado",
    verificar: "recarga la página para verificar el estado.",
    noEncontrado: "No se encontró la asignación; puede que el tablero haya cambiado. Recarga la página para verificar.",
    permiso: "No tienes permiso para cambiar esta asignación.",
    especifico: () => null,
  },
  // 6c. `acknowledge-bias` does two updates in a row (the alerts, then `status`).
  reconocer_sesgo: {
    hecho: "registrado",
    verificar: "recarga la página para verificar el estado.",
    noEncontrado: "No se encontró el análisis o la alerta de sesgo; puede que ya no exista. Recarga la página para verificar.",
    permiso: "No tienes permiso para reconocer este sesgo.",
    especifico: () => null,
  },
  editar_exploracion: {
    hecho: "guardado",
    verificar: "recarga la lista para verificar.",
    noEncontrado: "No se encontró la exploración; puede que ya no exista. Recarga la lista para verificar.",
    permiso: "No tienes permiso para editar esta exploración.",
    especifico: () => null,
  },
  archivar_exploracion: {
    hecho: "registrado",
    verificar: "recarga la lista para verificar.",
    noEncontrado: "No se encontró la exploración; puede que ya no exista. Recarga la lista para verificar.",
    permiso: "No tienes permiso para cambiar esta exploración.",
    especifico: () => null,
  },
  // M1 de F2 (3a). The screen says "Guardado" only for a 200 with a usable body (the caller reads
  // `ok` and the new fingerprint). Codes are the real ones of m1-edit / m1-approve / generate-dvs.
  guardar_edicion_m1: {
    hecho: "guardado",
    verificar: "tu texto sigue en pantalla, pero recarga la página para verificar el estado antes de volver a editar.",
    noEncontrado: "No se encontró el análisis o la categoría; puede que haya cambiado. Recarga la página; tu texto sigue en pantalla, sin guardar.",
    permiso: "No tienes permiso para editar este análisis.",
    especifico: (r) => {
      if (r.status === 409) {
        if (r.codigo === "m1_aprobado") return "El análisis ya está aprobado y bloqueado; no se guardó tu edición. Para modificarlo usa «Editar narrativas». Tu texto sigue en pantalla.";
        if (r.codigo === "m1_cambio") return TEXTO_M1_CAMBIO.guardar_edicion_m1.sinRefresco;
        if (r.codigo === "m1_no_editable_centinela") return "Este análisis viene de Centinela y no se edita desde aquí; no se guardó nada.";
        if (r.codigo === "fase_cerrada") return "La Fase 2 ya está cerrada y el análisis es de solo lectura; no se guardó nada.";
      }
      if (r.status === 400) {
        if (r.codigo === "texto_invalido") return "El texto no es válido: no puede estar vacío ni pasar de 10 000 caracteres. No se guardó nada.";
        if (r.codigo === "clasificacion_invalida") return "La clasificación elegida no es válida; no se guardó nada.";
      }
      return null;
    },
  },
  aprobar_m1: {
    hecho: "aprobado",
    verificar: "recarga la página para verificar el estado.",
    noEncontrado: "No se encontró el análisis; puede que ya no exista o no tengas acceso. Recarga la página para verificar.",
    permiso: "No tienes permiso para aprobar este análisis.",
    especifico: (r) => {
      if (r.status !== 409) return null;
      if (r.codigo === "m1_cambio") return TEXTO_M1_CAMBIO.aprobar_m1.sinRefresco;
      if (r.codigo === "fase_cerrada") return "La Fase 2 ya está cerrada; no se aprobó nada.";
      return null;
    },
  },
  // Generating M2–M5 is a step of its own after approving. It NEVER claims they were generated
  // unless the body carried the analysis. A 500 that names a motor failed before the write.
  generar_motores: {
    hecho: "generado",
    verificar: "recarga la página para verificar el estado; tu análisis sigue aprobado.",
    noEncontrado: "No se encontró el análisis; puede que ya no exista o no tengas acceso. Recarga la página para verificar.",
    permiso: "No tienes permiso para generar los motores de este proyecto.",
    especifico: (r) => {
      if (r.status === 422 && r.codigo === "mapa_demasiado_grande") return textoMapaDemasiadoGrande(r.origen);
      if (r.status !== 409) return null;
      if (r.codigo === "m1_no_aprobado") return "El análisis ya no está aprobado; no se generaron los motores. Apruébalo de nuevo para generar M2–M5.";
      if (r.codigo === "fase_cerrada") return "La Fase 2 ya está cerrada; no se generaron los motores.";
      return null;
    },
    certero: (r) => {
      if (r.status < 500 || !r.motor) return null;
      const nombre = r.motor === "M2/M3" ? "M2 o M3" : /^M[2-5]$/.test(r.motor) ? r.motor : "los motores";
      const porCausa = textoPorCausa(r.causa);
      if (porCausa) return `${porCausa} Tu análisis sigue aprobado; M2–M5 no se generaron. Reintentar generación.`;
      return `No se pudo generar ${nombre}. Tu análisis sigue aprobado; M2–M5 no se generaron. Reintentar generación.`;
    },
  },
};

/**
 * C4b-1b — textos EXACTOS de «volver a una versión anterior». El servidor NO formatea fechas: la frase de apertura
 * («Vas a volver a la versión del {fecha} de «{pregunta}»…», «Listo: volviste a la versión del {fecha}…») la compone la
 * interfaz con la fecha de la FILA del panel y el mismo formateador del panel, para que coincida con lo que la persona vio.
 * Se decide por el CÓDIGO `error` del cuerpo, nunca por el status.
 */
export const TEXTOS_VOLVER = {
  ambiguo:
    "No se pudo CONFIRMAR que se haya vuelto a la versión anterior. Puede que sí; abre el historial y revisa antes de intentarlo de nuevo.",
  sesion: "No se volvió a la versión anterior: tu sesión terminó. El resultado sigue como estaba.",
  permiso: "No se volvió a la versión anterior: no tienes permiso para hacer este cambio. El resultado sigue como estaba.",
  noEncontrado: "No se encontró el resultado o esa versión; puede que ya no se conserve. Recarga el historial.",
  huellaVencida: "Algo cambió mientras decidías. No se hizo nada: revisa el aviso actualizado y confirma de nuevo.",
  versionNoRestaurable: "Esa versión es demasiado grande para guardarse completa; no se puede restaurar.",
  sinCambios: "Esa ya es la versión actual del resultado y no tiene nada que deshacer. No se hizo ningún cambio.",
  bloqueado: "Ya se emitió el «Reporte F3». Mientras exista no se puede volver a una versión anterior de un resultado.",
} as const;

function mensajeDeFalloVolver(resp: RespuestaGuardado): string {
  if (resp.tipo === "error_red") return TEXTOS_VOLVER.ambiguo;
  if (resp.ok || resp.status >= 500 || resp.codigo === "reemplazo_escritura_incierta") return TEXTOS_VOLVER.ambiguo;
  if (resp.status === 401) return TEXTOS_VOLVER.sesion;
  if (resp.status === 403) return TEXTOS_VOLVER.permiso;
  // Un 404 NUNCA afirma que el resultado o la versión siguen ahí (tras una red ambigua el primer intento pudo haber vuelto).
  if (resp.status === 404) return TEXTOS_VOLVER.noEncontrado;
  if (resp.status === 409) {
    if (resp.codigo === "reemplazo_huella_vencida") return TEXTOS_VOLVER.huellaVencida;
    if (resp.codigo === "reemplazo_bloqueado") return resp.mensaje ?? TEXTOS_VOLVER.bloqueado;
    if (resp.codigo === "version_no_restaurable") return TEXTOS_VOLVER.versionNoRestaurable;
    if (resp.codigo === "sin_cambios") return TEXTOS_VOLVER.sinCambios;
  }
  return `No se pudo registrar la vuelta a la versión anterior. ${motivo(resp)} ${consecuencia("volver_a_version")}`;
}

/**
 * C4c-2a — textos EXACTOS de «volver a una versión anterior del análisis de la Fase 2» (la ruta `f2/m1/volver`). Mismo tono
 * que `TEXTOS_VOLVER` de F3 y los mismos nombres del producto que el panel: «PESTEL, la app del Hub Centinela» y «flujo
 * express de Moddulo». Solo se afirma «No se hizo ningún cambio» donde el servidor garantiza que no escribió (los 409 de
 * decisión); un 404 nunca afirma que el proyecto o la versión siguen ahí (tras una red ambigua el primer intento pudo
 * haber vuelto).
 */
export const TEXTOS_VOLVER_F2 = {
  ambiguo:
    "No se pudo CONFIRMAR que se haya vuelto a la versión anterior del análisis. Puede que sí; abre el historial y revisa antes de intentarlo de nuevo.",
  sesion: "No se volvió a la versión anterior: tu sesión terminó. El análisis sigue como estaba.",
  permiso: "No se volvió a la versión anterior: no tienes permiso para hacer este cambio. El análisis sigue como estaba.",
  noEncontrado: "No se encontró el proyecto o esa versión; puede que ya no se conserve. Recarga el historial.",
  huellaVencida: "Algo cambió mientras decidías. No se hizo nada: revisa el aviso actualizado y confirma de nuevo.",
  versionNoRestaurable:
    "Esa versión no se puede recuperar: corresponde a un momento en que el proyecto no tenía análisis, o se guardó incompleta. No se hizo ningún cambio.",
  faseCerrada:
    "La Fase 2 ya está cerrada y por ahora no se puede reabrir desde la pantalla, así que no se puede volver a una versión anterior del análisis. No se hizo ningún cambio.",
  origenDistinto:
    "Esa versión viene de otro análisis de PESTEL (la app del Hub Centinela) distinto al que tiene el proyecto ahora. Para volver a ella, vincula primero ese mismo análisis. No se hizo ningún cambio.",
  sinOrigen:
    "Esa versión viene de un análisis de PESTEL guardado antes de que el sistema registrara de dónde provenía, así que no se puede volver a ella con seguridad. Elige otra versión. No se hizo ningún cambio.",
  pestelVsExpress:
    "Esa versión viene de un análisis de PESTEL (la app del Hub Centinela) y el proyecto ahora tiene un análisis hecho con el flujo express de Moddulo. No se pueden mezclar. Para volver a ella, vincula de nuevo ese mismo análisis de PESTEL. No se hizo ningún cambio.",
  expressVsPestel:
    "Esa versión viene del flujo express de Moddulo y el proyecto ahora está vinculado a un análisis de PESTEL (la app del Hub Centinela). Para volver a ella, desvincula primero ese análisis: al desvincular se descarta el borrador de motores (se guarda una copia en el historial, solo si el borrador cabe). No se hizo ningún cambio.",
  sinVinculo:
    "Esa versión viene de un análisis de PESTEL y el proyecto ya no está vinculado. Para volver a ella, vincula de nuevo ese mismo análisis. No se hizo ningún cambio.",
  sinCambios: "Esa ya es la versión actual del análisis y no hay nada que deshacer. No se hizo ningún cambio.",
  /** Defensivo: esta ruta no emite `reemplazo_bloqueado`; si algún día lo hace, trae su propio mensaje. */
  bloqueado: "No se puede volver a esa versión ahora. No se hizo ningún cambio.",
  copiaNoDisponible:
    "La copia de los motores que ibas a recuperar ya no está disponible. No se hizo ningún cambio: vuelve a intentarlo y revisa el aviso.",
} as const;

/** Código del 409 de la ruta → texto. Un código desconocido NO está aquí: cae al genérico. */
const TEXTO_409_VOLVER_F2: Record<string, string> = {
  reemplazo_huella_vencida: TEXTOS_VOLVER_F2.huellaVencida,
  version_no_restaurable: TEXTOS_VOLVER_F2.versionNoRestaurable,
  fase_cerrada: TEXTOS_VOLVER_F2.faseCerrada,
  origen_distinto: TEXTOS_VOLVER_F2.origenDistinto,
  sin_origen: TEXTOS_VOLVER_F2.sinOrigen,
  pestel_vs_express: TEXTOS_VOLVER_F2.pestelVsExpress,
  express_vs_pestel: TEXTOS_VOLVER_F2.expressVsPestel,
  sin_vinculo: TEXTOS_VOLVER_F2.sinVinculo,
  sin_cambios: TEXTOS_VOLVER_F2.sinCambios,
  copia_no_disponible: TEXTOS_VOLVER_F2.copiaNoDisponible,
};

function mensajeDeFalloVolverF2(resp: RespuestaGuardado): string {
  if (resp.tipo === "error_red") return TEXTOS_VOLVER_F2.ambiguo;
  if (resp.ok || resp.status >= 500 || resp.codigo === "reemplazo_escritura_incierta") return TEXTOS_VOLVER_F2.ambiguo;
  if (resp.status === 401) return TEXTOS_VOLVER_F2.sesion;
  if (resp.status === 403) return TEXTOS_VOLVER_F2.permiso;
  if (resp.status === 404) return TEXTOS_VOLVER_F2.noEncontrado;
  if (resp.status === 409 && resp.codigo && Object.prototype.hasOwnProperty.call(TEXTO_409_VOLVER_F2, resp.codigo)) {
    return TEXTO_409_VOLVER_F2[resp.codigo];
  }
  return `No se pudo registrar la vuelta a la versión anterior del análisis. ${motivo(resp)} ${consecuencia("volver_a_version_f2")}`;
}

function mensajeDeFalloSimple(accion: AccionSimple, resp: RespuestaGuardado, ctx: ContextoGuardado): string {
  if (accion === "volver_a_version") return mensajeDeFalloVolver(resp);
  if (accion === "volver_a_version_f2") return mensajeDeFalloVolverF2(resp);
  const t = TEXTOS_SIMPLES[accion];
  const que = sujeto(accion, ctx);
  if (resp.tipo === "error_red") {
    return `No se pudo CONFIRMAR ${que}: sin conexión con el servidor. Puede que sí se haya ${t.hecho}; ${t.verificar}`;
  }
  const certero = !resp.ok ? t.certero?.(resp) : null;
  if (certero) return certero;
  if (resp.ok || resp.status >= 500 || resp.codigo === "reemplazo_escritura_incierta") {
    return `No se pudo CONFIRMAR ${que}: el servidor no respondió como se esperaba. Puede que sí se haya ${t.hecho}; ${t.verificar}`;
  }
  // `especifico` goes first: a 404 can have its own text (aprobar_resultado). For the 5b/6b
  // entries it only matches 400/409, so checking it before the 404 changes nothing for them.
  const propio = t.especifico(resp);
  if (propio) return propio;
  if (resp.status === 404) return t.noEncontrado;
  const porQue = t.permiso && resp.status === 403 ? t.permiso : motivo(resp);
  return `No se pudo registrar ${que}. ${porQue} ${consecuencia(accion)}`;
}

// ── m1_cambio (paso 4): the screen is stale ────────────────────────────────────
// The server refused because the content is no longer the one the user saw; it wrote nothing. The screen
// refetches by itself after any 409, so «Recarga la página» is only true when that refetch FAILED: when it
// worked the message says the screen is up to date; when it did not, it asks to reload.
export const TEXTO_M1_CAMBIO = {
  guardar_edicion_m1: {
    sinRefresco: "Esta categoría cambió en otra pestaña o sesión; no se guardó la edición. Recarga la página para ver la versión vigente (copia tu texto antes si quieres conservarlo).",
    conRefresco: "Esta categoría cambió en otra pestaña o sesión; no se guardó la edición. La pantalla se actualizó con la versión vigente; tu texto sigue en el editor para que lo compares (cópialo si quieres conservarlo).",
  },
  aprobar_m1: {
    sinRefresco: "El análisis cambió desde que lo revisaste (puede que se haya editado en otra pestaña); no se aprobó nada. Recarga la página, revísalo y apruébalo de nuevo.",
    conRefresco: "El análisis cambió desde que lo revisaste (puede que se haya editado en otra pestaña); no se aprobó nada. La pantalla se actualizó con la versión vigente: revísala y apruébala de nuevo.",
  },
} as const;

/**
 * The message to show after a refused save/approve, given whether the follow-up refetch worked. Only a
 * 409 `m1_cambio` changes; anything else keeps the base message untouched.
 */
export function mensajeTrasRefresco(
  accion: "guardar_edicion_m1" | "aprobar_m1",
  resp: RespuestaGuardado,
  mensajeBase: string | null,
  refrescado: boolean
): string | null {
  if (resp.tipo === "respuesta" && resp.status === 409 && resp.codigo === "m1_cambio" && refrescado) {
    return TEXTO_M1_CAMBIO[accion].conRefresco;
  }
  return mensajeBase;
}

// ── M1 de F2: the two actions of the confirmation family (3a) ─────────────────
// reabrir_m1 ("Editar narrativas") and generar_m1 ("Nuevo análisis"). Without the user's
// confirmation the server never writes (it answers one of the H15 409s), so for a request that
// carried none "nothing was changed" is true by construction; with it, a lost response is ambiguous.
function mensajeDeFalloM1(accion: "reabrir_m1" | "generar_m1", resp: RespuestaGuardado, ctx: ContextoGuardado): string {
  const que = sujeto(accion, ctx);
  const sinConfirmar = ctx.confirmado === false;
  const hecho = accion === "reabrir_m1" ? "reabierto" : "reemplazado";
  const ni = accion === "reabrir_m1" ? "No se reabrió nada" : "No se reemplazó nada";
  const impacto = accion === "reabrir_m1" ? "reabrir el análisis" : "generar un análisis nuevo";
  if (resp.tipo === "error_red") {
    if (sinConfirmar) return `No se pudo verificar el impacto de ${impacto}: sin conexión con el servidor. ${ni}, porque aún no habías confirmado.`;
    return `No se pudo CONFIRMAR ${que}: sin conexión con el servidor. Puede que sí se haya ${hecho}; recarga la página para verificar el estado.`;
  }
  const incierto = resp.ok || resp.status >= 500 || resp.codigo === "reemplazo_escritura_incierta";
  if (accion === "generar_m1" && resp.status >= 500) {
    // The route's own codes (generate-m1-express). The first three happen BEFORE it writes anything.
    // The cause is never deduced from the message text: only from the code.
    // When the server names the dimensions of the half that failed, so do we ("No se pudo generar T, Ec y L").
    const que = resp.dimensiones ? `No se pudo generar ${resp.dimensiones}` : "No se pudo generar el análisis nuevo";
    switch (resp.codigo) {
      case "respuesta_truncada":
        return `${que}: la respuesta del modelo se cortó por exceder su límite de longitud. No se guardó nada; inténtalo de nuevo.`;
      case "respuesta_invalida":
        return `${que}: la respuesta del análisis no fue válida. No se guardó nada; inténtalo de nuevo.`;
      case "fallo_modelo": {
        const porCausa = textoPorCausa(resp.causa);
        if (porCausa) return `${que}: ${porCausa.charAt(0).toLowerCase()}${porCausa.slice(1)} No se guardó nada.`;
        return `${que}: el servicio de análisis no respondió. No se guardó nada; inténtalo de nuevo.`;
      }
      case "fallo_guardado":
        return "El análisis se generó, pero no se pudo CONFIRMAR que se guardó. Recarga la página para verificar el estado antes de volver a generarlo.";
    }
    if (!sinConfirmar && resp.codigo !== "reemplazo_escritura_incierta" && resp.status === 500) {
      // A 500 with no known code: no cause is attributed.
      return "El servidor no pudo completar el análisis. Recarga la página para verificar el estado antes de volver a intentarlo.";
    }
  }
  if (incierto) {
    if (sinConfirmar) return `No se pudo verificar el impacto de ${impacto}: el servidor no pudo completar la operación. ${ni}, porque aún no habías confirmado.`;
    return `No se pudo CONFIRMAR ${que}: el servidor no respondió como se esperaba. Puede que sí se haya ${hecho}; recarga la página para verificar el estado.`;
  }
  if (resp.status === 409) {
    // A code of the server itself, so it does state what happened (it never fires for a 5xx without a code).
    if (resp.codigo === "fase_cerrada") return accion === "reabrir_m1" ? "La Fase 2 ya está cerrada; no se puede reabrir el análisis." : MENSAJE_FASE_CERRADA_REEMPLAZO;
    if (accion === "reabrir_m1" && resp.codigo === "m1_no_aprobado") {
      return "El análisis ya no está aprobado (puede que ya se haya reabierto); no se reabrió nada. Recarga la página para ver el estado.";
    }
    if (accion === "generar_m1" && resp.codigo === CODIGO_REQUIERE_AUTORIZACION_IA) return MENSAJE_REQUIERE_AUTORIZACION_IA;
    if (accion === "generar_m1" && resp.codigo === "pestel_linked") {
      return "Este proyecto tiene un análisis de Centinela vinculado; desvincúlalo antes de generar uno nuevo con Moddulo. No se generó nada.";
    }
  }
  if (resp.status === 404) return "No se encontró el análisis; puede que ya no exista o no tengas acceso. Recarga la página para verificar.";
  const cierre = accion === "generar_m1" && ctx.hayAnalisisPrevio === false ? "Inténtalo de nuevo." : consecuencia(accion);
  return `No se pudo registrar ${que}. ${motivo(resp)} ${cierre}`;
}

/** 409s of complete-phase when closing F2 (paso 4, H). */
export const TEXTO_CIERRE_F2 = {
  m1_no_aprobado:
    "No se pudo cerrar la Fase 2: el análisis (M1) aún no está aprobado. Apruébalo y finaliza el Reporte F2 con ese análisis. La fase sigue abierta.",
  // A finalized Reporte F2 exists but belongs to the PREVIOUS analysis (the former text, kept as it was).
  m1_no_aprobado_con_reporte:
    "No se pudo cerrar la Fase 2: el análisis nuevo (M1) aún no está aprobado y el Reporte F2 es el del análisis anterior. Apruébalo y vuelve a finalizar el Reporte F2. La fase sigue abierta.",
  reporte_f2_no_finalizado:
    "No se pudo cerrar la Fase 2: todavía no hay un Reporte F2 finalizado. Finaliza el análisis (M5) y revisa el reporte. La fase sigue abierta.",
  reporte_f2_de_otro_analisis:
    "No se pudo cerrar la Fase 2: el Reporte F2 es de un análisis anterior; genera y finaliza los motores del análisis actual para cerrar. La fase sigue abierta.",
} as const;

/** 409 `m1_no_aprobado` from the M1 gate (generate-dvs, approve-motor, save-draft, finalize-dvs). */
function textoM1NoAprobado(accion: AccionGuardado, ctx: ContextoGuardado): string | null {
  const base = "el análisis (M1) no está aprobado";
  switch (accion) {
    case "aprobar_motor":
      return `No se registró la aprobación de ${ctx.motor ?? "este motor"}: ${base}. Apruébalo y vuelve a intentarlo. No se guardó nada.`;
    case "guardar_borrador":
      return `No se guardó tu edición del borrador: ${base}. Tus cambios siguen en pantalla; apruébalo antes de volver a guardar.`;
    case "finalizar_analisis":
      return `No se finalizó el análisis: ${base}. Apruébalo para poder finalizar. No se guardó nada.`;
    case "guardar_analisis":
      return `No se guardaron los cambios del análisis: ${base}. Tus cambios siguen en pantalla; apruébalo antes de volver a guardar.`;
    case "reemplazar_analisis":
      return `No se generó el análisis nuevo: ${base}. Apruébalo para continuar. No se reemplazó nada.`;
    case "generar_analisis":
      return `No se generó el análisis: ${base}. Los cambios del formulario sí se guardaron. Apruébalo para continuar.`;
    default:
      return null;
  }
}

/**
 * A network failure does not prove the server never received the request, so
 * the message must not claim "it was not registered": it says it could not be
 * CONFIRMED. The exception is the draft, whose unsaved edits live only on
 * screen — reloading would lose them, so it says to save again first.
 */
function mensajeDeFallo(
  accion: AccionGuardado,
  resp: RespuestaGuardado,
  ctx: ContextoGuardado
): string {
  if (esAccionSimple(accion)) return mensajeDeFalloSimple(accion, resp, ctx);
  if (accion === "reabrir_m1" || accion === "generar_m1") return mensajeDeFalloM1(accion, resp, ctx);
  // complete-phase (paso 4, H): F2 closes only with a finalized Reporte F2 and, when the project has an M1 under
  // review, with that M1 approved. Both are codes of the server itself and it wrote nothing. The texts never tell
  // the user to press «Cerrar Fase 2»: that button is off in these situations; they say what to do first.
  if (accion === "cerrar_fase" && resp.tipo === "respuesta" && resp.status === 409) {
    if (resp.codigo === "m1_no_aprobado") return ctx.hayReporte ? TEXTO_CIERRE_F2.m1_no_aprobado_con_reporte : TEXTO_CIERRE_F2.m1_no_aprobado;
    if (resp.codigo === "reporte_f2_no_finalizado") return TEXTO_CIERRE_F2.reporte_f2_no_finalizado;
    if (resp.codigo === "reporte_f2_de_otro_analisis") return TEXTO_CIERRE_F2.reporte_f2_de_otro_analisis;
  }
  // Paso 4: the M1 gate. The routes answer this 409 BEFORE writing anything, so «no se guardó nada» is true
  // by construction (it is a code of the server itself, never deduced from a 5xx or a network failure).
  if (resp.tipo === "respuesta" && resp.status === 409 && resp.codigo === "m1_no_aprobado") {
    const textoGate = textoM1NoAprobado(accion, ctx);
    if (textoGate) return textoGate;
  }
  // The serialized PESTEL block is over the cap: the route answered BEFORE the model and wrote nothing, so this
  // is a code of the server itself. The action offered depends on the origin of the analysis.
  if (
    resp.tipo === "respuesta" && resp.status === 422 && resp.codigo === "mapa_demasiado_grande" &&
    (accion === "reemplazar_analisis" || accion === "generar_analisis")
  ) {
    return textoMapaDemasiadoGrande(resp.origen);
  }
  const que = sujeto(accion, ctx);
  if (resp.tipo === "error_red") {
    if (accion === "guardar_borrador") {
      return `No se pudo CONFIRMAR ${que}: sin conexión con el servidor. Tus cambios siguen en pantalla; vuelve a intentar guardar antes de recargar, porque si recargas ahora podrías perderlos.`;
    }
    if (accion === "registrar_aprobacion") {
      return "La fase se cerró, pero no se pudo confirmar el registro de la fecha de aprobación.";
    }
    if (accion === "importar_adjuntos_moddulo") {
      return "No se pudo CONFIRMAR la importación automática de los documentos de Moddulo F2: sin conexión con el servidor. Puede que sí se hayan importado; recarga la página para verificar.";
    }
    if (accion === "reemplazar_analisis") {
      // Without the user's confirmation the server never writes, so "nothing was
      // replaced" is true by construction; with it, the request may have landed.
      if (ctx.confirmado === false) {
        return "No se pudo verificar el impacto del reemplazo: sin conexión con el servidor. No se reemplazó nada, porque aún no habías confirmado.";
      }
      return "No se pudo CONFIRMAR el reemplazo del análisis finalizado: sin conexión con el servidor. Puede que sí se haya reemplazado; recarga la página para verificar el estado.";
    }
    if (accion === "generar_analisis") {
      return "No se pudo CONFIRMAR la generación del análisis: sin conexión con el servidor. Los cambios del formulario sí se guardaron; puede que el análisis sí se haya generado, recarga la página para verificar el estado.";
    }
    if (accion === "guardar_analisis") {
      // finalize-dvs writes WITHOUT asking when the edit has no impact on F3, so
      // (unlike the replacement in generate-dvs) an unconfirmed request may have
      // written: always ambiguous.
      return "No se pudo CONFIRMAR el guardado de los cambios del análisis: sin conexión con el servidor. Puede que sí se hayan guardado; tus cambios siguen en pantalla, pero recarga la página para verificar el estado antes de volver a editar.";
    }
    return `No se pudo CONFIRMAR ${que}: sin conexión con el servidor. Puede que sí se haya ${accion === "aprobar_veredicto" ? "aprobado" : "registrado"}; recarga la página para verificar el estado.`;
  }
  // A gateway timeout (or the server's own "write outcome unknown" code) does not
  // prove the replacement did not happen: same ambiguity as a network failure.
  if (
    (accion === "reemplazar_analisis" || accion === "generar_analisis" || accion === "guardar_analisis" || accion === "finalizar_analisis") &&
    resp.tipo === "respuesta" &&
    (resp.status === 502 || resp.status === 503 || resp.status === 504 || resp.codigo === "reemplazo_escritura_incierta") &&
    (ctx.confirmado !== false || accion === "guardar_analisis" || accion === "finalizar_analisis")
  ) {
    if (accion === "reemplazar_analisis") {
      return "No se pudo CONFIRMAR el reemplazo del análisis finalizado: el servidor no respondió a tiempo. Puede que sí se haya reemplazado; recarga la página para verificar el estado.";
    }
    if (accion === "guardar_analisis") {
      return "No se pudo CONFIRMAR el guardado de los cambios del análisis: el servidor no respondió a tiempo. Puede que sí se hayan guardado; tus cambios siguen en pantalla, pero recarga la página para verificar el estado antes de volver a editar.";
    }
    if (accion === "finalizar_analisis") {
      return "No se pudo CONFIRMAR la finalización del análisis: el servidor no respondió a tiempo. Puede que sí se haya finalizado; recarga la página para verificar el estado.";
    }
    return "No se pudo CONFIRMAR la generación del análisis: el servidor no respondió a tiempo. Los cambios del formulario sí se guardaron; puede que el análisis sí se haya generado, recarga la página para verificar el estado.";
  }
  // F3 writers: a 200 whose body is not what the screen needs (e.g. no `die` after an
  // approval) means the server may well have written: ambiguous, never "not registered".
  if (esAccionF3(accion) && resp.tipo === "respuesta" && resp.ok) {
    return `No se pudo CONFIRMAR ${que}: el servidor respondió algo inesperado. Puede que sí se haya ${accion === "aprobar_veredicto" ? "aprobado" : "registrado"}; recarga la página para verificar el estado.`;
  }
  // F3 generators: a 500 that names a Claude motor failed BEFORE any write (certain);
  // any other 5xx / gateway timeout / "uncertain write" code may have written.
  if (
    esAccionF3(accion) &&
    resp.tipo === "respuesta" &&
    !resp.motor &&
    (resp.status >= 500 || resp.codigo === "reemplazo_escritura_incierta")
  ) {
    return `No se pudo CONFIRMAR ${que}: el servidor no respondió como se esperaba. Puede que sí se haya ${accion === "aprobar_veredicto" ? "aprobado" : "registrado"}; recarga la página para verificar el estado.`;
  }
  if (accion === "registrar_aprobacion") {
    return "La fase se cerró, pero no se pudo registrar la fecha de aprobación.";
  }
  if (accion === "importar_adjuntos_moddulo") {
    return `No se pudieron importar automáticamente los documentos de Moddulo F2. ${motivo(resp)} Puedes cargarlos manualmente.`;
  }
  // A 404 on DELETE after an ambiguous network failure usually means the first
  // request DID delete it: never claim "the project is still in your list".
  if (accion === "eliminar_proyecto" && resp.tipo === "respuesta" && resp.status === 404) {
    return "No se encontró el proyecto; puede que ya se haya eliminado. Recarga la lista para verificar.";
  }
  const queConMotor =
    resp.tipo === "respuesta" && resp.motor && (accion === "reemplazar_analisis" || accion === "generar_analisis" || accion === "guardar_analisis" || esAccionF3(accion))
      ? `${que} (falló ${resp.motor})`
      : que;
  return `No se pudo registrar ${queConMotor}. ${motivo(resp)} ${consecuencia(accion)}`;
}

/** C1b-1 — `error` of the body when the history could not be registered (the server aborted: NOTHING was written). */
export const CODIGO_HISTORIAL_NO_CONFIRMADO = "historial_no_confirmado";

/**
 * C1b-1 — `m1-approve` / `m1-reopen` (C1b-2: also `unlink-pestel`; C1b-3b: also `complete-phase`) answer `historial_no_confirmado` when the history could not be registered:
 * the transaction aborted, so nothing changed. It is decided by the body's `error` CODE, never by the status: the
 * collision (409) shares the status with the H15 confirmation 409 of `m1-reopen`. The text refines by status only
 * AFTER the code matched: 409 = collision (try again), 500 = inconsistency (do not insist).
 * Null for any other action or code.
 */
function textoHistorialNoConfirmadoM1(accion: AccionGuardado, resp: RespuestaGuardado): string | null {
  if ((accion !== "aprobar_m1" && accion !== "reabrir_m1" && accion !== "desvincular_pestel" && accion !== "cerrar_fase" && accion !== "volver_a_version" && accion !== "volver_a_version_f2" && accion !== "generar_m1") || resp.tipo !== "respuesta") return null;
  if (resp.codigo !== CODIGO_HISTORIAL_NO_CONFIRMADO) return null;
  const sigue =
    accion === "aprobar_m1"
      ? "El análisis sigue sin aprobar"
      : accion === "reabrir_m1"
        ? "El análisis sigue aprobado"
        : accion === "cerrar_fase"
          ? "La fase sigue abierta"
          : accion === "volver_a_version"
            ? "El resultado sigue como estaba"
            : accion === "volver_a_version_f2"
              ? "El análisis sigue como estaba"
              : accion === "generar_m1"
                ? "No se guardó el análisis generado y lo que tenías sigue como estaba"
            : "El proyecto sigue vinculado";
  if (resp.status === 500) {
    return `No se pudo CONFIRMAR el registro del historial. ${sigue}. Si vuelve a pasar, no insistas: hay que revisarlo.`;
  }
  return `No se pudo CONFIRMAR el registro del historial. ${sigue}; vuelve a intentarlo.`;
}

export function decidirResultadoGuardado(
  accion: AccionGuardado,
  resp: RespuestaGuardado,
  ctx: ContextoGuardado = {}
): DecisionGuardado {
  // A «response» with an impossible status (0, NaN) is not an answer of the server: it is treated like a lost one.
  if (resp.tipo === "respuesta" && !estadoHttpValido(resp.status)) resp = { tipo: "error_red" };
  const exito =
    resp.tipo === "respuesta" && resp.ok && resp.cuerpoValido !== false;
  if (exito) {
    return {
      exito: true,
      mensajeError: null,
      revertirAprobacion: false,
      valorRestaurado: undefined,
      marcarGuardado: true,
      continuar: true,
      bloqueante: false,
    };
  }
  const revierte =
    accion === "aprobar_motor" || accion === "finalizar_analisis";
  return {
    exito: false,
    mensajeError: textoHistorialNoConfirmadoM1(accion, resp) ?? mensajeDeFallo(accion, resp, ctx),
    revertirAprobacion: revierte,
    valorRestaurado: revierte ? (ctx.aprobadoPrevio ?? false) : undefined,
    marcarGuardado: false,
    continuar: esNoBloqueante(accion),
    bloqueante: !esNoBloqueante(accion),
  };
}

/**
 * Closing a phase: step 1 is `complete-phase`; step 2 (only F2) is the PATCH
 * that stamps `aprobadoEn`. Step 1 failing blocks everything (and step 2 must
 * not run). Step 1 OK + step 2 failing does NOT block: the phase is already
 * closed, so we navigate and carry a notice. Authorship / role / closing rules
 * are out of scope (Grupo 2).
 */
export interface DecisionCierre {
  navegar: boolean;
  /** Blocking error (stay on the page); null when the close succeeded. */
  mensajeBloqueante: string | null;
  /** Code from AVISOS_CIERRE to show after navigating; null if none. */
  avisoNoBloqueante: CodigoAvisoCierre | null;
}

export function decidirCierreDeFase(
  paso1: RespuestaGuardado,
  paso2: RespuestaGuardado | null,
  ctx: { fase: string; hayReporte?: boolean }
): DecisionCierre {
  const d1 = decidirResultadoGuardado("cerrar_fase", paso1, ctx);
  if (!d1.exito) {
    return { navegar: false, mensajeBloqueante: d1.mensajeError, avisoNoBloqueante: null };
  }
  if (paso2 === null) {
    return { navegar: true, mensajeBloqueante: null, avisoNoBloqueante: null };
  }
  const d2 = decidirResultadoGuardado("registrar_aprobacion", paso2, ctx);
  return {
    navegar: true,
    mensajeBloqueante: null,
    avisoNoBloqueante: d2.exito ? null : "aprobacion_no_registrada",
  };
}

/**
 * Notices carried to the destination page through `?aviso=<code>`. CLOSED list:
 * the page only renders the fixed text of a known code and NEVER the raw URL
 * value (an unknown / forged code yields no message at all).
 */
export const AVISOS_CIERRE = {
  aprobacion_no_registrada:
    "La fase anterior se cerró, pero no se pudo registrar la fecha de aprobación.",
} as const;
export type CodigoAvisoCierre = keyof typeof AVISOS_CIERRE;

export function mensajeDeAviso(codigo: string | null | undefined): string | null {
  if (typeof codigo !== "string") return null;
  return Object.prototype.hasOwnProperty.call(AVISOS_CIERRE, codigo)
    ? AVISOS_CIERRE[codigo as CodigoAvisoCierre]
    : null;
}

/**
 * URL to `router.replace` to AFTER reading the notice, so it does not reappear
 * on reload or when the link is shared. Keeps any other query params.
 */
export function urlSinAviso(pathname: string, search: string): string {
  const q = new URLSearchParams(search);
  q.delete("aviso");
  const resto = q.toString();
  return resto ? `${pathname}?${resto}` : pathname;
}

/** Destination URL for the phase-2 close, carrying the notice code if any. */
export function urlTrasCierre(base: string, aviso: CodigoAvisoCierre | null): string {
  return aviso ? `${base}?aviso=${aviso}` : base;
}

/**
 * List loading: "cargado" / "vacio" / "fallido". A failed load (HTTP error,
 * network error or a body that is not the expected JSON) is NEVER "vacio".
 * ("cargando" is page state, before any response.)
 */
export type EstadoLista = "cargado" | "vacio" | "fallido";

export interface DecisionLista {
  estado: EstadoLista;
  mensajeError: string | null;
}

export function decidirEstadoLista(
  resp: RespuestaGuardado,
  cantidad: number,
  ctx: { lista: string; plural?: boolean }
): DecisionLista {
  const ok = resp.tipo === "respuesta" && resp.ok && resp.cuerpoValido !== false;
  if (!ok) {
    const causa =
      resp.tipo === "error_red"
        ? "Revisa tu conexión."
        : resp.ok
          ? "La respuesta del servidor no es válida."
          : resp.status === 401 || resp.status === 403
            ? "Tu sesión no tiene acceso; vuelve a iniciar sesión."
            : "El servidor no pudo responder.";
    const verbo = ctx.plural ? "No se pudieron cargar" : "No se pudo cargar";
    return { estado: "fallido", mensajeError: `${verbo} ${ctx.lista}. ${causa}` };
  }
  return { estado: cantidad === 0 ? "vacio" : "cargado", mensajeError: null };
}

/**
 * Out-of-order guard: only the LATEST request of a given kind may update the
 * screen. A slow request that fails after a later one succeeded must not show
 * an error (nor clear a "saved" mark), and a slow success must not hide a
 * newer failure.
 */
export function esRespuestaVigente(
  secuenciaPeticion: number,
  secuenciaActual: number
): boolean {
  return secuenciaPeticion === secuenciaActual;
}

/**
 * M8 "Reemplazar análisis finalizado…": the server answers 409 with one of three
 * codes (needs confirmation / blocked / fingerprint expired) that are NOT
 * failures, plus real failures. Any other 409 is a real failure.
 */
export type DecisionReemplazoUI =
  | ({ tipo: "exito" } & ReversionAprobacion)
  | ({ tipo: "requiere_confirmacion" } & ReversionAprobacion)
  | ({ tipo: "bloqueado" } & ReversionAprobacion)
  | ({ tipo: "huella_vencida" } & ReversionAprobacion)
  | ({ tipo: "error"; mensajeError: string } & ReversionAprobacion);

/**
 * "Finalizar análisis" approves M5 optimistically. If the request does not end
 * in a finalized analysis — including the 409s that open the confirmation modal —
 * the approval goes back to its previous value, so Cancel (or a failure) leaves
 * the screen exactly as it was before the click: nothing finalized, nothing
 * approved by that click. Other actions carry no approval to revert.
 */
interface ReversionAprobacion {
  revertirAprobacion?: boolean;
  valorRestaurado?: boolean;
}

export type AccionConConfirmacion =
  | "reemplazar_analisis"
  | "guardar_analisis"
  | "finalizar_analisis"
  // M1 de F2 (3a): same three H15 409s, same modal + retry with the fingerprint.
  | "reabrir_m1"
  | "generar_m1"
  // C4b-1b: «volver a una versión anterior» de un resultado (los mismos tres 409 de la familia (i), con huella).
  | "volver_a_version"
  | "volver_a_version_f2";

export function decidirReemplazoAnalisis(
  resp: RespuestaGuardado,
  ctx: ContextoGuardado = {},
  accion: AccionConConfirmacion = "reemplazar_analisis"
): DecisionReemplazoUI {
  const revert: ReversionAprobacion =
    accion === "finalizar_analisis"
      ? { revertirAprobacion: true, valorRestaurado: ctx.aprobadoPrevio ?? false }
      : {};
  if (resp.tipo === "respuesta" && resp.status === 409) {
    if (resp.codigo === "reemplazo_requiere_confirmacion") return { tipo: "requiere_confirmacion", ...revert };
    if (resp.codigo === "reemplazo_bloqueado") return { tipo: "bloqueado", ...revert };
    if (resp.codigo === "reemplazo_huella_vencida") return { tipo: "huella_vencida", ...revert };
  }
  const d = decidirResultadoGuardado(accion, resp, ctx);
  if (d.exito) return { tipo: "exito" };
  return { tipo: "error", mensajeError: d.mensajeError ?? "", ...revert };
}

/**
 * H-M3: the answer of the F3 generators. Two 409s that are NOT failures: "ya existe"
 * (the screen is stale: what it offered to generate already exists) and "bloqueado"
 * (the Reporte F3 / approved verdict exists; PROVISIONAL). Neither offers to confirm
 * or retry: there is no regenerate function. Any other answer is a failure or success.
 */
export type DecisionGeneracionF3UI =
  | { tipo: "exito" }
  | { tipo: "ya_existe"; mensajeError: string }
  | { tipo: "bloqueado"; mensajeError: string }
  // aprobar_veredicto: the screen is stale (already approved elsewhere / the verdict changed).
  | { tipo: "desactualizado"; mensajeError: string }
  | { tipo: "error"; mensajeError: string };

const VERBO_F3: Partial<Record<AccionGuardado, VerboF3>> = {
  generar_sintesis: "generar_sintesis",
  generar_veredicto: "generar_veredicto",
  generar_tablero: "generar_tablero",
  sincronizar_tablero: "sincronizar_tablero",
};

export function decidirGeneracionF3UI(accion: AccionGuardado, resp: RespuestaGuardado): DecisionGeneracionF3UI {
  if (resp.tipo === "respuesta" && resp.status === 409) {
    if (accion === "aprobar_veredicto") {
      if (resp.codigo === "f3_ya_aprobado") {
        return {
          tipo: "desactualizado",
          mensajeError: "Esta pantalla está desactualizada: el veredicto ya fue aprobado. No se aprobó nada de nuevo; recarga la página.",
        };
      }
      if (resp.codigo === "f3_estado_cambio") {
        return {
          tipo: "desactualizado",
          mensajeError: "El veredicto cambió desde que lo viste. No se aprobó nada; recarga la página y revísalo.",
        };
      }
    }
    if (resp.codigo === "f3_ya_existe" && (accion === "generar_sintesis" || accion === "generar_veredicto")) {
      const que = accion === "generar_sintesis" ? "la síntesis" : "el veredicto";
      return {
        tipo: "ya_existe",
        mensajeError: `Esta pantalla está desactualizada: ${que} ya existe. No se generó nada; recarga la página.`,
      };
    }
    // H-V48: the investigation changed while the model was generating; nothing was written.
    if (resp.codigo === "f3_estado_cambio" && (accion === "generar_sintesis" || accion === "generar_veredicto")) {
      const [que, vuelve] = accion === "generar_sintesis" ? ["una síntesis desactualizada", "generarla"] : ["un veredicto desactualizado", "generarlo"];
      return {
        tipo: "desactualizado",
        mensajeError: `Mientras se generaba, cambió la investigación (por ejemplo, se entregó o se aprobó un resultado). Para no mostrarte ${que} no se guardó; el crédito de esta generación ya se usó. Vuelve a ${vuelve}.`,
      };
    }
    if (resp.codigo === "reemplazo_bloqueado") {
      const verbo = VERBO_F3[accion];
      return {
        tipo: "bloqueado",
        mensajeError: resp.mensaje ?? (verbo ? motivoBloqueoF3(verbo) : "La Fase 3 está cerrada."),
      };
    }
  }
  const d = decidirResultadoGuardado(accion, resp);
  if (d.exito) return { tipo: "exito" };
  return { tipo: "error", mensajeError: d.mensajeError ?? "" };
}

/**
 * Form branch of "Guardar cambios" (camino #8): after saving the form data the
 * page asks for a first generation. If the generation does not succeed the page
 * must not run the back-propagation check, switch to "completed" or open the
 * report. A 409 here means the screen is stale (a finalized analysis already
 * exists on the server): never offer to confirm from this branch.
 */
export interface DecisionGeneracionF2 {
  exito: boolean;
  mensajeError: string | null;
  propagar: boolean;
  pasarACompleted: boolean;
  abrirReporte: boolean;
}

// ── C4a-1: LECTURA del historial ──────────────────────────────────────────────────────────────────────────────────
// Leer NO es guardar: aquí no hay «puede que sí se haya hecho» (una lectura no cambia nada), así que el texto es
// «No se pudo cargar el historial…» y nunca «CONFIRMAR». Deliberadamente fuera del catálogo `AccionGuardado` (que es de
// escrituras): una función propia, sin `ACCIONES_*` ni `TEXTOS_SIMPLES`. Nunca muestra un código interno.
export const TEXTO_HISTORIAL_INDICE_NO_LISTO = "El historial se está preparando. Vuelve a intentarlo en unos minutos.";

export function decidirLecturaHistorial(resp: RespuestaGuardado, cuerpoValido = true): { exito: boolean; mensajeError: string | null } {
  if (resp.tipo === "respuesta" && resp.ok && cuerpoValido) return { exito: true, mensajeError: null };
  if (resp.tipo === "error_red") {
    return { exito: false, mensajeError: "No se pudo cargar el historial: sin conexión con el servidor. Revisa tu conexión y vuelve a intentarlo." };
  }
  if (resp.ok) {
    // 200 con un cuerpo que no es el esperado.
    return { exito: false, mensajeError: "No se pudo cargar el historial. Vuelve a intentarlo en unos minutos." };
  }
  if (resp.status === 401 || resp.status === 403) {
    return { exito: false, mensajeError: "No se pudo cargar el historial: no tienes permiso para verlo en este proyecto." };
  }
  if (resp.status === 404) {
    return { exito: false, mensajeError: "No se pudo cargar el historial: no se encontró el proyecto. Puede que ya no exista." };
  }
  if (resp.status === 503 && resp.codigo === "indice_en_construccion") {
    return { exito: false, mensajeError: TEXTO_HISTORIAL_INDICE_NO_LISTO };
  }
  if (resp.codigo === "historial_ilegible") {
    return { exito: false, mensajeError: "No se pudo cargar el historial: hay un problema con los registros de esta fase. Avisa al equipo de Eskemma." };
  }
  return { exito: false, mensajeError: "No se pudo cargar el historial. Vuelve a intentarlo en unos minutos." };
}

export function decidirResultadoGeneracionF2(resp: RespuestaGuardado): DecisionGeneracionF2 {
  const ok = resp.tipo === "respuesta" && resp.ok && resp.cuerpoValido !== false;
  if (ok) {
    return { exito: true, mensajeError: null, propagar: true, pasarACompleted: true, abrirReporte: true };
  }
  const desactualizada = resp.tipo === "respuesta" && resp.status === 409;
  const mensajeError = desactualizada
    ? "Ya existe un análisis finalizado en el servidor; esta pantalla está desactualizada. Los cambios del formulario sí se guardaron. No se reemplazó nada: recarga la página."
    : (decidirResultadoGuardado("generar_analisis", resp).mensajeError ?? "");
  return { exito: false, mensajeError, propagar: false, pasarACompleted: false, abrirReporte: false };
}
