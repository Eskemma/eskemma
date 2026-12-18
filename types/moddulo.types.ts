// types/moddulo.types.ts
import type { Timestamp } from "firebase/firestore";
import type { Territorio, NivelTerritorial, AppSourceKind, OrigenTrazabilidad, TecnicaId } from "./shared.types";
export type { Territorio, NivelTerritorial };

// Vínculo persistido de F2 (Exploración) a una fuente externa (Centinela
// PESTEL, u otra app futura), o al M1 generado localmente vía flujo
// express (kind: "express", sin fuente externa real — sourceId es el
// propio ID del proyecto Moddulo). TPayload es unknown a este nivel porque
// PhaseState es genérico para cualquier fase/fuente; el código PESTEL lo
// castea a MapaPESTEL al leer.
export interface LinkedSourceRef<TPayload = unknown> {
  kind: AppSourceKind;
  componente: OrigenTrazabilidad["componente"];
  sourceId: string;
  sourceAnalysisId?: string;
  payload?: TPayload;
  /**
   * T4: huella del CONTENIDO del análisis de Centinela tal como estaba al importarlo (ver
   * `lib/centinela/pestel/contenidoOrigen.ts`). Ausente en las importaciones anteriores a T4 (quedan «no
   * verificables»: nunca se les dice que cambiaron). `v` es la versión de la regla de qué cuenta como contenido.
   */
  huellaFuente?: { v: number; h: string };
  /**
   * T7 C3: nota de aprobación del analista al importar (aprobó el análisis con confianza global < 50). Hermano del
   * payload: NO es parte del mapa ni de ningún prompt; solo pantalla y descargas. Se omite si no hay (nunca
   * `undefined`/`null`). Solo las importaciones con huella v2 la tienen; las anteriores no la adquieren nunca.
   */
  aprobacionOrigen?: { confianza: number; justificacion?: string; aprobadoEn?: string };
}

// ==========================================
// ENUMERACIONES FUNDAMENTALES
// ==========================================

export type ProjectType =
  | "electoral"      // Conquista del poder — votos, registros
  | "gubernamental"  // Ejercicio del poder — administración pública
  | "legislativo"    // Institucionalización del poder — normativa, cabildeo
  | "ciudadano";     // Incidencia sobre el poder — sociedad civil

export type PhaseId =
  | "proposito"      // F1: ADN del proyecto, variables XPCTO
  | "exploracion"    // F2: Escaneo PEST-L, hipótesis estratégica
  | "investigacion"  // F3: Inteligencia de campo, datos duros
  | "diagnostico"    // F4: Dictamen de viabilidad, MEC
  | "estrategia"     // F5: Idea matriz, arquitectura de mensajes
  | "tactica"        // F6: Ingeniería de operaciones
  | "gerencia"       // F7: War Room, unidad de mando
  | "seguimiento"    // F8: KPIs, alertas, ruta crítica
  | "evaluacion";    // F9: Legado táctico, lecciones aprendidas

export const PHASE_ORDER: PhaseId[] = [
  "proposito",
  "exploracion",
  "investigacion",
  "diagnostico",
  "estrategia",
  "tactica",
  "gerencia",
  "seguimiento",
  "evaluacion",
];

export const PHASE_NAMES: Record<PhaseId, string> = {
  proposito: "Propósito",
  exploracion: "Exploración",
  investigacion: "Investigación",
  diagnostico: "Diagnóstico",
  estrategia: "Diseño Estratégico",
  tactica: "Diseño Táctico",
  gerencia: "Gerencia",
  seguimiento: "Seguimiento",
  evaluacion: "Evaluación",
};

export const PHASE_DESCRIPTIONS: Record<PhaseId, string> = {
  proposito: "Direccionamiento estratégico — ADN y variables XPCTO",
  exploracion: "Investigación preliminar — Escaneo PEST-L y contexto",
  investigacion: "Levantamiento de inteligencia — Datos de campo",
  diagnostico: "Análisis de viabilidad — Dictamen y MEC",
  estrategia: "Conceptualización — Idea matriz y activos",
  tactica: "Programación operativa — Ingeniería de operaciones",
  gerencia: "Mando y ejecución — Unidad de mando",
  seguimiento: "Monitoreo permanente — Vigilancia de ruta crítica",
  evaluacion: "Resultados y legado — Capitalización de aprendizajes",
};

