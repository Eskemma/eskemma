// lib/moddulo/clasificacionAplicarProyecto.ts
// C4c-2b — clasificación EXPLÍCITA de cada actualización de estado que hace `aplicarProyecto` (página de la Fase 2) al leer el
// proyecto. La función se llama en dos modos: «montaje» (la carga de siempre) y «recarga» (tras «Volver a esta versión»).
// Cada `set*`/acción del cuerpo debe estar en UNA de estas tres listas; una prueba estática (`aplicarProyecto.estatico.test.ts`)
// lee el cuerpo real de la página y FALLA si aparece una sin clasificar (o si una lista nombra algo que ya no existe), para que
// nadie agregue un estado nuevo a la carga sin decidir qué pasa con él al volver a una versión.
//
//   · LIMPIAR  — el servidor pudo cambiarlo o BORRARLO al volver; en recarga se reinicia ANTES de aplicar (el cuerpo solo asigna
//                lo que existe: sin esto quedaría el valor viejo en pantalla). Se aplica de nuevo si el servidor aún lo tiene.
//   · SALTAR   — pertenece a lo que la persona escribe o a datos que «volver» no toca (formulario, nombre, color, territorio,
//                XPCTO, landing, estado de F1, texto del reporte legado); en recarga NO se ejecuta (pisaría lo escrito sin guardar).
//   · APLICAR  — se asigna igual en ambos modos (es lo que el servidor ya devolvió, derivado o sin riesgo de pisar nada).

/** Se reinicia al recargar (y se aplica de nuevo si el servidor aún tiene el dato). */
export const LIMPIAR_AL_RECARGAR = [
  "setDraftDVS",
  "setMotorAprobaciones",
  "setMapaPESTEL",
  "setOrigenPestel",
  "setTerritorioStaleChanges",
  "setPestAnalysisId",
  "setPestProjectId",
  "setPestPendienteId",
  "setPendienteArchivado",
  "setPendienteHuerfano",
  "setPestCurrentStage",
  "setLastUnlinkedPestAnalysisId",
  "setPestlVia",
  "m1.descartarBorradores",
] as const;

/** Solo al montar: lo escrito por la persona o lo que «volver» no toca. */
export const SALTAR_AL_RECARGAR = [
  "setProjectType",
  "setProjectName",
  "setProjectColor",
  "setProjectTerritory",
  "setXpcto",
  "setForm",
  "setEditForm",
  "setMode",
  "setReportText",
  "setShowLanding",
  "setShowReporte",
  "setPhaseStatusF1",
  // H-V140: el historial del chat se carga solo al montar; «volver» no toca `chatHistory` y el chat sigue montado con su estado vivo.
  "setChatMessages",
  "setChatListo",
] as const;

/**
 * Se aplica en ambos modos (fuera del bloque de recarga). Un nombre puede estar aquí Y en LIMPIAR: en recarga se reinicia y
 * después se vuelve a asignar si el servidor aún tiene el dato.
 */
export const APLICAR_SIEMPRE = [
  "setDvs",
  "setDraftDVS",
  "setMotorAprobaciones",
  "setMapaPESTEL",
  "m1.aplicarGet",
  "aplicarNotaOrigen",
  "setXpctoStaleChanges",
  "setTerritorioStaleChanges",
  "setPestAnalysisId",
  "setPestProjectId",
  "setPestPendienteId",
  "setPestCurrentStage",
  "setPestlVia",
  "setPestStageLoading",
  "setOrigenPestel",
  "setPendienteArchivado",
  "setPendienteHuerfano",
  "setLastUnlinkedPestAnalysisId",
] as const;