export type PhaseStatus = "not-started" | "in-progress" | "completed" | "needs-review";

export type CollaboratorRole = "owner" | "co-consultant" | "analyst" | "client";

export type ProjectStatus = "draft" | "active" | "paused" | "completed" | "archived";

export type IntegrityLevel = "green" | "yellow" | "red";

export type AILevel = "minimal" | "balanced" | "maximum";

// ==========================================
// MODELO XPCTO
// ==========================================

export interface XPCTO {
  hito: string;            // X: El resultado concreto e inamovible buscado
  sujeto: string;          // P: El actor político del proyecto
  capacidades: {
    financiero: string;    // C: Presupuesto y recursos económicos
    humano: string;        // C: Equipo y estructura organizacional
    logistico: string;     // C: Infraestructura y medios operativos
  };
  tiempo: {
    fechaLimite: string;   // T: Fecha límite inamovible (ISO string)
    duracionMeses: number; // T: Duración total del proyecto en meses
  };
  justificacion: string;   // O: El propósito superior y ético que legitima el proyecto
}

// ==========================================
// VECTORES MIA (Modelo de Interoperabilidad de Activos)
// ==========================================

export type VectorMIA =
  | "social"          // Legitimidad social — conexión emocional con el electorado
  | "transferencia"   // Transferencia gubernamental — ancla o motor
  | "movilizacion"    // Movilización — capacidad estructural
  | "opinion"         // Opinión independiente — votante racional no alineado
  | "defensa"         // Defensa y control — logística del día D
  | "validacion";     // Validación externa — alianzas y poderes fácticos

export interface VectorMIAEvaluation {
  vector: VectorMIA;
  score: number;           // 0-10
  diagnosis: string;       // Diagnóstico específico
  recommendation: string;
}

// ==========================================
// COLABORACIÓN
// ==========================================

export interface Collaborator {
  uid: string;
  email: string;
  displayName?: string;
  role: CollaboratorRole;
  addedAt: Timestamp;
  addedBy: string;
}

// ==========================================
// BITÁCORA / CHANGELOG
// ==========================================

export type ChangeSource = "user" | "ai-suggestion" | "propagation";

export interface ChangelogEntry {
  id: string;
  timestamp: Timestamp;
  userId: string;
  userDisplayName?: string;
  phaseId: PhaseId | "project";
  action: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string;
  source: ChangeSource;
}

// ==========================================
// CHAT CON MODDULO
// ==========================================

export type ChatRole = "assistant" | "user";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  timestamp: string; // ISO string
  extractedData?: Record<string, unknown>;
  reasoning?: string; // Trazabilidad: por qué Moddulo tomó esta decisión o extrajo este dato
  /** Archivos que la persona adjuntó a ESTE mensaje (solo nombre y tipo; nunca contenido, ruta ni URL). */
  adjuntos?: { nombre: string; tipo: string }[];
}

// ==========================================
// REPORTE DE FASE
// ==========================================

export interface PhaseReport {
  summary: string;
  integrity: IntegrityLevel;
  observations: string[];
  miaEvaluations?: VectorMIAEvaluation[];
  generatedAt: string; // ISO string
}

// ==========================================
// DICTAMEN DE COHERENCIA XPCTO (F1)
// ==========================================

export interface DictamenCruce {
  id: number;
  etiqueta: string;
  pregunta: string;
  veredicto: "coherente" | "requiere_ajuste";
  argumentacion: string;
}

export interface Dictamen {
  cruces: DictamenCruce[];
}

// ==========================================
// CRITERIOS DE SUFICIENCIA (F1)
// ==========================================

export type EstadoCriterio = "resuelto" | "pendiente";

export interface CriterioSuficiencia {
  id: number;
  nombre: string;
  nivel: "Prioritario" | "Con advertencia";
  estado: EstadoCriterio;
}

// ==========================================
// RDA — REGISTRO DE DEFICIENCIAS ACTIVAS (acumulativo, F1→F2→...)
// ==========================================

export type EstadoRDAItem = "activo" | "resuelto" | "aceptado";

export interface RDAItem {
  id: string; // determinístico: `${faseOrigen}:${criterioId}`
  faseOrigen: PhaseId;
  origenMecanismo: "criterio_suficiencia" | "vacio_residual" | "asignacion_desactivada" | "pregunta_pip_eliminada";
  criterioId?: string;
  nombre: string;
  descripcion: string;
  nivelImpacto: "prioritario" | "advertencia";
  recomendacion: string;
  /**
   * Origin of the PESTEL analysis the item was created from (F2 sufficiency criteria only), so the recommendation
   * names an action that exists for that origin. Absent in older items: they show the text valid for both.
   */
  origenAnalisis?: "express" | "centinela";
  estado: EstadoRDAItem;
  vinculadoA?: { tipo: string; valor: string }[];
  fechaCreacion: Timestamp;
  fechaResolucion?: Timestamp;
  resueltoPor?: "usuario" | "sistema";
  // Para "asignacion_desactivada" y "pregunta_pip_eliminada": el usuario ya
  // tomó la decisión (al desactivar la vía, o al confirmar la sincronización
  // del tablero tras editar el PIP), así que no pasa por el flujo normal de
  // "Aceptar como condición del proyecto" — la UI lo trata como aceptado sin
  // pedir esa acción. En "asignacion_desactivada", `estado` se mantiene en
  // "activo" para que rda.ts lo auto-resuelva si la asignación se reactiva;
  // en "pregunta_pip_eliminada" no hay reconciliación en vivo posible (la
  // pregunta ya no existe en ningún lado) — es un registro histórico fijo.
  aceptadoAutomaticamente?: boolean;
}

// ==========================================
// ESTADO DE FASE
// ==========================================

export interface PhaseState {
  status: PhaseStatus;
  data: Record<string, unknown>;
  chatHistory: ChatMessage[];
  completedAt?: string; // ISO string
  report?: PhaseReport;
  // Texto completo del reporte diagnóstico generado por Claude (markdown)
  reportText?: string;
  // Dictamen de Coherencia XPCTO (solo F1)
  dictamen?: Dictamen;
  // DVS de Exploración (F2) — generado por generate-dvs
  dvs?: DVSF2;
  // DVS pre-generado pendiente de aprobación por motor (F2 nuevo flujo)
  draftDVS?: DVSF2;
  // Estado de aprobación secuencial por motor M2→M5 (F2 nuevo flujo)
  motorAprobaciones?: {
    M2?: boolean;
    M3?: boolean;
    M4?: boolean;
    M5?: boolean;
  };
  // Vínculo a la fuente que generó el M1 de F2: Centinela PESTEL (kind
  // "T22") o flujo express (kind "express"). payload es el MapaPESTEL
  // transformado (señales tripartitas por dimensión).
  linkedSource?: LinkedSourceRef<MapaPESTEL>;
  // Edición y aprobación del usuario sobre el M1 (ausente en proyectos anteriores).
  m1?: M1Datos;
  // Estado semántico de la fase (F2: "lista" cuando DVS generado)
  estado?: string;
  // Fecha de aprobación/cierre de la fase
  aprobadoEn?: string;
  // Programa de Investigación Profunda heredado de F2 (F3)
  pip?: PIPItem[];
  // Incertidumbres heredadas de F2 (F3)
  incertidumbres?: IncertidumbreF2[];
  // F3 — tablero de tareas (M1)
  f3TareasPIP?: TareaPIP[];
  // F3 — síntesis de hallazgos + insumos FODA (M3)
  f3Sintesis?: SintesisF3;
  // F3 — veredicto sobre la HEI, draft hasta aprobarPorUsuario (M4)
  f3Veredicto?: VeredictoHEI;
  // F3 — DIE final, snapshot análogo a `dvs` en F2
  f3DIE?: DIE;
  // F3 — ISO string de la última vez que el usuario visitó el chat, para
  // avisar de resultados nuevos al montar (ver page.tsx).
  chatUltimaVisita?: string;
  // F3 — snapshot del PIP (JSON.stringify(PIPItem[])) tal como estaba al
  // generar/sincronizar por última vez f3TareasPIP. Base de comparación de
  // lib/moddulo/pipPropagation.ts (mismo patrón que xpctoSnapshotAtGeneration
  // para F1→F2, forma de dato distinta).
  pipSnapshotAtGeneration?: string;
  // F3 — marcador ligero de un resultado de Fontana (sesión suelta, sin
  // proyecto — Escenarios b/c) pendiente de vincular a Canal 3, escrito
  // por POST /api/fontana/sesion/[sesionId]/vincular-moddulo (Flujo 1 al
  // crear el proyecto, Flujo 2 al elegir uno existente — mismo endpoint,
  // única fuente de escritura). Deliberadamente NO se reutiliza
  // `linkedSource` (1-solo-valor por fase, pensado para F2/una sola
  // fuente de exploración) — F3 es task-based, este marcador solo avisa
  // "hay algo pendiente de vincular", el contenido real vive en
  // fontana_sesiones/{sesionId} y se trae al abrir el formulario de
  // vinculación (VincularFuenteForm), no aquí.
  fontanaPendiente?: { sesionId: string; territorio: Territorio; fechaCreacion: string };
}

// ==========================================
// PROYECTO PRINCIPAL
// ==========================================

export interface ModduloProject {
  id: string;
  userId: string;
  type: ProjectType;
  name: string;
  description?: string;
  color?: string;            // Hex del color del proyecto, ej. "#026988"
  territorio?: Territorio;   // Alcance geográfico definido al crear el proyecto
  fasesCompletadas?: number[]; // Array de números de fase completadas, ej. [1, 2]
  faseActual?: number;       // Número de fase actual (1-9), alternativo a currentPhase
  xpcto: XPCTO;
  currentPhase: PhaseId;
  phases: Record<PhaseId, PhaseState>;
  // Registro de Deficiencias Activas — acumulativo a través de todas las
  // fases, indexado por RDAItem.id. Mapa (no array) para permitir
  // actualizaciones atómicas de un solo ítem, mismo patrón que mapaPESTEL.
  rda?: Record<string, RDAItem>;
  collaborators: Collaborator[];
  status: ProjectStatus;
  settings: {
    aiLevel: AILevel;
    language: "es";
  };
  createdAt: Timestamp;
  updatedAt: Timestamp;
  lastAccessedAt: Timestamp;
  // Papelera (26-09-28): ausente/undefined = activo. `getProject`/`getProjectParaPrellenado`/
  // `listUserProjects` (uso general) NUNCA devuelven un proyecto con `deletedAt` seteado — para
  // verlo existen las variantes explícitas `getProjectPapelera`/`listProyectosPapelera`
  // (lib/moddulo/project.ts), usadas solo por la ruta de restaurar y la vista de Papelera.
  deletedAt?: Timestamp;
  deletedBy?: string;
}

// ==========================================
// TIPOS PARA CREAR/ACTUALIZAR
// ==========================================

export interface CreateProjectInput {
  type: ProjectType;
  name: string;
  description?: string;
  color?: string;
  territorio?: Territorio;
  xpcto?: Partial<XPCTO>;
  pestelProjectId?: string;
  pestAnalysisId?: string;
}

// territorio agregado 26-08-13 (Fase 1 del rediseño de territorio) — antes
// no existía ningún camino de API para editar el territorio de un proyecto
// ya creado (solo se podía definir al crear). Necesario para que un
// proyecto distrital existente pueda re-seleccionarse con el selector
// estructurado nuevo sin tener que crear un proyecto desde cero.
export type UpdateProjectInput = Partial<
  Pick<ModduloProject, "name" | "description" | "color" | "xpcto" | "status" | "settings" | "territorio">
>;

// ==========================================
// FASE 2 — EXPLORACIÓN: DVS (Documento de Viabilidad Situacional)
// ==========================================

export interface HEIF2 {
  tensionCentral: string;
  contexto: string;
  condicionesFavorables: string[];
  condicionesAdversas: string[];
  premisaEstrategica: string;
}

export interface ContrasteXPCTO {
  dimension: "X" | "P" | "C" | "T" | "O";
  veredicto: "coherente" | "requiere_ajuste" | "requiere_investigacion";
  argumentacion: string;
  senalesPESTEL: string[];
}

export interface ActorVetoF2 {
  // Identidad estable, generada una sola vez al crear el actor — mismo
  // patrón que PIPItem.pipItemId. Nunca usar `nombre` para correlacionar
  // este actor con SintesisF3.fodaAdversariosInsumo: el nombre es editable
  // (M3Panel) y no sobrevive a un renombre/eliminación.
  actorId: string;
  nombre: string;
  tipo: string;
  nivelRiesgo: "rojo" | "ambar" | "verde";
  capacidadVeto: string;
  motivacion: string;
  requiereInvestigacion: boolean;
}

export interface IncertidumbreF2 {
  descripcion: string;
  urgencia: "alta" | "media" | "baja";
  resolucion: "alta" | "media" | "baja";
  destino: "F3" | "SIP";
}

export interface PIPItem {
  // Identidad estable, generada una sola vez al crear la pregunta (crypto.randomUUID()),
  // nunca recalculada ni reasignada. Invisible para el usuario — lib/moddulo/project.ts
  // le da un valor sintético determinístico (`legacy-${numero}`) a los PIPItem legados
  // que no lo tengan, para que sigan correlacionando con sus TareaPIP/VacioResidual.
  pipItemId: string;
  // Número de despliegue — secuencial, sin huecos, recalculado en cada edición del
  // PIP (igual que hoy). NUNCA es identidad: usar pipItemId para vincular/comparar.
  numero: number;
  pregunta: string;
  metodo: string;
  vinculoHito: string;
  orden: number;
  profundidad: "exploratoria" | "confirmatoria" | "descriptiva";
}

export interface DVSF2 {
  hei: HEIF2;
  contrasteXPCTO: ContrasteXPCTO[];  // M2
  semaforo: ActorVetoF2[];           // M3
  incertidumbres: IncertidumbreF2[]; // M4
  pip: PIPItem[];
}

// ==========================================
// FASE 3 — INVESTIGACIÓN
// ==========================================

// M1 — una tarea del PIP puede requerir más de un canal a la vez (ej. una
// técnica del ecosistema para señales públicas + gestión humana directa
// para entrevistas de élite) — asignaciones[] reemplaza el canal único.
export interface AsignacionCanal {
  // Estable, generado por el endpoint (no por Claude): se deriva del contenido,
  // `${pipItemId}_${canal}_${tipo}[_${tecnicaId}][_n]` (lib/moddulo/f3TareasGenerator.ts);
  // `${numero}-0` solo subsiste en tareas heredadas sin `asignaciones[]` (lib/moddulo/project.ts).
  // Ver H-V87: `tareas/aprobar` puede cambiar el canal sin cambiar el id.
  // Es lo que vincula un resultado recibido a ESTA asignación específica,
  // independiente del canal (Canal 2/3 también pueden tener más de una
  // asignación por tarea, no solo Canal 1).
  asignacionId: string;
  tipo: "primaria" | "complementaria";
  canal: "canal1" | "canal2" | "canal3";
  tecnicaId?: TecnicaId; // solo si canal === "canal1"
  // Solo si canal === "canal1" — calculado server-side contra
  // APP_TO_F3_CONTRACTS, nunca confiado al modelo.
  estadoApp?: "disponible" | "proximamente";
  justificacion: string; // por qué esta asignación — propuesta por M1
  estado: "pendiente" | "en_curso" | "recibido" | "derivado";
  resultadoId?: string; // → moddulo_projects/{projectId}/f3Resultados/{resultadoId}
  // Activar/desactivar es independiente por asignación (no exclusivo entre
  // ellas, a diferencia del extinto intercambio de "tipo" primaria/
  // complementaria). Desactivar NUNCA modifica `estado` — solo oculta el
  // badge de estado en la UI y hace que esta asignación deje de contar
  // para tareaCubierta(), aunque su estado siga siendo "recibido"/etc.
  activada: boolean;
}

// M1 — tablero de tareas del PIP heredado de F2
export interface TareaPIP {
  // Vínculo real a PIPItem.pipItemId — NUNCA se persiste `numero` dentro de
  // TareaPIP (lib/moddulo/project.ts lo adjunta en memoria al leer, según
  // la posición vigente de este pipItemId en dvs.pip). La única excepción
  // es DIE.tableroTareasPIP, snapshot de cierre que sí congela `numero`
  // deliberadamente — ver veredicto/aprobar/route.ts.
  pipItemId: string;
  // Adjuntado dinámicamente en lectura (getProject()) — nunca escribir este
  // campo de vuelta a f3TareasPIP en Firestore (construir el payload de
  // escritura explícitamente desde { pipItemId, asignaciones }).
  numero?: number;
  asignaciones: AsignacionCanal[];
}

// M3 — vacío residual con destino ya determinado
export interface VacioResidual {
  // Vínculo real a PIPItem.pipItemId — alimenta el id del RDA
  // (lib/moddulo/criterios-investigacion.ts), por eso debe sobrevivir a una
  // reindexación del PIP. `numero` se adjunta en lectura solo para mostrar.
  pipItemId: string;
  numero?: number; // PIPItem.numero vigente al momento de leer — solo display
  // Presente solo cuando el vacío es de una asignación COMPLEMENTARIA
  // específica cuya tarea, en conjunto, sí está cubierta por su primaria —
  // ausente cuando el vacío es de la tarea completa (ninguna asignación
  // resuelta). Ver lib/moddulo/f3Suficiencia.ts.
  asignacionId?: string;
  pregunta: string;
  urgencia: "alta" | "media" | "baja";
  // alta urgencia + resolución pendiente → RDA; naturaleza continua o baja
  // resolución → SIP (Sistema de Investigación Permanente).
  destino: "RDA" | "SIP";
}

export interface FODAInsumo {
  fortalezas: string[];
  oportunidades: string[];
  debilidades: string[];
  amenazas: string[];
}

// sustentoUnico: informativo, calculado por M3 a partir de la triangulación
// de familias metodológicas (ver lib/moddulo/triangulacion.ts) — true cuando
// la convergencia depende de resultados que son todos de la misma familia
// metodológica. Nunca bloquea ni condiciona nada, solo se muestra en la UI.
export interface Convergencia {
  texto: string;
  sustentoUnico?: boolean;
}

export interface SintesisF3 {
  convergencias: Convergencia[];
  contradicciones: string[];
  vaciosResiduales: VacioResidual[];
  fodaPropioInsumo: FODAInsumo;
  // key = ActorVetoF2.actorId (identidad estable) — NUNCA nombre, un actor
  // se puede renombrar/eliminar en F2 después de generada esta síntesis.
  // `nombreActor` congela el nombre al momento de esta generación, para
  // seguir mostrando algo legible si el actor ya no existe en el semáforo
  // vigente; F3Sintesis.tsx prefiere el nombre EN VIVO del semáforo actual
  // cuando el actorId todavía existe. Claves de datos legados (generados
  // antes de este campo) siguen siendo el nombre crudo del actor — se leen
  // como fallback de compatibilidad, no se migran.
  fodaAdversariosInsumo: Record<string, FODAInsumo & { nombreActor: string }>;
}

// M4
export interface VeredictoHEI {
  resultado: "validada" | "ajustada" | "refutada";
  contraste: string;
  argumentacion: string;
  premisaResultante: string;
  aprobadoPorUsuario: boolean;
}

// Snapshot final del DIE — análogo a `dvs` en PhaseState, se genera al
// aprobar el Veredicto HEI (mismo momento que finalize-dvs en F2).
export interface DIE {
  sintesisPorDimension: SintesisF3;
  tableroTareasPIP: TareaPIP[];
  veredictoHEI: VeredictoHEI;
  // RDA e IAI del DIE se leen en vivo de project.rda / IAI (fuera de
  // alcance) al renderizar el reporte — no se duplican en el snapshot.
}

// ==========================================
// FASE 2 — MapaPESTEL (señales tripartitas desde Centinela)
// ==========================================

export interface F2Senal {
  descripcion: string;
  // T3 (N7): opcionales. Lo que el análisis no trae se OMITE (nunca `undefined`/`null`); antes se fabricaban
  // `""` y «medio» (98–100 % de las señales express decían «medio» por esa razón). Los mapas ya guardados siguen
  // siendo válidos (traen los valores fabricados).
  fuente?: string;
  fechaCorte?: string;
  nivelConfianza?: "alto" | "medio" | "bajo";
  origenInternacional?: boolean;
}

export interface F2DimensionPESTEL {
  code: string;
  label: string;
  clasificacion: "OPORTUNIDAD" | "NEUTRAL" | "AMENAZA";
  senalesFavorables: F2Senal[];
  senalesAdversas: F2Senal[];
  senalesInciertas: F2Senal[];
  narrativa?: string;
  confidence?: number;
  // true solo si esta dimensión es "de seguimiento" según
  // lib/moddulo/dimensionPriority.ts pero el modelo decidió tratarla como
  // prioritaria por relevancia del contexto local — señal auditable para no
  // depender de inferir el criterio leyendo la narrativa.
  escaladaPorRelevanciaLocal?: boolean;
  /**
   * Ajuste del analista hecho en Centinela (E6) sobre esta dimensión (T3, D3). La clave se OMITE cuando no hay
   * ajuste (nunca `undefined`/`null`): así la huella de los mapas ya aprobados no cambia. `clasificacion` ya es
   * la ajustada; la narrativa y la confianza siguen siendo las de la IA (previas al ajuste). Sin `ajustadoPor`.
   */
  ajuste?: AjusteAnalistaF2;
}

export interface AjusteAnalistaF2 {
  clasificacionOriginal: "OPORTUNIDAD" | "NEUTRAL" | "AMENAZA";
  clasificacionAjustada: "OPORTUNIDAD" | "NEUTRAL" | "AMENAZA";
  justificacion: string;
  /** ISO 8601; se omite si la fecha guardada no se pudo convertir (el ajuste se conserva). */
  ajustadoEn?: string;
  posiciones?: { original: { x: number; y: number }; nueva: { x: number; y: number } };
}

export type MapaPESTEL = Partial<Record<string, F2DimensionPESTEL>>;

// ----- M1 (Análisis PESTEL) — edición y aprobación del usuario -----
// Vive en phases.exploracion.m1 (opcional: los proyectos anteriores no lo tienen).
// linkedSource.payload sigue siendo el M1 "de trabajo"; la copia congelada de lo aprobado
// vive en m1.aprobacion.mapa. Ver lib/moddulo/m1Aprobacion.ts.

/** Campos editables de una dimensión del M1. */
export type CampoEditableM1 = "narrativa" | "clasificacion";

/** Clave por ruta de una edición: "P.narrativa", "P.clasificacion", … */
export type RutaEdicionM1 = `${string}.${CampoEditableM1}`;

export interface M1Edicion {
  /** Texto/valor de la IA, guardado la primera vez que se edita. */
  original: string;
  editado: string;
  por: string;
  /** Marca de tiempo del servidor (Timestamp de Firestore al leer). */
  en: unknown;
}

export interface M1Aprobacion {
  por: string;
  en: unknown;
  /** sha-256 del mapa aprobado (solo se calcula en servidor). */
  huella: string;
  /** Dimensiones con edición vigente al aprobar. */
  categoriasEditadas: number;
  /** Dimensiones del mapa aprobado. */
  total: number;
  /** Copia CONGELADA de lo aprobado (editado o tal como lo produjo el sistema). */
  mapa: MapaPESTEL;
}

export interface M1Generacion {
  /** Huella del M1 aprobado desde el cual se generó el borrador vigente. */
  huella: string;
  en: unknown;
}

/**
 * De qué versión aprobada del análisis salió el Reporte F2 finalizado (`dvs`): la huella del M1 aprobado cuyo
 * borrador de motores se finalizó (o desde el que se generó el análisis final). La escriben `finalize-dvs` y
 * `generate-dvs` final. Sin ella (finalizado antes de este sello) se aplica la regla de compatibilidad.
 */
export interface M1Finalizacion {
  huella: string;
  en: unknown;
}

export interface M1Datos {
  /** Cuándo se generó o importó este M1 (lo escriben los tres escritores de M1; el sello de la pantalla). */
  creadoEn?: unknown;
  ediciones?: Partial<Record<RutaEdicionM1, M1Edicion>>;
  aprobacion?: M1Aprobacion;
  generacion?: M1Generacion;
  finalizacion?: M1Finalizacion;
  /** Marca de que el usuario reabrió un M1 aprobado y aún no lo vuelve a aprobar. */
  reabiertoEn?: unknown;
  reabiertoPor?: string;
  /** El M1 viene de «volver a una versión anterior». Los escritores de un M1 nuevo reemplazan `m1` entero y lo borran. */
  recuperadoDe?: M1RecuperadoDe;
}

export interface M1RecuperadoDe {
  /** Versión elegida; ausente si su id no se pudo leer. */
  versionN?: number;
  /** Cuándo se volvió (Timestamp). */
  en: unknown;
  /** Cuándo se generó o importó el análisis recuperado (ISO); ausente si la versión no lo guardó. */
  generadoEn?: string;
}

// ==========================================
// FASE 2 — EXPLORACIÓN: formulario
// ==========================================

export interface PestlDimension {
  contexto: string;          // Descripción del entorno en esta dimensión
  senalesCriticas: string;   // Señales de alerta u oportunidad identificadas
}

export interface PestlPolitico extends PestlDimension {
  actoresClave: string;      // Actores políticos con influencia en el proyecto
  actoresVeto: string;       // Actores con capacidad de bloqueo
}

export interface VetoActor {
  nombre: string;
  nivel: "alto" | "medio" | "bajo";
  descripcion: string;
}

export interface ExplorationForm {
  pestl: {
    politico: PestlPolitico;
    economico: PestlDimension;
    social: PestlDimension;
    tecnologico: PestlDimension;
    ecologico: PestlDimension;
    legal: PestlDimension;
  };
  semaforo: {
    actores: VetoActor[];
    resumen: string;
  };
  hipotesis: {
    enunciado: string;       // La premisa estratégica a validar en F3
    premisas: string;        // Supuestos que la sostienen
    implicaciones: string;   // Qué significa si es correcta o incorrecta
  };
  // Generados por Moddulo al cerrar la fase
  dictamenViabilidad?: string;
  matrizBrechas?: string;
  documentoRector?: string;
}

export const emptyExplorationForm = (): ExplorationForm => ({
  pestl: {
    politico:    { contexto: "", senalesCriticas: "", actoresClave: "", actoresVeto: "" },
    economico:   { contexto: "", senalesCriticas: "" },
    social:      { contexto: "", senalesCriticas: "" },
    tecnologico: { contexto: "", senalesCriticas: "" },
    ecologico:   { contexto: "", senalesCriticas: "" },
    legal:       { contexto: "", senalesCriticas: "" },
  },
  semaforo: { actores: [], resumen: "" },
  hipotesis: { enunciado: "", premisas: "", implicaciones: "" },
});

// ==========================================
// TIPOS PARA EL CHAT API
// ==========================================

export interface ChatAttachment {
  nombre: string;
  url: string;
  tipo: string;
  storagePath?: string;
}

export interface ChatRequest {
  message: string;
  projectId: string;
  phaseId: PhaseId;
  currentFormData?: Record<string, unknown>;
  /** Obsoleto (H-V127): el servidor ya no lo lee; el contexto sale del historial persistido. */
  chatHistory?: ChatMessage[];
  xpctoContext?: Record<string, unknown>;
  attachments?: ChatAttachment[];
  /** Autoriza leer los adjuntos con el modelo (solo el booleano `true`; ver `lib/moddulo/autorizacionIA.ts`). */
  autorizarIA?: boolean;
}

export interface ChatResponseChunk {
  type: "text" | "extracted-data" | "done";
  content?: string;
  extractedData?: Record<string, unknown>;
}

// ==========================================
// METADATOS DE TIPOS DE PROYECTO Y ROLES
// ==========================================

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  electoral: "Electoral",
  gubernamental: "Gubernamental",
  legislativo: "Legislativo",
  ciudadano: "Ciudadano",
};

export const PROJECT_TYPE_DESCRIPTIONS: Record<ProjectType, string> = {
  electoral: "Conquista del poder — votos, registros, participación ciudadana",
  gubernamental: "Ejercicio del poder — administración pública, políticas",
  legislativo: "Institucionalización del poder — normativa, cabildeo, representación",
  ciudadano: "Incidencia sobre el poder — sociedad civil, movilización social",
};

export const COLLABORATOR_ROLE_LABELS: Record<CollaboratorRole, string> = {
  owner: "Dueño del proyecto",
  "co-consultant": "Co-consultor",
  analyst: "Analista",
  client: "Cliente / Candidato",
};

export const COLLABORATOR_ROLE_PERMISSIONS: Record<CollaboratorRole, string[]> = {
  owner: ["read", "write", "manage-collaborators", "delete-project"],
  "co-consultant": ["read", "write"],
  analyst: ["read", "upload-documents"],
  client: ["read"],
};
