// app/moddulo/proyecto/[projectId]/exploracion/page.tsx
"use client";

import { CODIGO_HISTORIAL_NO_CONFIRMADO,
  decidirCierreDeFase,
  decidirReemplazoAnalisis,
  decidirResultadoGeneracionF2,
  decidirResultadoGuardado,
  esRespuestaVigente,
  urlTrasCierre,
  type RespuestaGuardado,
} from "@/lib/moddulo/guardadoHonesto";
import { leerRespuestaGuardado } from "@/lib/moddulo/leerRespuestaGuardado";
import { dimensionEditada, aFecha, elegirMapaParaCriterios } from "@/lib/moddulo/m1Aprobacion";
import { requiereConfirmacionM1, type EstadoParaImpactoM1 } from "@/lib/moddulo/impactoM1";
import { LIMITE_ABORTAR_S, MENSAJE_ESPERA_EXCEDIDA } from "@/lib/moddulo/esperaMotores";
import { estadoImpactoDesdePantalla, mensajeOrigenSinConfirmacionEnSelector, mensajeRechazoVincularCentinela, textoModalM1, textoModalPendiente, textoPrimerPasoVincular } from "@/lib/moddulo/textosModalM1";
import {
  ROTULO_CONFIANZA_IA,
  mensajeAreaMotores,
  mostrarAvisoSinGenerar,
  motoresGeneradosParaPantalla,
  zonaCentroMotores,
  motivoBloqueoEditarAnalisis,
  textoMotoresActualizados,
  avisoMotoresActualizadosVisible,
  ETIQUETA_REPORTE_VERSION_ANTERIOR,
  ACCION_REVISAR_MOTORES_NUEVOS,
  motivoBloqueoAccionesF2,
  textoBloqueoAccionesF2,
  indicadorProcesoMotores,
  TEXTO_CAUTELA_RECARGA,
  opcionesKebabM1,
  pieM1,
  puedeEditarMotores,
  avisoExitoNuevoAnalisisVisible,
  motivoNoCerrarF2,
  insigniaF2,
  textoBotonCierreApagado,
  motivoSinEditarMotores,
  puedeAprobarM1,
  reporteDelAnalisisAnterior,
  subtituloAreaMotores,
  textoExitoNuevoAnalisis,
  textoReporteAnterior,
  tooltipEditado,
  MAX_TEXTO_EDICION,
} from "@/lib/moddulo/pantallaM1";
import { useState, useEffect, useCallback, useRef } from "react";
import { borradorCabeEnCopia } from "@/lib/moddulo/borradorCopia";
import { crearControlRecarga, TEXTO_RECARGA_FALLIDA } from "@/lib/moddulo/controlRecarga";
import { suscribirProyectoActualizado } from "@/lib/moddulo/eventosProyecto";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import ModduloChat from "@/app/moddulo/components/ModduloChat";
import PhaseTransitionReview from "@/app/moddulo/components/PhaseTransitionReview";
import DVSView from "./components/DVSView";
import AjusteAnalista from "./components/AjusteAnalista";
import NotaAprobacionOrigen from "./components/NotaAprobacionOrigen";
import { notaOrigenDe, type NotaAprobacion } from "@/lib/centinela/pestel/notaAprobacion";
import SenalesGrupo from "./components/SenalesGrupo";
import MotoresSequentialView from "./components/MotoresSequentialView";
import M1Pie from "./components/M1Pie";
import ModalM1 from "./components/ModalM1";
import { decidirConfirmacionImport, decidirFranjaImport, decidirSondeo, avisoOrigenVencido, esCodigoOrigen, leerConfirmacionImport, urlAlCancelarImport, type AccionSondeo, type OrigenImport } from "@/lib/moddulo/sondeoCandado";
import { avisosDeOrigenParaModal, leerRazonesOrigen } from "@/lib/centinela/pestel/textosOrigen";
import { crearControlImportAuto } from "@/lib/moddulo/controlImportAuto";
import { debeEnviar } from "@/lib/moddulo/textosAcceso";
import { decidirAvisoXpcto, diffsXpctoDeProyecto } from "@/lib/moddulo/avisoXpcto";
import { decidirAvisoOrigen } from "@/lib/moddulo/avisoOrigen";
import type { ResultadoOrigen } from "@/lib/centinela/pestel/estadoOrigen";
import { AvisoOrigenPestel } from "./components/AvisoOrigenPestel";
import { PendientePestel } from "./components/PendientePestel";
import { decidirAvisoSalida, requiereAvisoSalida, textoModalSalida, urlConsultaSalida, TIEMPO_MAXIMO_SALIDA_MS, TEXTO_VERIFICANDO_SALIDA, type DecisionSalida, type RespuestaSalida } from "@/lib/moddulo/avisoSalida";
import { resolverVinculoPestel } from "@/lib/moddulo/resolverVinculoPestel";
import { BOTON_INVITACION_F1, debeInvitarCompletarF1, TEXTO_INVITACION_F1 } from "@/lib/moddulo/invitacionF1";
import { useM1Revision, type M1Revision } from "./useM1Revision";
import { useFocusTrap } from "@/app/hooks/useFocusTrap";
import { useEscapeKey } from "@/app/hooks/useEscapeKey";
import OrphanRecoveryView from "./components/OrphanRecoveryView";
import ReemplazarAnalisisModal, {
  type EliminadosModal,
  type ModoReemplazo,
  type VarianteReemplazo,
} from "./components/ReemplazarAnalisisModal";
import InfoTooltip from "@/app/components/ui/InfoTooltip";
import PhaseDownloadMenu from "@/app/components/moddulo/PhaseDownloadMenu";
import { formatF2Report, formatPestelAnalysis } from "@/lib/moddulo/reportFormatters";
import type {
  XPCTO,
  ProjectType,
  ChatMessage,
  PhaseId,
  ExplorationForm,
  VetoActor,
  DVSF2,
  MapaPESTEL,
  F2DimensionPESTEL,
  Territorio,
} from "@/types/moddulo.types";
import { PHASE_ORDER, emptyExplorationForm } from "@/types/moddulo.types";
import { evaluarCriteriosDVS, type CriterioDVS } from "@/lib/moddulo/dvs-criteria";
import type { ProjectForPropagation, PropagationDiff } from "@/lib/moddulo/phasePropagation";
import { ventanaDeDiferencia } from "@/lib/moddulo/ventanaDiferencia";
import {
  detectarTerritorioStale,
  extraerTerritorioEscalar,
  diffTerritorioEscalar,
  type TerritorioFieldDiff,
} from "@/lib/territorio/staleness";
import { buscarDistritoCandidatos, primerCandidatoTemporal, formatDistritoCabecera } from "@/lib/sefix/districtMatching";
import { resolverEstadoCve } from "@/lib/geo/estados";
import { abreviaturaEstado } from "@/lib/moddulo/abreviaturaEstado";
import { checkTerritoryMatch, compararTerritorios, explicarTerritorioApproximate, type TerritoryMatch } from "@/lib/moddulo/linkCompatibility";
import { isMexico } from "@/lib/centinela/pestel/utils/country";
import type { WebContextResult } from "@/lib/search/SearchProvider";

// ==========================================
// TIPOS SEFIX
// ==========================================

interface SefixResultados {
  estado: string;
  cargo: string;
  anio: number;
  totalVotos: number;
  lne: number;
  participacion: number;
  partidos: { partido: string; votos: number; porcentaje: number }[];
  fuente: string;
}

interface SefixPadron {
  estado: string;
  corte: string;
  listaNominal: number;
  listaNominalHombres?: number;
  listaNominalMujeres?: number;
  padronElectoral: number;
  padronHombres: number;
  padronMujeres: number;
  granularidadReal?: string;
  fuente: string;
}

type FedKey  = "diputados" | "senadores" | "presidencia";
type LocKey  = "gubernatura" | "dip_loc" | "ayun";
type ElecKey = FedKey | LocKey;
type SefixScope = "entidad" | "nacional";

interface SefixContrasteEntry { key: ElecKey; scope: SefixScope }

interface SefixEleccion {
  key: ElecKey;
  label: string;
  resultados: SefixResultados | null;
  granularity: string;
}

interface SefixData {
  estado: string;
  padronLabel: string;
  nivel: string;
  padron: SefixPadron | null;
  primary: SefixEleccion;
  contraste: SefixEleccion[];
}

const ELEC_LABELS: Record<ElecKey, string> = {
  diputados:   "Diputados Federales",
  senadores:   "Senadores",
  presidencia: "Presidencia",
  gubernatura: "Gubernatura",
  dip_loc:     "Diputados Locales",
  ayun:        "Ayuntamiento",
};

const CONTRASTE_BY_PRIMARY: Record<ElecKey, SefixContrasteEntry[]> = {
  diputados:   [{ key: "presidencia", scope: "nacional" }, { key: "senadores", scope: "entidad" }, { key: "gubernatura", scope: "entidad" }],
  senadores:   [{ key: "presidencia", scope: "nacional" }, { key: "diputados", scope: "entidad" }, { key: "gubernatura", scope: "entidad" }],
  presidencia: [{ key: "senadores", scope: "nacional" }, { key: "diputados", scope: "nacional" }],
  gubernatura: [{ key: "dip_loc", scope: "entidad" }, { key: "ayun", scope: "entidad" }, { key: "diputados", scope: "entidad" }],
  dip_loc:     [{ key: "gubernatura", scope: "entidad" }, { key: "ayun", scope: "entidad" }, { key: "diputados", scope: "entidad" }],
  ayun:        [{ key: "dip_loc", scope: "entidad" }, { key: "gubernatura", scope: "entidad" }],
};

function getPrimaryKey(tipo: string, nivel: string): ElecKey {
  if (tipo === "electoral") {
    if (nivel === "nacional") return "presidencia";
    if (nivel === "estatal") return "gubernatura";
    if (nivel === "municipal") return "ayun";
    // "distrito" es alias legacy de distrito_federal
    if (nivel === "distrito_federal" || nivel === "distrito") return "diputados";
    if (nivel === "distrito_local") return "dip_loc";
  }
  if (tipo === "gubernamental") return "gubernatura";
  if (tipo === "legislativo") {
    if (nivel === "estatal") return "senadores";
    if (nivel === "municipal" || nivel === "distrito_local") return "dip_loc";
  }
  return "diputados";
}

// ==========================================
// TIPOS LOCALES
// ==========================================

type PageMode = "active" | "completed" | "editing";

type PestlSection =
  | "politico"
  | "economico"
  | "social"
  | "tecnologico"
  | "ecologico"
  | "legal";

const PESTL_SECTIONS: { id: PestlSection; label: string; short: string; dimCode?: string }[] = [
  { id: "politico",    label: "Político",      short: "P",  dimCode: "P" },
  { id: "economico",   label: "Económico",     short: "E",  dimCode: "E" },
  { id: "social",      label: "Social",        short: "S",  dimCode: "S" },
  { id: "tecnologico", label: "Tecnológico",   short: "T",  dimCode: "T" },
  { id: "ecologico",   label: "Ecológico",     short: "Ec", dimCode: "Ec" },
  { id: "legal",       label: "Legal",         short: "L",  dimCode: "L" },
];

// ==========================================
// STALENESS DETECTION — F1 → F2 (la decisión del aviso vive en lib/moddulo/avisoXpcto.ts)
// ==========================================

// ==========================================
// PÁGINA PRINCIPAL
// ==========================================

export default function ExploracionPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params?.projectId as string;

  const [form, setForm] = useState<ExplorationForm>(emptyExplorationForm());
  const [editForm, setEditForm] = useState<ExplorationForm>(emptyExplorationForm());
  const [xpcto, setXpcto] = useState<XPCTO | null>(null);
  const [projectType, setProjectType] = useState<ProjectType>("electoral");
  const [activeSection, setActiveSection] = useState<PestlSection>("politico");
  const [mode, setMode] = useState<PageMode>("active");
  const [reportText, setReportText] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [isClosingPhase, setIsClosingPhase] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  // Antes, un fallo de red/servidor en "Guardar cambios" quedaba en
  // silencio: el botón volvía a su estado normal sin ninguna señal, y el
  // usuario asumía que su edición (ej. una pregunta nueva del PIP) se
  // había persistido cuando en realidad no. Ver docs de la investigación
  // de propagación PIP→tablero F3.
  const [saveError, setSaveError] = useState<string | null>(null);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [propagationWarning, setPropagationWarning] = useState<PhaseId[]>([]);
  const [mobileTab, setMobileTab] = useState<"chat" | "form">("chat");
  const [sefixData, setSefixData] = useState<SefixData | null>(null);
  const [webElectoralData, setWebElectoralData] = useState<WebContextResult | null>(null);
  const [webElectoralLoading, setWebElectoralLoading] = useState(false);

  // DVS y MapaPESTEL (C2, C3, C4)
  const [dvs, setDvs] = useState<DVSF2 | null>(null);
  const [generandoDVS, setGenerandoDVS] = useState(false);
  const [isExpressAnalyzing, setIsExpressAnalyzing] = useState(false);
  const [expressStartTime, setExpressStartTime] = useState<Date | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [expressError, setExpressError] = useState<string | null>(null);
  // Success notice of «Nuevo análisis»: stays until the user closes it or approves the new M1.
  const [avisoNuevoAnalisis, setAvisoNuevoAnalisis] = useState<string | null>(null);
  const [mapaPESTEL, setMapaPESTEL] = useState<MapaPESTEL | null>(null);
  // Mirror de mapaPESTEL en ref — permite leer el valor vigente dentro de
  // generarDraftDVS sin agregarlo a sus deps (se mantiene estable).
  const mapaPESTELRef = useRef<MapaPESTEL | null>(null);
  useEffect(() => { mapaPESTELRef.current = mapaPESTEL; }, [mapaPESTEL]);
  const [showReporte, setShowReporte] = useState(false);
  // Nuevo flujo de motores secuenciales (Iter 2+)
  const [draftDVS, setDraftDVS] = useState<DVSF2 | null>(null);
  const [motorAprobaciones, setMotorAprobaciones] = useState<{
    M2?: boolean; M3?: boolean; M4?: boolean; M5?: boolean;
  }>({});
  const [isGeneratingMotors, setIsGeneratingMotors] = useState(false);
  const [generandoMotoresDesde, setGenerandoMotoresDesde] = useState<number | null>(null);
  const [motorGenerationError, setMotorGenerationError] = useState<string | null>(null);
  // Distingue si la generación de M2-M5 en curso acompaña un M1 nuevo/reemplazado
  // ("full") o es solo una actualización de contraste sobre el mismo M1 ("partial")
  // — determina el texto del botón de reintento si falla.
  const [regenKind, setRegenKind] = useState<"full" | "partial">("full");
  const [dvsChecklist, setDvsChecklist] = useState<CriterioDVS[]>([]);
  const [xpctoStaleChanges, setXpctoStaleChanges] = useState<PropagationDiff[]>([]);
  // Ronda 13 (26-08-18) — propagación de cambios de territorio, Capa 2.
  // Independiente del staleness de XPCTO (banner separado) — mismo criterio
  // desacoplado de lib/territorio/staleness.ts. Solo aplica al M1 Express
  // (generate-m1-express.ts es el único punto real que consume territorio
  // para generar contenido — el M1 importado de Centinela PESTEL nunca
  // escribe este snapshot, así que este banner nunca aparece para esos
  // proyectos, sin necesidad de un caso especial).
  const [territorioStaleChanges, setTerritorioStaleChanges] = useState<TerritorioFieldDiff[]>([]);

  // Orphan recovery: Moddulo project was hard-deleted
  const [projectNotFound, setProjectNotFound] = useState(false);
  // F1 banner: phase proposito status for F2 landing warning
  const [phaseStatusF1, setPhaseStatusF1] = useState<string | null>(null);

  // A1 — Landing page: metadatos del proyecto
  const [showLanding, setShowLanding] = useState(true);
  const [projectName, setProjectName] = useState<string>("");
  const [projectColor, setProjectColor] = useState<string>("#026988");
  const [projectTerritory, setProjectTerritory] = useState<Territorio | null>(null);
  const esMexico = isMexico(projectTerritory?.pais);

  // A7 — rastrear si el usuario eligió la vía PESTEL desde el chat
  const [pestlVia, setPestlVia] = useState<"pestel" | null>(null);
  // ID del proyecto PESTEL vinculado (si ya exportó desde Centinela)
  const [pestProjectId, setPestProjectId] = useState<string | null>(null);
  // T5: proyecto PESTEL EN PREPARACIÓN (vínculo pendiente: aún sin análisis importado). Distinto de `pestProjectId`,
  // que solo existe con un análisis importado; la pantalla de «vinculado» se sigue leyendo de `pestProjectId`.
  const [pestPendienteId, setPestPendienteId] = useState<string | null>(null);
  const [pendienteArchivado, setPendienteArchivado] = useState(false);
  const [pendienteHuerfano, setPendienteHuerfano] = useState(false);
  // Destino de «Regresar a PESTEL»: el proyecto con análisis importado o, si no, el pendiente (si todavía existe).
  const pestDestinoId = pestProjectId ?? (pestPendienteId && !pendienteHuerfano ? pestPendienteId : null);
  const [showCancelPendiente, setShowCancelPendiente] = useState(false);
  const [cancelPendienteError, setCancelPendienteError] = useState<string | null>(null);
  const [isCancelandoPendiente, setIsCancelandoPendiente] = useState(false);
  // ID del análisis PESTEL vinculado (para resolver pestProjectId cuando falta)
  const [pestAnalysisId, setPestAnalysisId] = useState<string | null>(null);
  // currentStage del proyecto PESTEL — always fetched fresh, never cached
  const [pestCurrentStage, setPestCurrentStage] = useState<number | null>(null);
  const [pestStageLoading, setPestStageLoading] = useState(false);
  // Guarda el pestAnalysisId previo a desvincular — habilita el botón
  // "Vincular de nuevo" (deshacer) sin tener que pasar por el picker.
  const [lastUnlinkedPestAnalysisId, setLastUnlinkedPestAnalysisId] = useState<string | null>(null);
  // Conflicto detectado por import-pestel (409): mapaPESTEL existente viene
  // de una fuente distinta. Se resuelve con confirmación explícita del
  // usuario antes de reintentar con confirmReplace: true.
  const [pendingReplaceConfirm, setPendingReplaceConfirm] = useState<{ pestAnalysisId: string; source: "relink" | "sync"; lineas?: string[]; huella: string | null; aviso: string | null; motivo?: "analisis_cambio"; origen?: OrigenImport } | null>(null);
  // T4: ¿el análisis de Centinela que se importó sigue al día? (se verifica al montar y tras cada import exitoso)
  const [origenPestel, setOrigenPestel] = useState<ResultadoOrigen | null>(null);
  // T7 C3: nota de aprobación que el analista dejó en Centinela al importar (v2) y versión de la huella de la importación.
  const [notaOrigen, setNotaOrigen] = useState<{ v: number | null; nota: NotaAprobacion | null } | null>(null);
  const aplicarNotaOrigen = (ls: Parameters<typeof notaOrigenDe>[0]) => setNotaOrigen(notaOrigenDe(ls));
  const [origenRefresco, setOrigenRefresco] = useState(0);
  const [isConfirmingReplace, setIsConfirmingReplace] = useState(false);
  const [errorReplace, setErrorReplace] = useState<string | null>(null);
  // T5b: franja de error del import que NO pide confirmación (automático por la URL y «Vincular de nuevo»), y la guarda
  // del efecto C7 (un solo vuelo; un id que falló no se reintenta solo; tras «Cerrar» el efecto calla para ese id).
  const [errorImport, setErrorImport] = useState<{ mensaje: string; reintentable: boolean; pestAnalysisId: string; fuente: "sync" | "relink" } | null>(null);
  const [importando, setImportando] = useState(false);
  const controlImportRef = useRef(crearControlImportAuto());
  // The failed import left the result unknown: the modal must not also promise «tu análisis actual se conserva».
  const [errorReplaceAmbiguo, setErrorReplaceAmbiguo] = useState(false);

  // Máquina de estados del header (C2)
  const headerState: "en_progreso" | "lista" | "editando" =
    mode === "editing" ? "editando" :
    dvs !== null ? "lista" :
    "en_progreso";

  // C7 — Abrir PESTEL con pre-llenado completo
  function handleAbrirPESTEL() {
    setPestlVia("pestel");
    const meses = calcularMesesAlHito(xpcto?.tiempo?.fechaLimite);

    const params: Record<string, string> = {
      moddulo_project_id: projectId,
      tipo: projectType ?? "",
      horizonte: String(meses),
      nombre: projectName,
      color: projectColor,
    };

    // El territorio NO viaja en la URL (perdía cve_distrito y las listas plurales): el wizard de PESTEL lo
    // pide por id a GET /api/territorio/origen con `moddulo_project_id` (Paso 4b, 26-09-26).

    router.push(`/centinela/pestel/nuevo?${new URLSearchParams(params).toString()}`);
  }

  // Aplica un GET del proyecto al estado de la página. `modo: "montaje"` es el cuerpo de siempre (movimiento puro del efecto de
  // abajo, mismas llamadas en el mismo orden: lo fija una prueba contra el cuerpo de f23fc0d). `modo: "recarga"` (tras «Volver a
  // esta versión» del panel «Historial», C4c-2b) limpia lo que el servidor borró, NO toca lo escrito en pantalla (formulario,
  // nombre, color, landing, XPCTO) y descarta lo que llegue tarde (`vigente()`). La clasificación de cada `set*` está en
  // `lib/moddulo/clasificacionAplicarProyecto.ts`. Se llama SIEMPRE por `aplicarProyectoRef.current` (cierre del último render).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function aplicarProyecto(data: any, modo: "montaje" | "recarga", vigente: () => boolean = () => true) {
    if (!data?.project) return;
    const p = data.project;
    const montaje = modo === "montaje";
    // [recarga-inicio] Solo tras «Volver a esta versión»: el servidor ya cambió o BORRÓ estas partes, así que se limpian
    // antes de aplicar lo que haya (el cuerpo de abajo solo sabe asignar lo que existe, nunca borrar). Nada de esto corre
    // al montar (clasificación en `lib/moddulo/clasificacionAplicarProyecto.ts`, con prueba que la exige completa).
    if (!montaje) {
      setDraftDVS(null);
      setMotorAprobaciones({});
      setMapaPESTEL(null);
      setOrigenPestel(null);
      setTerritorioStaleChanges([]);
      setPestAnalysisId(null);
      setPestProjectId(null);
      setPestPendienteId(null);
      setPendienteArchivado(false);
      setPendienteHuerfano(false);
      setPestCurrentStage(null);
      setLastUnlinkedPestAnalysisId(null);
      setPestlVia(null);
      m1.descartarBorradores();
    }
    // [recarga-fin]
    if (montaje) setProjectType(p.type ?? "electoral");
    if (montaje) setProjectName(p.name ?? "");
    if (montaje) setProjectColor(p.color ?? "#026988");
    if (montaje && p.territorio) setProjectTerritory(p.territorio);

    if (montaje && p.xpcto) setXpcto(p.xpcto);

    const phaseData = p.phases?.exploracion?.data;
    if (montaje && phaseData && Object.keys(phaseData).length > 0) {
      const loaded = mergePhaseData(emptyExplorationForm(), phaseData);
      setForm(loaded);
      setEditForm(loaded);
    }

    const phaseStatus = p.phases?.exploracion?.status;
    if (montaje && phaseStatus === "completed") setMode("completed");

    const savedReport = p.phases?.exploracion?.reportText;
    if (montaje && savedReport) setReportText(savedReport);

    // Read mapaPESTEL first — needed to decide showReporte default
    const savedLinkedSource = p.phases?.exploracion?.linkedSource;
    const savedMapa = savedLinkedSource?.payload;
    aplicarNotaOrigen(savedLinkedSource);

    // Cargar DVS si existe
    const savedDvs = p.phases?.exploracion?.dvs;
    if (savedDvs) {
      setDvs(savedDvs as DVSF2);
      if (montaje) setShowLanding(false);
      // If mapaPESTEL exists, Estado B is the default view (motors first).
      // Without mapaPESTEL, auto-show DVSView (legacy flow).
      if (montaje && !savedMapa) {
        setShowReporte(true);
      }
    }

    // Cargar draftDVS y motorAprobaciones (nuevo flujo de motores)
    // Descartar draftDVS si M5 está vacío: estado inválido, forzar regeneración completa
    const savedDraftDVS = p.phases?.exploracion?.draftDVS as Record<string, unknown> | undefined;
    const draftHei = savedDraftDVS?.hei as Record<string, unknown> | undefined;
    const draftM5Valid = !!(draftHei?.tensionCentral || draftHei?.contexto || (Array.isArray(savedDraftDVS?.pip) && (savedDraftDVS.pip as unknown[]).length > 0));
    if (savedDraftDVS && draftM5Valid) {
      setDraftDVS(savedDraftDVS as unknown as DVSF2);
    }
    // M1 review state (edits, approval, fingerprint): computed by the server.
    m1.aplicarGet(data);
    const savedMotorAprobaciones = p.phases?.exploracion?.motorAprobaciones;
    if (savedMotorAprobaciones) setMotorAprobaciones(
      savedMotorAprobaciones as { M2?: boolean; M3?: boolean; M4?: boolean; M5?: boolean }
    );

    if (savedMapa) setMapaPESTEL(savedMapa as MapaPESTEL);

    // Detect F1→F2 staleness: compare XPCTO used at generation vs. current.
    // Applies regardless of M1 origin (express or Centinela PESTEL) — both
    // paths capture xpctoSnapshotAtGeneration since the snapshot/redirect fix.
    // Vía el motor genérico de propagación (lib/moddulo/phasePropagation.ts).
    setXpctoStaleChanges(diffsXpctoDeProyecto(p));

    // Ronda 13 (26-08-18) — propagación de cambios de territorio,
    // independiente del staleness de XPCTO de arriba. Solo evaluable
    // para M1 Express (único que escribe territorioSnapshotAtGeneration
    // — ver comentario en el useState).
    if (p.territorio) {
      const territorioSnapshotRaw = p.phases?.exploracion?.territorioSnapshotAtGeneration as string | undefined;
      const territorioStale = detectarTerritorioStale(territorioSnapshotRaw, p.territorio, extraerTerritorioEscalar);
      if (territorioStale.evaluable && territorioStale.cambio && territorioStale.anterior) {
        setTerritorioStaleChanges(diffTerritorioEscalar(territorioStale.anterior, territorioStale.actual));
      }
    }

    // Cargar referencia al proyecto PESTEL vinculado — kind "T22" es el
    // único que representa un vínculo real de Centinela (express también
    // puebla linkedSource, pero su sourceId es el propio proyecto Moddulo).
    // T5: el estado del vínculo sale de un resolver puro (vinculado / pendiente / sin PESTEL).
    const vinculoInicial = resolverVinculoPestel({ linkedSource: savedLinkedSource, backlinkId: null });
    const savedPestProjectId = vinculoInicial.estado === "vinculado" ? vinculoInicial.pestProjectId ?? undefined : undefined;
    const savedPestAnalysisId = savedLinkedSource?.sourceAnalysisId;
    const savedLastUnlinked = p.phases?.exploracion?.lastUnlinkedLinkedSource?.sourceAnalysisId;
    if (savedLastUnlinked) setLastUnlinkedPestAnalysisId(savedLastUnlinked as string);
    if (savedPestAnalysisId) setPestAnalysisId(savedPestAnalysisId as string);
    if (savedPestProjectId) {
      setPestProjectId(savedPestProjectId as string);
      setPestlVia("pestel");
      // Happy path: fetch fresh currentStage — never use a cached value
      setPestStageLoading(true);
      // T4: la MISMA llamada trae además si el análisis importado sigue al día (`origen`); solo se pide con un
      // análisis importado. Sin esos parámetros la ruta responde como siempre.
      const verificarOrigenQs = savedPestAnalysisId ? `&moddulo_project_id=${projectId}&verificar=1` : "";
      fetch(`/api/moddulo/f2/find-linked-pestel?pestel_project_id=${savedPestProjectId}${verificarOrigenQs}`)
        .then((r) => r.ok ? r.json() : null)
        .then((data: { found: boolean; currentStage?: number; origen?: ResultadoOrigen } | null) => {
          if (!vigente()) return;
          if (data?.found) setPestCurrentStage(data.currentStage ?? 3);
          if (data?.origen) setOrigenPestel(data.origen);
        })
        .catch(() => { /* non-fatal — button falls back to /datos */ })
        .finally(() => { if (vigente()) setPestStageLoading(false); });
    } else if (vinculoInicial.estado === "pendiente") {
      // T5: forma antigua del pendiente (T22 sin análisis: la ventana N6 o `createProject` sin análisis). El id sale
      // del `linkedSource`; se pide la etapa y si el proyecto de Centinela sigue existiendo (found:false = ya no).
      setPestPendienteId(vinculoInicial.pestPendienteId);
      setPestlVia("pestel");
      setPestStageLoading(true);
      fetch(`/api/moddulo/f2/find-linked-pestel?pestel_project_id=${vinculoInicial.pestPendienteId}`)
        .then((r) => r.ok ? r.json() : null)
        .then((data: { found: boolean; currentStage?: number; archivado?: boolean } | null) => {
          if (!vigente()) return;
          if (data && !data.found) setPendienteHuerfano(true);
          if (data?.found) { setPestCurrentStage(data.currentStage ?? 3); setPendienteArchivado(!!data.archivado); }
        })
        .catch(() => { /* non-fatal — sin etapa, el enlace va a /datos */ })
        .finally(() => { if (vigente()) setPestStageLoading(false); });
    } else if (savedPestAnalysisId) {
      // Proyecto vinculado antes de que se guardara pestProjectId
      setPestlVia("pestel");
    } else {
      // T5: sin análisis de Centinela importado (ningún vínculo, o un M1 express con o sin mapa): ¿hay un proyecto
      // PESTEL en preparación? El pendiente vive solo en el back-link; esta consulta es de solo lectura.
      if (savedMapa) setPestlVia("pestel");
      setPestStageLoading(true);
      fetch(`/api/moddulo/f2/find-linked-pestel?moddulo_project_id=${projectId}`)
        .then((r) => r.ok ? r.json() : null)
        .then((data: { found: boolean; sourceId?: string; currentStage?: number; archivado?: boolean } | null) => {
          if (!vigente()) return;
          if (data?.found && data.sourceId) {
            const v = resolverVinculoPestel({ linkedSource: savedLinkedSource, backlinkId: data.sourceId });
            setPestPendienteId(v.pestPendienteId);
            setPestlVia("pestel");
            setPestCurrentStage(data.currentStage ?? 3);
            setPendienteArchivado(!!data.archivado);
          }
        })
        .catch(() => { /* non-fatal */ })
        .finally(() => { if (vigente()) setPestStageLoading(false); });
    }

    // A1 — Ocultar landing si ya inició la fase
    if (montaje && (p.phases?.exploracion?.started || phaseStatus === "completed")) {
      setShowLanding(false);
    }

    // Track F1 status for the F2 landing banner
    const f1Status = p.phases?.proposito?.status as string | undefined;
    if (montaje && f1Status) setPhaseStatusF1(f1Status);
    // Tras «Volver»: la pantalla sale de la vista de edición/reporte igual que al reabrir el M1 (el M1 queda sin aprobar).
    if (!montaje) alReabrirRef.current();
  }
  const aplicarProyectoRef = useRef(aplicarProyecto);
  // Mismo patrón de la página para refs de «último render» (`alReabrirRef`, `refrescarM1Ref`): efecto sin dependencias, declarado
  // ANTES del efecto de montaje para que este vea ya el cierre del primer render (React corre los efectos en orden de declaración).
  useEffect(() => { aplicarProyectoRef.current = aplicarProyecto; });

  // Cargar proyecto al montar
  useEffect(() => {
    if (!projectId) return;
    fetch(`/api/moddulo/projects/${projectId}`, { credentials: "include" })
      .then(async (r) => {
        if (!r.ok) {
          if (r.status === 404) {
            setProjectNotFound(true);
          } else {
            console.error(`[exploracion] API error ${r.status}:`, await r.text());
          }
          return null;
        }
        return r.json();
      })
      .then((data) => aplicarProyectoRef.current(data, "montaje"))
      .catch((err) => console.error("[exploracion] fetch error:", err))
      .finally(() => setIsLoaded(true));
  }, [projectId]);

  // C4c-2b — tras «Volver a esta versión» (el panel «Historial» vive en el layout y AVISA con un evento) se vuelve a leer el
  // proyecto y se aplica en modo «recarga» con la MISMA función del montaje. Solo la última recarga aplica: lo que llegue tarde
  // (el GET o el `find-linked-pestel` de una recarga anterior) o después de desmontar se descarta.
  useEffect(() => {
    if (!projectId) return;
    const control = crearControlRecarga();
    const desuscribir = suscribirProyectoActualizado(projectId, () => {
      const id = control.iniciar();
      const vigente = () => control.esVigente(id);
      fetch(`/api/moddulo/projects/${projectId}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!vigente()) return;
          if (data?.project) aplicarProyectoRef.current(data, "recarga", vigente);
          else setSaveError(TEXTO_RECARGA_FALLIDA);
        })
        .catch(() => {
          if (vigente()) setSaveError(TEXTO_RECARGA_FALLIDA);
        });
    });
    return () => {
      control.invalidar();
      desuscribir();
    };
  }, [projectId]);

  // Helper compartido: importa/re-sincroniza un análisis de Centinela PESTEL.
  // Usado por el efecto C7 (automático, al regresar con ?pest_analysis_id=),
  // "Vincular de nuevo ↺" (handleRelinkPestel), y la confirmación de
  // reemplazo (handleConfirmReplace) — un solo lugar para el manejo de
  // éxito/conflicto en vez de triplicar la lógica.
  //
  // Devuelve { ok: true } en éxito (incluye el idempotente), o
  // { ok: false, conflict: boolean } — conflict: true significa que el
  // backend rechazó con 409 porque mapaPESTEL viene de otra fuente; el
  // llamador decide si ofrece confirmación (confirmReplace: true) o no.
  const importPestel = useCallback(
    async (pestAnalysisId: string, confirmacion: { huella: string | null; huellaOrigen?: string | null } | null = null): Promise<{ ok: boolean; conflict: boolean; confirmar?: { lineas?: string[]; huella: string | null; aviso: string | null; motivo?: "analisis_cambio"; origen?: OrigenImport }; fallo?: { resp: RespuestaGuardado; datos: Record<string, unknown> } }> => {
      try {
        const r = await fetch("/api/moddulo/f2/import-pestel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          // ONE confirmation (paso 4): the same request that confirms the replacement of another source also
          // carries the fingerprint of what the user saw (`confirmReplace` stays for the server's own check).
          body: JSON.stringify({
            projectId, pestAnalysisId,
            // T7 C2: la misma petición confirma también el gate de origen; `huellaOrigen` es el valor OPACO que devolvió
            // el servidor (el cliente no calcula huellas). Sin él, el servidor responde «vencida» y se muestra lo nuevo.
            ...(confirmacion ? { confirmReplace: true, confirmar: true, confirmarOrigen: true, ...(confirmacion.huella ? { huella: confirmacion.huella } : {}), ...(confirmacion.huellaOrigen ? { huellaOrigen: confirmacion.huellaOrigen } : {}) } : {}),
          }),
        });
        if (r.status === 409) {
          // F2 closed is not a source conflict: it must not offer «confirm replace».
          const cuerpo = (await r.json().catch(() => ({}))) as { error?: string; lineas?: unknown; huella?: unknown; motivo?: unknown; razones?: unknown; razonesOrigen?: unknown; huellaOrigen?: unknown };
          if (cuerpo.error === "fase_cerrada") {
            // T5b: el texto lo muestra la franja (o el modal); ya no se reutiliza el panel «Análisis no completado».
            return { ok: false, conflict: false, fallo: { resp: { tipo: "respuesta", ok: false, status: 409, codigo: "fase_cerrada" }, datos: cuerpo as Record<string, unknown> } };
          }
          // `conflict` (another source), `reemplazo_requiere_confirmacion` and `reemplazo_huella_vencida` are
          // all «ask the user once, with the server's lines and fingerprint».
          // T7 C2: el gate de origen (`origen_requiere_confirmacion` / `origen_huella_vencida`) se pregunta igual, una vez.
          if (cuerpo.error === "conflict" || cuerpo.error === "reemplazo_requiere_confirmacion" || cuerpo.error === "reemplazo_huella_vencida" || esCodigoOrigen(cuerpo.error)) {
            const c = leerConfirmacionImport(cuerpo as Record<string, unknown>);
            return {
              ok: false,
              conflict: true,
              confirmar: {
                lineas: c.lineas,
                huella: c.huella,
                ...(c.origen ? { origen: c.origen } : {}),
                aviso: cuerpo.error === "reemplazo_huella_vencida" ? "El estado del análisis cambió. No se importó nada: revisa lo que se perderá y confirma de nuevo."
                  : cuerpo.error === "origen_huella_vencida" ? avisoOrigenVencido(c.origen)
                  : null,
                // T4: el MISMO análisis, con contenido distinto (la pantalla lo dice con su propio texto).
                ...(cuerpo.motivo === "analisis_cambio" ? { motivo: "analisis_cambio" as const } : {}),
              },
            };
          }
          return { ok: false, conflict: false, fallo: { resp: { tipo: "respuesta", ok: false, status: 409, codigo: cuerpo.error }, datos: cuerpo as Record<string, unknown> } };
        }
        if (!r.ok) {
          const cuerpo = (await r.json().catch(() => ({}))) as Record<string, unknown>;
          return { ok: false, conflict: false, fallo: { resp: { tipo: "respuesta", ok: false, status: r.status, codigo: typeof cuerpo.error === "string" ? cuerpo.error : undefined }, datos: cuerpo } };
        }

        const data = await r.json();
        // T4: «idempotente» = el servidor no escribió nada (el análisis no cambió). Solo se limpia el parámetro de la
        // URL: reiniciar aprobaciones de motores o releer el M1 describiría un cambio que no ocurrió.
        const linkedSource = data.linkedSource as { sourceId?: string; kind?: string; sourceAnalysisId?: string; payload?: MapaPESTEL; huellaFuente?: { v?: unknown }; aprobacionOrigen?: unknown } | undefined;
        if (linkedSource?.payload) setMapaPESTEL(linkedSource.payload);
        if (linkedSource?.payload) aplicarNotaOrigen(linkedSource);
        if (linkedSource?.sourceId) {
          setPestProjectId(linkedSource.sourceId);
          setPestlVia("pestel");
        }
        setPestAnalysisId(pestAnalysisId);
        // T5: con un análisis importado ya no hay un vínculo pendiente.
        setPestPendienteId(null);
        setPendienteHuerfano(false);
        setPendienteArchivado(false);
        if (data.idempotente === true) {
          if (window.location.search.includes("pest_analysis_id")) {
            const url = new URL(window.location.href);
            url.searchParams.delete("pest_analysis_id");
            router.replace(url.pathname + url.search, { scroll: false });
          }
          return { ok: true, conflict: false };
        }
        // M1 pudo haberse refrescado (análisis renovado, restaurado, o
        // reemplazando un express) — M2-M5 aprobados contra el M1 anterior
        // quedarían obsoletos. Since 3b nothing regenerates the motors here: the imported M1 is a
        // draft until the user approves it (the state comes back from the server).
        setRegenKind("full");
        setMotorAprobaciones({});
        setXpctoStaleChanges([]);
        setTerritorioStaleChanges([]);
        setLastUnlinkedPestAnalysisId(null);
        void refrescarM1Ref.current();
        // T4: tras importar hay que volver a verificar el origen (si no, quedaría el aviso de antes).
        setOrigenRefresco((n) => n + 1);

        // Limpia el query param — evita que el efecto C7 vuelva a disparar
        // este mismo import (aunque sea idempotente) en visitas futuras.
        if (window.location.search.includes("pest_analysis_id")) {
          const url = new URL(window.location.href);
          url.searchParams.delete("pest_analysis_id");
          router.replace(url.pathname + url.search, { scroll: false });
        }
        return { ok: true, conflict: false };
      } catch {
        // A lost response or an unreadable body: whether the server imported is unknown.
        return { ok: false, conflict: false, fallo: { resp: { tipo: "error_red" }, datos: {} } };
      }
    },
    [projectId, router]
  );

  // T5b — Un intento del import automático (efecto C7 y «Reintentar» de la franja). Un conflicto abre el modal de
  // confirmación; cualquier otro fallo va a la franja de error (antes se descartaba en silencio); un éxito la limpia.
  const lanzarImportAuto = useCallback(async (pestId: string) => {
    const control = controlImportRef.current;
    if (!control.comenzar()) return;
    setImportando(true);
    setErrorImport(null);
    try {
      const result = await importPestel(pestId);
      if (!result.ok && result.conflict) {
        control.terminar(pestId, false); // el modal decide; el efecto no vuelve a abrirlo
        setPendingReplaceConfirm({ pestAnalysisId: pestId, source: "sync", huella: null, aviso: null, ...result.confirmar });
        return;
      }
      if (!result.ok && result.fallo) {
        control.terminar(pestId, false);
        setErrorImport({ ...decidirFranjaImport(result.fallo.resp, result.fallo.datos), pestAnalysisId: pestId, fuente: "sync" });
        return;
      }
      control.terminar(pestId, result.ok);
    } finally {
      setImportando(false);
    }
  }, [importPestel]);

  // C7 — Auto-import PESTEL al regresar con pest_analysis_id en URL.
  // Se re-dispara cuando el pestId de la URL difiere del ya importado —
  // cubre el caso de regreso tras regenerar el análisis en Centinela
  // (mismo proyecto PESTEL vinculado, análisis renovado). Si el backend
  // responde 409 (mapaPESTEL de otra fuente — p.ej. reemplazando un express
  // tras "Analizar con PESTEL"), pide confirmación explícita en vez de
  // sobrescribir o ignorar en silencio.
  useEffect(() => {
    if (!isLoaded || !projectId) return;
    const urlParams = new URLSearchParams(window.location.search);
    const pestId = urlParams.get("pest_analysis_id");
    if (!pestId) return;
    // T4: ya NO se salta cuando es el mismo análisis: puede haber cambiado en Centinela (el servidor responde 200
    // idempotente si no cambió, o pide la confirmación H15 si cambió). Un import exitoso o cancelado quita el parámetro.

    // T5b: la guarda decide (sin id, con un vuelo en curso o con este id ya fallido/cerrado el efecto calla).
    if (!controlImportRef.current.puedeDispararAuto(pestId)) return;
    void lanzarImportAuto(pestId);
  }, [isLoaded, projectId, mapaPESTEL, pestAnalysisId, lanzarImportAuto]);

  // T4 — Tras un import exitoso se vuelve a verificar el origen (la carga inicial ya lo trajo con la llamada de
  // `currentStage`). Un fallo de red o de lectura no afirma nada: sin aviso.
  useEffect(() => {
    if (origenRefresco === 0 || !projectId || !pestProjectId) return;
    let cancelado = false;
    fetch(`/api/moddulo/f2/find-linked-pestel?pestel_project_id=${pestProjectId}&moddulo_project_id=${projectId}&verificar=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { origen?: ResultadoOrigen } | null) => { if (!cancelado) setOrigenPestel(d?.origen ?? null); })
      .catch(() => { if (!cancelado) setOrigenPestel(null); });
    return () => { cancelado = true; };
  }, [origenRefresco, projectId, pestProjectId]);

  // C7b — Resolver pestProjectId cuando existe pestAnalysisId pero no pestProjectId.
  // Si M1 ya existe, usa analysis-meta (solo lectura) para evitar sobreescribir mapaPESTEL.
  // Si M1 no existe, la importación anterior no se completó — relanzar import completo.
  useEffect(() => {
    if (!isLoaded || !projectId || pestProjectId || !pestAnalysisId) return;

    if (mapaPESTEL) {
      fetch(`/api/centinela/pestel/analysis-meta?analysis_id=${pestAnalysisId}`)
        .then((r) => r.ok ? r.json() : null)
        .then((data: { pestelProjectId?: string } | null) => {
          if (data?.pestelProjectId) setPestProjectId(data.pestelProjectId);
        })
        .catch((err) => console.error("[C7b] analysis-meta falló para pestAnalysisId:", pestAnalysisId, err));
    } else {
      fetch("/api/moddulo/f2/import-pestel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ projectId, pestAnalysisId }),
      })
        .then(async (r) => {
          // C4c-0b: the history could not be registered (409 or 500): say it instead of dropping it silently.
          if (!r.ok) {
            const fallo = (await r.clone().json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
            if (fallo.error === CODIGO_HISTORIAL_NO_CONFIRMADO) {
              const franja = decidirFranjaImport({ tipo: "respuesta", ok: false, status: r.status, codigo: fallo.error }, fallo);
              setErrorImport({ ...franja, pestAnalysisId, fuente: "sync" });
              return;
            }
          }
          if (r.status === 409) {
            // The H15 lock: something exists that this import would replace. Ask once (same modal as C7).
            const cuerpo = (await r.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
            if (cuerpo.error === "reemplazo_requiere_confirmacion" || cuerpo.error === "reemplazo_huella_vencida" || cuerpo.error === "conflict" || esCodigoOrigen(cuerpo.error)) {
              const c = leerConfirmacionImport(cuerpo);
              setPendingReplaceConfirm({ pestAnalysisId, source: "sync", lineas: c.lineas, huella: c.huella, aviso: null, ...(c.origen ? { origen: c.origen } : {}) });
            }
            return;
          }
          if (!r.ok) return;
          const data = await r.json();
          const linkedSource = data.linkedSource as { sourceId?: string; kind?: string; sourceAnalysisId?: string; payload?: MapaPESTEL; huellaFuente?: { v?: unknown }; aprobacionOrigen?: unknown } | undefined;
          if (linkedSource?.sourceId) setPestProjectId(linkedSource.sourceId);
          if (linkedSource?.payload) setMapaPESTEL(linkedSource.payload);
          if (linkedSource?.payload) aplicarNotaOrigen(linkedSource);
          void refrescarM1Ref.current();
        })
        .catch((err) => console.error("[C7b] import-pestel falló para pestAnalysisId:", pestAnalysisId, err));
    }
  }, [isLoaded, projectId, pestAnalysisId, pestProjectId, mapaPESTEL]);

  // Cargar datos Sefix (solo México)
  useEffect(() => {
    if (!isLoaded || !["electoral", "gubernamental", "legislativo"].includes(projectType)) return;
    if (!esMexico) return;
    const estadoSefix = projectTerritory?.estado ?? (xpcto ? detectEstadoFromXpcto(xpcto) : null);
    if (!estadoSefix) return;

    const fetchSefix = async () => {
      try {
        const tipo = projectType ?? "electoral";
        const nivel = projectTerritory?.nivel ?? "estatal";
        const primaryKey = getPrimaryKey(tipo, nivel);
        const primaryScope: SefixScope = primaryKey === "presidencia" ? "nacional" : "entidad";
        const contrasteEntries = CONTRASTE_BY_PRIMARY[primaryKey];

        const padronParams = new URLSearchParams({ estado: estadoSefix });
        if (projectTerritory) {
          const niv = projectTerritory.nivel;
          if (niv === "distrito_federal" || niv === "distrito") {
            const cve = parseCveDistritoFed(projectTerritory);
            if (cve) padronParams.set("cveDistrito", cve);
          } else if (niv === "distrito_local") {
            if (projectTerritory.cve_distrito) {
              padronParams.set("cabeceraLocal", projectTerritory.cve_distrito);
            }
          } else if (niv === "municipal" && projectTerritory.municipio) {
            padronParams.set("municipioNombre", projectTerritory.municipio.toUpperCase());
          }
        }

        const [padR, primaryResult, ...contrasteResults] = await Promise.allSettled([
          fetch("/api/sefix/padron?" + padronParams, { credentials: "include" })
            .then(r => r.ok ? r.json() : null),
          fetchSefixEleccion(estadoSefix, primaryKey, true, primaryScope, projectTerritory),
          ...contrasteEntries.map(({ key, scope }) =>
            fetchSefixEleccion(estadoSefix, key, false, scope, projectTerritory)
          ),
        ]);

        const padJson = padR.status === "fulfilled" ? padR.value : null;
        const primary = primaryResult.status === "fulfilled"
          ? primaryResult.value
          : { key: primaryKey, label: ELEC_LABELS[primaryKey], resultados: null, granularity: "" };
        const contraste = contrasteResults.map((r, i) =>
          r.status === "fulfilled"
            ? r.value
            : { key: contrasteEntries[i].key, label: ELEC_LABELS[contrasteEntries[i].key], resultados: null, granularity: "" }
        );

        setSefixData({
          estado: estadoSefix,
          padronLabel: buildPadronLabel(projectTerritory ?? null, estadoSefix),
          nivel: projectTerritory?.nivel ?? "estatal",
          padron: padJson?.padron ?? null,
          primary,
          contraste,
        });
      } catch { /* no-op */ }
    };
    fetchSefix();
  }, [isLoaded, xpcto, projectType, projectTerritory, esMexico]);

  // Cargar contexto electoral web (proyectos no-México)
  useEffect(() => {
    if (esMexico) return;
    if (!isLoaded || !["electoral", "gubernamental", "legislativo"].includes(projectType)) return;
    if (!projectTerritory) return;
    setWebElectoralLoading(true);
    fetch("/api/moddulo/f2/web-context", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo: "electoral", territorio: projectTerritory }),
    })
      .then((r) => (r.ok ? (r.json() as Promise<WebContextResult>) : null))
      .then((data) => setWebElectoralData(data))
      .catch(() => setWebElectoralData(null))
      .finally(() => setWebElectoralLoading(false));
  }, [isLoaded, esMexico, projectType, projectTerritory]);

  // Auto-guardar (solo en modo activo, después de cargar)
  const autoSave = useCallback(async (formData: ExplorationForm) => {
    if (!projectId) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/moddulo/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phaseData: { phaseId: "exploracion", data: formData } }),
      });
      if (res.ok) {
        setLastSaved(new Date());
        setSaveError(null);
      } else {
        // H-M5 (26-10-07): never show "saved" for a failed write.
        setSaveError("No se pudo guardar el autoguardado. Tus cambios siguen en pantalla.");
      }
    } catch {
      setSaveError("Error de conexión al autoguardar. Tus cambios siguen en pantalla.");
    } finally {
      setIsSaving(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!isLoaded || mode !== "active") return;
    const timer = setTimeout(() => autoSave(form), 1500);
    return () => clearTimeout(timer);
  }, [form, autoSave, isLoaded, mode]);

  // Contador de segundos para el estado de carga express
  useEffect(() => {
    if (!isExpressAnalyzing || !expressStartTime) {
      setElapsedSeconds(0);
      return;
    }
    const id = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - expressStartTime.getTime()) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [isExpressAnalyzing, expressStartTime]);

  // NOTE (M1 review, commit 3b): the automatic generation of M2–M5 when the map changes was
  // removed. M2–M5 are generated ONLY after the user approves M1 (useM1Revision.aprobar) or on
  // "Reintentar generación"; an imported or regenerated M1 stays a draft until it is approved.

  // Datos planos del formulario para el chat
  const currentFormData: Record<string, unknown> = {
    activeSection,
    "pestl.politico.contexto": form.pestl.politico.contexto,
    "pestl.politico.actoresClave": form.pestl.politico.actoresClave,
    "pestl.politico.actoresVeto": form.pestl.politico.actoresVeto,
    "pestl.politico.senalesCriticas": form.pestl.politico.senalesCriticas,
    "pestl.economico.contexto": form.pestl.economico.contexto,
    "pestl.economico.senalesCriticas": form.pestl.economico.senalesCriticas,
    "pestl.social.contexto": form.pestl.social.contexto,
    "pestl.social.senalesCriticas": form.pestl.social.senalesCriticas,
    "pestl.tecnologico.contexto": form.pestl.tecnologico.contexto,
    "pestl.tecnologico.senalesCriticas": form.pestl.tecnologico.senalesCriticas,
    "pestl.ecologico.contexto": form.pestl.ecologico.contexto,
    "pestl.ecologico.senalesCriticas": form.pestl.ecologico.senalesCriticas,
    "pestl.legal.contexto": form.pestl.legal.contexto,
    "pestl.legal.senalesCriticas": form.pestl.legal.senalesCriticas,
    "semaforo.resumen": form.semaforo.resumen,
    "semaforo.actores": form.semaforo.actores,
    "hipotesis.enunciado": form.hipotesis.enunciado,
    "hipotesis.premisas": form.hipotesis.premisas,
    "hipotesis.implicaciones": form.hipotesis.implicaciones,
  };

  // XPCTO como contexto para el chat
  const xpctoContext = xpcto
    ? {
        hito: xpcto.hito,
        sujeto: xpcto.sujeto,
        capacidades: xpcto.capacidades,
        tiempo: xpcto.tiempo,
        justificacion: xpcto.justificacion,
        tipoProyecto: projectType,
        ...(sefixData
          ? {
              sefix: {
                estado: sefixData.estado,
                resultados: sefixData.primary.resultados
                  ? {
                      anio: sefixData.primary.resultados.anio,
                      cargo: sefixData.primary.resultados.cargo,
                      totalVotos: sefixData.primary.resultados.totalVotos,
                      lne: sefixData.primary.resultados.lne,
                      participacion: sefixData.primary.resultados.participacion,
                      top4: sefixData.primary.resultados.partidos.slice(0, 4),
                      fuente: sefixData.primary.resultados.fuente,
                    }
                  : null,
                padron: sefixData.padron
                  ? {
                      corte: sefixData.padron.corte,
                      listaNominal: sefixData.padron.listaNominal,
                      listaNominalHombres: sefixData.padron.listaNominalHombres,
                      listaNominalMujeres: sefixData.padron.listaNominalMujeres,
                      padronElectoral: sefixData.padron.padronElectoral,
                      padronHombres: sefixData.padron.padronHombres,
                      padronMujeres: sefixData.padron.padronMujeres,
                      fuente: sefixData.padron.fuente,
                    }
                  : null,
              },
            }
          : {}),
      }
    : undefined;

  // Stable ref to solicitarNuevoAnalisis — allows handleDataExtracted to call it without ordering issues
  const handleGenerarDVSRef = useRef<() => void>(() => {});

  // Extracción de datos del chat → formulario
  const handleDataExtracted = useCallback((data: Record<string, unknown>) => {
    // When Claude confirms the express path, open the «Nuevo análisis» modal: C4c-0b-3, the chat never starts a
    // generation by itself (the person authorizes the call to the model in the modal)
    if (data["__action"] === "start_express") {
      handleGenerarDVSRef.current();
      return;
    }
    setForm((prev) => {
      const next = structuredClone(prev);
      if (typeof data["pestl.politico.contexto"] === "string")       next.pestl.politico.contexto = data["pestl.politico.contexto"];
      if (typeof data["pestl.politico.actoresClave"] === "string")   next.pestl.politico.actoresClave = data["pestl.politico.actoresClave"];
      if (typeof data["pestl.politico.actoresVeto"] === "string")    next.pestl.politico.actoresVeto = data["pestl.politico.actoresVeto"];
      if (typeof data["pestl.politico.senalesCriticas"] === "string") next.pestl.politico.senalesCriticas = data["pestl.politico.senalesCriticas"];
      if (typeof data["pestl.economico.contexto"] === "string")      next.pestl.economico.contexto = data["pestl.economico.contexto"];
      if (typeof data["pestl.economico.senalesCriticas"] === "string") next.pestl.economico.senalesCriticas = data["pestl.economico.senalesCriticas"];
      if (typeof data["pestl.social.contexto"] === "string")         next.pestl.social.contexto = data["pestl.social.contexto"];
      if (typeof data["pestl.social.senalesCriticas"] === "string")  next.pestl.social.senalesCriticas = data["pestl.social.senalesCriticas"];
      if (typeof data["pestl.tecnologico.contexto"] === "string")    next.pestl.tecnologico.contexto = data["pestl.tecnologico.contexto"];
      if (typeof data["pestl.tecnologico.senalesCriticas"] === "string") next.pestl.tecnologico.senalesCriticas = data["pestl.tecnologico.senalesCriticas"];
      if (typeof data["pestl.ecologico.contexto"] === "string")      next.pestl.ecologico.contexto = data["pestl.ecologico.contexto"];
      if (typeof data["pestl.ecologico.senalesCriticas"] === "string") next.pestl.ecologico.senalesCriticas = data["pestl.ecologico.senalesCriticas"];
      if (typeof data["pestl.legal.contexto"] === "string")          next.pestl.legal.contexto = data["pestl.legal.contexto"];
      if (typeof data["pestl.legal.senalesCriticas"] === "string")   next.pestl.legal.senalesCriticas = data["pestl.legal.senalesCriticas"];
      if (typeof data["semaforo.resumen"] === "string")              next.semaforo.resumen = data["semaforo.resumen"];
      if (Array.isArray(data["semaforo.actores"]))                   next.semaforo.actores = data["semaforo.actores"] as VetoActor[];
      if (typeof data["hipotesis.enunciado"] === "string")           next.hipotesis.enunciado = data["hipotesis.enunciado"];
      if (typeof data["hipotesis.premisas"] === "string")            next.hipotesis.premisas = data["hipotesis.premisas"];
      if (typeof data["hipotesis.implicaciones"] === "string")       next.hipotesis.implicaciones = data["hipotesis.implicaciones"];
      return next;
    });
  }, []);

  // Ref para prevenir doble llamada concurrente (evita stale closure en useCallback)
  const generatingRef = useRef(false);

  // Generates the motors draft (M2–M5). Called ONLY (a) right after approving M1, (b) from
  // "Reintentar generación", (c) from the XPCTO "actualizar contraste" banner. It reads what the
  // server holds; the screen says nothing is generated unless the response carried the analysis.
  const generarDraftDVS = useCallback(async () => {
    if (generatingRef.current) return;
    generatingRef.current = true;
    setIsGeneratingMotors(true);
    setGenerandoMotoresDesde(Date.now());
    setMotorGenerationError(null);
    // The wait is bounded: past LIMITE_ABORTAR_S the client gives up its OWN wait (the server may still
    // finish and save: the message says it could not be confirmed, never that nothing was saved).
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), LIMITE_ABORTAR_S * 1000);
    try {
      const { resp, datos } = await leerRespuestaGuardado(
        () =>
          fetch("/api/moddulo/f2/generate-dvs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ projectId, saveas: "draft" }),
            signal: controlador.signal,
          }),
        (d) => Boolean(d.dvs)
      );
      if (controlador.signal.aborted) {
        setMotorGenerationError(MENSAJE_ESPERA_EXCEDIDA);
        return;
      }
      const decision = decidirResultadoGuardado("generar_motores", resp);
      if (!decision.exito) {
        setMotorGenerationError(decision.mensajeError);
        return;
      }
      setDraftDVS(datos.dvs as DVSF2);
      // The server wrote m1.generacion with the draft: re-read so «sin generar» goes away.
      void refrescarM1Ref.current();
    } finally {
      clearTimeout(temporizador);
      generatingRef.current = false;
      setIsGeneratingMotors(false);
      setGenerandoMotoresDesde(null);
    }
  }, [projectId]);

  // «Revisar estado»: after a wait that could not be confirmed, ask the server whether the draft exists.
  const revisarEstadoMotores = useCallback(async () => {
    try {
      const r = await fetch(`/api/moddulo/projects/${projectId}`, { credentials: "include" });
      if (!r.ok) {
        setMotorGenerationError("No se pudo revisar el estado: el servidor no respondió como se esperaba. Inténtalo de nuevo.");
        return;
      }
      const data = (await r.json()) as { project?: { phases?: { exploracion?: { draftDVS?: DVSF2 } } } };
      const draft = data.project?.phases?.exploracion?.draftDVS;
      if (draft) {
        setDraftDVS(draft);
        setMotorGenerationError(null);
      }
      void refrescarM1Ref.current();
      if (!draft) setMotorGenerationError("Revisado: el servidor aún no tiene los motores generados. Puedes reintentar la generación.");
    } catch {
      setMotorGenerationError("No se pudo revisar el estado: sin conexión con el servidor. Inténtalo de nuevo.");
    }
  }, [projectId]);

  // ── M1 review (edit / approve / reopen): effects in useM1Revision, decisions in lib/moddulo ──
  const alReabrirRef = useRef<() => void>(() => {});
  const m1 = useM1Revision({
    projectId,
    mapaPESTEL,
    setMapaPESTEL,
    // Only a draft of the CURRENT M1 counts here (a finalized dvs may belong to a previous M1).
    motoresGenerados: draftDVS !== null,
    limpiarMotoresLocales: () => {
      setDraftDVS(null);
      setMotorAprobaciones({});
    },
    generarMotores: generarDraftDVS,
    alReabrir: () => alReabrirRef.current(),
    // Every successful re-read of the project recomputes the XPCTO differences against the snapshot stored NOW
    // (after approving, generating the motors, «Reintentar generación», «Actualizar contraste»). A failed read
    // never reaches this callback, so the previous list is kept.
    alRecibirProyecto: (proj) => setXpctoStaleChanges(diffsXpctoDeProyecto(proj as unknown as ProjectForPropagation)),
  });
  const refrescarM1Ref = useRef<() => Promise<unknown>>(async () => null);
  useEffect(() => { refrescarM1Ref.current = m1.refrescar; });
  // Are the motors on screen those of the current M1? (the server's m1.generacion tells a dvs of THIS M1 from a
  // dvs of a previous one; without an M1 record the former local rule applies)
  const motoresGeneradosM1 = motoresGeneradosParaPantalla({
    estado: m1.estado,
    motoresSinGenerarServidor: m1.resumen?.motoresSinGenerar ?? false,
    hayBorrador: draftDVS !== null,
    hayDvs: dvs !== null,
  });

  // After reopening M1 the page leaves the motors-editing view and the report: the motors are
  // paused until M1 is approved again.
  useEffect(() => {
    alReabrirRef.current = () => {
      if (mode === "editing") {
        setDraftDVS(null);
        setMotorAprobaciones({});
      }
      setMode(dvs ? "completed" : "active");
      setShowReporte(false);
    };
  });

  // Unsaved edits of the narratives: warn before leaving the page.
  const hayCambiosM1 = m1.cambiosSinGuardar.length > 0;
  useEffect(() => {
    if (!hayCambiosM1) return;
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [hayCambiosM1]);

  // State the confirmation modals are worded from (same lines as the server, impactoM1.ts).
  const impactoPantalla: EstadoParaImpactoM1 = (() => {
    const base = estadoImpactoDesdePantalla({
      estado: m1.estado ?? (mapaPESTEL !== null ? "borrador" : "sin_m1"),
      aprobacionValida: m1.resumen?.aprobacionValida ?? false,
      dimensionesEditadas: m1.resumen?.dimensionesEditadas ?? [],
      totalDimensiones: Object.keys(mapaPESTEL ?? {}).length,
      motoresAprobados: (["M2", "M3", "M4", "M5"] as const).filter((k) => motorAprobaciones[k]),
      hayBorrador: draftDVS !== null,
      hayDvs: dvs !== null,
      // C4c-2b: el modal de «Desvincular» dice «Se guardará una copia…» solo si el borrador de la pantalla cabe en la copia
      // (la ruta decide con el documento del servidor y sus propias líneas reemplazan estas al contestar el 409).
      copiaSeGuardara: draftDVS !== null && borradorCabeEnCopia({
        draftDVS, motorAprobaciones, m1Huella: m1.datos?.generacion?.huella ?? null,
      }),
    });
    return { ...base, hayPayload: base.hayPayload || mapaPESTEL !== null };
  })();

  // "Nuevo análisis": the modal (lines from the real state; the server's own lines replace them
  // when it answers a 409) and the call. C4c-0b-3: the modal opens ALWAYS, also on a clean project: confirming it is
  // the explicit authorization to call the model (product rule); nothing calls the model without it.
  const [nuevoModal, setNuevoModal] = useState<{ lineasServidor?: string[]; huella: string | null; aviso: string | null } | null>(null);

  // Is there something that survives a failed generation (an M1 or a finalized report)? Read when the
  // request starts, before the success handler replaces the state.
  const hayAnalisisPrevioRef = useRef(false);
  useEffect(() => { hayAnalisisPrevioRef.current = mapaPESTEL !== null || dvs !== null; });
  // A finalized Reporte F2 belongs to the PREVIOUS analysis while the M1 on screen is new and unapproved.
  const dvsDeOtroAnalisis = m1.resumen?.dvsDeOtroAnalisis ?? false;
  const borradorGuardado = m1.resumen?.borradorGuardado ?? false;
  const reporteAnterior = reporteDelAnalisisAnterior(m1.estado, dvs !== null, dvsDeOtroAnalisis);
  // Why «Cerrar Fase 2» is off (null = it can close): the SAME pure decision complete-phase uses, so the button
  // is off exactly when the server would refuse and no text invites closing without the button.
  const motivoCierre = motivoNoCerrarF2({ estado: m1.estado, hayDvs: dvs !== null, motoresSinGenerar: m1.resumen?.motoresSinGenerar ?? false, dvsDeOtroAnalisis, f2Cerrada: m1.f2Cerrada });
  // What the centre of the motors area shows (pure decision in lib/moddulo/pantallaM1).
  const zonaCentro = zonaCentroMotores({
    f2Cerrada: m1.f2Cerrada,
    hayDvs: dvs !== null,
    hayBorrador: draftDVS !== null,
    generando: isGeneratingMotors,
    hayErrorGeneracion: motorGenerationError !== null,
    showReporte,
    reporteAnterior,
    motoresGeneradosDelM1: motoresGeneradosM1,
    hayMensajeArea: mensajeAreaMotores(m1.estado, m1.f2Cerrada) !== null,
    avisoSinGenerar: mostrarAvisoSinGenerar({
      estado: m1.estado,
      motoresSinGenerarServidor: m1.resumen?.motoresSinGenerar ?? false,
      motoresGenerados: motoresGeneradosM1,
      generando: isGeneratingMotors,
      hayErrorGeneracion: motorGenerationError !== null,
    }),
  });
  // Every text that invites to «aprobar» depends on this ONE condition (the «Aprobar análisis» button).
  const puedeAprobar = puedeAprobarM1(m1.estado, m1.f2Cerrada);
  // «Reporte F2», «Generar Reporte F2», «Editar análisis» and «Cerrar Fase 2» are off while the M1 is being edited
  // (draft / reopened) and while the motors are generated (pure decision in lib/moddulo/pantallaM1).
  const bloqueoAcciones = motivoBloqueoAccionesF2({ estado: m1.estado, generando: isGeneratingMotors, f2Cerrada: m1.f2Cerrada });
  const textoBloqueo = bloqueoAcciones !== null ? textoBloqueoAccionesF2(bloqueoAcciones, puedeAprobar) : undefined;
  // Process text above the zones of the motors area, whatever zone is showing.
  // «Editar análisis» also stays off while a SAVED draft is pending next to the finalized report.
  const bloqueoEditar = motivoBloqueoEditarAnalisis({
    estado: m1.estado, generando: isGeneratingMotors, f2Cerrada: m1.f2Cerrada, hayDvs: dvs !== null, borradorGuardado,
  });
  const textoBloqueoEditar = bloqueoEditar !== null ? textoBloqueoAccionesF2(bloqueoEditar, puedeAprobar) : undefined;
  // Notice «motores actualizados»: derived from the SAVED state of the server, not from the local draft.
  const avisoActualizados = avisoMotoresActualizadosVisible({
    estado: m1.estado, f2Cerrada: m1.f2Cerrada, hayDvs: dvs !== null, borradorGuardado, dvsDeOtroAnalisis,
  });
  const textoProceso = indicadorProcesoMotores({ generando: isGeneratingMotors, zona: zonaCentro, hayBorrador: draftDVS !== null });
  // The success notice of «Nuevo análisis» goes away once the new M1 is approved.
  useEffect(() => { if (m1.estado === "aprobado") setAvisoNuevoAnalisis(null); }, [m1.estado]);

  // C4c-0b-3: one generation at a time (a second call while one is running would be a second payment to the model).
  const generandoM1Ref = useRef(false);
  const handleGenerarDVS = useCallback(
    async (autorizacion: { huella: string | null; autorizarIA: true }) => {
      if (generandoM1Ref.current) return;
      generandoM1Ref.current = true;
      // The `try` starts right after taking the guard: whatever throws below, `finally` releases it (never stuck until a
      // reload). A static test checks that nothing sits between these two lines.
      try {
        const hayAnalisisPrevio = hayAnalisisPrevioRef.current;
        const habiaReporte = dvs !== null;
        setAvisoNuevoAnalisis(null);
        // The analyzing view is behind `mode === "editing"` and the report in the render chain: leave
        // them so the user sees the progress (bug 26-09-13, "Relanzar análisis" showed nothing).
        setMode((m) => (m === "editing" ? (dvs ? "completed" : "active") : m));
        setShowReporte(false);
        setIsExpressAnalyzing(true);
        setExpressStartTime(new Date());
        setExpressError(null);
        const { resp, datos } = await leerRespuestaGuardado(
          () =>
            fetch("/api/moddulo/f2/generate-m1-express", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              // `autorizarIA` comes ONLY from the «Autorizar y generar» button of the modal (a static test checks it).
              body: JSON.stringify({
                projectId,
                autorizarIA: autorizacion.autorizarIA,
                confirmar: true,
                ...(autorizacion.huella ? { huella: autorizacion.huella } : {}),
              }),
            }),
          (d) => Boolean(d.mapaPESTEL)
        );
        const d = decidirReemplazoAnalisis(resp, { confirmado: true, hayAnalisisPrevio }, "generar_m1");
        switch (d.tipo) {
          case "exito":
            setMapaPESTEL(datos.mapaPESTEL as MapaPESTEL);
            // The new M1 starts as a draft: the previous motors no longer belong to it.
            setDraftDVS(null);
            setMotorAprobaciones({});
            setXpctoStaleChanges([]);
            setTerritorioStaleChanges([]);
            setAvisoNuevoAnalisis(textoExitoNuevoAnalisis(new Date(), habiaReporte));
            void refrescarM1Ref.current();
            break;
          case "requiere_confirmacion":
          case "huella_vencida":
            setNuevoModal({
              lineasServidor: Array.isArray(datos.lineas) ? (datos.lineas as string[]) : undefined,
              huella: typeof datos.huella === "string" ? datos.huella : null,
              aviso: d.tipo === "huella_vencida" ? "El estado del análisis cambió. No se reemplazó nada: revisa lo que se perderá y confirma de nuevo." : null,
            });
            break;
          case "bloqueado":
          case "error":
            setExpressError(d.tipo === "error" ? d.mensajeError : "No se pudo generar el análisis nuevo.");
            break;
        }
      } finally {
        generandoM1Ref.current = false;
        setIsExpressAnalyzing(false);
        setExpressStartTime(null);
      }
    },
    [projectId, dvs]
  );

  // Every entry point that REPLACES the analysis (kebab, regenerate banners, chat action) goes here.
  //
  // Paso 4: the SERVER decides whether something would be lost. The first click asks it without generating
  // (`verificar`): a clean project goes ahead with no modal; otherwise the 409 brings the real lines and the
  // fingerprint, and the modal opens ONCE with them (confirming sends that fingerprint). On a network/5xx
  // failure no modal opens: it says «No se pudo CONFIRMAR…» with a retry.
  const [verificandoAccion, setVerificandoAccion] = useState<AccionSondeo | null>(null);
  const verificandoRef = useRef<AccionSondeo | null>(null);
  const [errorSondeo, setErrorSondeo] = useState<{ accion: AccionSondeo; mensaje: string; reintentable: boolean } | null>(null);
  const sondearCandado = useCallback(
    async (accion: AccionSondeo) => {
      if (verificandoRef.current) return null;
      verificandoRef.current = accion;
      setVerificandoAccion(accion);
      setErrorSondeo(null);
      try {
        // The browser says it is offline: do not send, say so (nothing is claimed about the server).
        // Any exception while asking becomes the same honest message, never a classification by accident.
        let d: ReturnType<typeof decidirSondeo>;
        if (!debeEnviar(typeof navigator !== "undefined" ? navigator.onLine : undefined)) {
          d = decidirSondeo(accion, { tipo: "error_red" });
        } else {
          try {
            const { resp, datos } = await leerRespuestaGuardado(
              () =>
                fetch(accion === "nuevo_analisis" ? "/api/moddulo/f2/generate-m1-express" : "/api/moddulo/f2/unlink-pestel", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  credentials: "include",
                  body: JSON.stringify(accion === "nuevo_analisis" ? { projectId, verificar: true } : { projectId }),
                }),
              (x) => x.verificado === true
            );
            d = decidirSondeo(accion, resp, datos);
          } catch {
            d = decidirSondeo(accion, { tipo: "error_red" });
          }
        }
        if (d.tipo === "error") setErrorSondeo({ accion, mensaje: d.mensaje, reintentable: d.reintentable });
        return d;
      } finally {
        verificandoRef.current = null;
        setVerificandoAccion(null);
      }
    },
    [projectId]
  );
  const solicitarNuevoAnalisis = useCallback(async () => {
    const d = await sondearCandado("nuevo_analisis");
    if (!d) return;
    // C4c-0b-3: nothing to lose still asks (the modal is the authorization to call the model).
    if (d.tipo === "continuar") setNuevoModal({ huella: null, aviso: null });
    else if (d.tipo === "confirmar") setNuevoModal({ lineasServidor: d.lineas, huella: d.huella, aviso: d.aviso });
  }, [sondearCandado]);
  const solicitarNuevoAnalisisRef = useRef<() => void>(() => {});
  useEffect(() => { solicitarNuevoAnalisisRef.current = solicitarNuevoAnalisis; }, [solicitarNuevoAnalisis]);

  // Keep the ref in sync so handleDataExtracted can call it without stale closure
  useEffect(() => { handleGenerarDVSRef.current = solicitarNuevoAnalisis; }, [solicitarNuevoAnalisis]);

  const [isUnlinkingPestel, setIsUnlinkingPestel] = useState(false);
  const [showConfirmUnlink, setShowConfirmUnlink] = useState(false);
  const [unlinkError, setUnlinkError] = useState<string | null>(null);
  const [unlinkServidor, setUnlinkServidor] = useState<{ lineas: string[]; huella: string | null; aviso: string | null } | null>(null);
  const [isRelinkingPestel, setIsRelinkingPestel] = useState(false);
  const [showLinkExistingPicker, setShowLinkExistingPicker] = useState(false);

  // Desvincula el proyecto de su análisis de Centinela PESTEL: limpia
  // pestAnalysisId/pestProjectId/mapaPESTEL en el servidor (que además
  // conserva el pestAnalysisId anterior para poder deshacer) y resetea el
  // estado local para que el usuario pueda regenerar vía express de inmediato.
  // H25 (6b): the confirmation stays open with the error and the local state only resets once the
  // server confirmed. M1 review (3b): the notice lists what is lost from the real state, the request
  // carries `confirmar` (the server demands it from commit 4: a 409 reopens the notice with ITS
  // lines and fingerprint), and the motors draft and approvals are discarded together with M1.
  // Unlinking ALWAYS asks: the first click probes the server (it answers 409 with the real lines and the
  // fingerprint) and only then opens the modal, so the user confirms once, against what they were shown.
  const pedirDesvincular = useCallback(async () => {
    const d = await sondearCandado("desvincular");
    if (!d || d.tipo !== "confirmar") return;
    setUnlinkError(null);
    setUnlinkServidor({ lineas: d.lineas ?? [], huella: d.huella, aviso: d.aviso });
    setShowConfirmUnlink(true);
  }, [sondearCandado]);

  const handleUnlinkPestel = useCallback(async () => {
    setIsUnlinkingPestel(true);
    setUnlinkError(null);
    try {
      const { resp, datos } = await leerRespuestaGuardado(() =>
        fetch("/api/moddulo/f2/unlink-pestel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ projectId, confirmar: true, ...(unlinkServidor?.huella ? { huella: unlinkServidor.huella } : {}) }),
        })
      );
      if (resp.tipo === "respuesta" && resp.status === 409 && (resp.codigo === "reemplazo_requiere_confirmacion" || resp.codigo === "reemplazo_huella_vencida")) {
        setUnlinkServidor({
          lineas: Array.isArray(datos.lineas) ? (datos.lineas as string[]) : [],
          huella: typeof datos.huella === "string" ? datos.huella : null,
          aviso: resp.codigo === "reemplazo_huella_vencida" ? "El estado del análisis cambió. No se desvinculó nada: revisa lo que se perderá y confirma de nuevo." : null,
        });
        return;
      }
      const decision = decidirResultadoGuardado("desvincular_pestel", resp);
      if (!decision.exito) {
        setUnlinkError(decision.mensajeError);
        return;
      }
      setShowConfirmUnlink(false);
      setUnlinkServidor(null);
      setLastUnlinkedPestAnalysisId(pestAnalysisId);
      setPestlVia(null);
      setPestProjectId(null);
      setOrigenPestel(null); // T4: sin vínculo no hay origen que verificar
      setNotaOrigen(null);
      setPestAnalysisId(null);
      setMapaPESTEL(null);
      setXpctoStaleChanges([]);
      setTerritorioStaleChanges([]);
      // The motors came from the M1 that no longer exists: draft and approvals go with it.
      setMotorAprobaciones({});
      setDraftDVS(null);
      void refrescarM1Ref.current();
    } finally {
      setIsUnlinkingPestel(false);
    }
  }, [projectId, pestAnalysisId, unlinkServidor]);

  // T5b — AVISO AL SALIR hacia Centinela (pendiente o sin PESTEL). Una consulta de solo lectura (`salida=1`: 2 lecturas,
  // 0 escrituras) dice si algo se reemplazaría al volver con un análisis. Sin nada que perder, o con la fase cerrada,
  // navega directo; si falla o excede el tiempo máximo, avisa «no se pudo verificar» y deja continuar. Una sola
  // consulta a la vez: mientras corre, las salidas quedan deshabilitadas y `verificandoSalidaRef` ignora el doble clic.
  const [verificandoSalida, setVerificandoSalida] = useState(false);
  const verificandoSalidaRef = useRef(false);
  const [modalSalida, setModalSalida] = useState<{ decision: Extract<DecisionSalida, { tipo: "avisar" | "no_verificable" }>; destino: () => void } | null>(null);
  const salirHaciaCentinela = useCallback(async (destino: () => void) => {
    if (verificandoSalidaRef.current) return;
    if (!requiereAvisoSalida({ f2Cerrada: m1.f2Cerrada, tieneAnalisisImportado: !!pestProjectId })) { destino(); return; }
    verificandoSalidaRef.current = true;
    setVerificandoSalida(true);
    const ctrl = new AbortController();
    const reloj = setTimeout(() => ctrl.abort(), TIEMPO_MAXIMO_SALIDA_MS);
    let resp: RespuestaSalida;
    try {
      const r = await fetch(urlConsultaSalida(projectId), { credentials: "include", signal: ctrl.signal });
      resp = { tipo: "respuesta", ok: r.ok, cuerpo: await r.json().catch(() => null) };
    } catch {
      resp = ctrl.signal.aborted ? { tipo: "tiempo_agotado" } : { tipo: "error" };
    } finally {
      clearTimeout(reloj);
      verificandoSalidaRef.current = false;
      setVerificandoSalida(false);
    }
    const d = decidirAvisoSalida(resp, m1.f2Cerrada);
    if (d.tipo === "navegar") destino();
    else setModalSalida({ decision: d, destino });
  }, [projectId, pestProjectId, m1.f2Cerrada]);
  const irAPestelConAviso = () => void salirHaciaCentinela(handleAbrirPESTEL);

  // T5 — CANCELAR UN VÍNCULO PENDIENTE: sin H15 (no se pierde ningún análisis de F2). El servidor verifica permisos y
  // propiedad dentro de su transacción; el id solo viaja como pista. Un fallo deja el modal abierto con su texto.
  const handleCancelarPendiente = useCallback(async () => {
    if (!pestPendienteId) return;
    setIsCancelandoPendiente(true);
    setCancelPendienteError(null);
    try {
      const { resp } = await leerRespuestaGuardado(() =>
        fetch("/api/moddulo/f2/unlink-pestel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ projectId, pestelProjectId: pestPendienteId }),
        })
      );
      const decision = decidirResultadoGuardado("desvincular_pestel", resp);
      if (!decision.exito) {
        setCancelPendienteError(decision.mensajeError);
        return;
      }
      setShowCancelPendiente(false);
      setPestPendienteId(null);
      setPendienteHuerfano(false);
      setPendienteArchivado(false);
      setPestCurrentStage(null);
      // Sin análisis importado ni mapa, el proyecto vuelve a «sin PESTEL»; con un mapa express se queda como estaba.
      if (!mapaPESTEL) setPestlVia(null);
      void refrescarM1Ref.current();
    } finally {
      setIsCancelandoPendiente(false);
    }
  }, [projectId, pestPendienteId, mapaPESTEL]);

  // Deshace una desvinculación: re-vincula con el MISMO análisis de
  // Centinela del que se desvinculó (no uno nuevo). Si el usuario generó un
  // análisis express nuevo mientras tanto, mapaPESTEL viene de esa otra
  // fuente — import-pestel responde 409 y se pide confirmación explícita en
  // vez de bloquear o sobrescribir en silencio.
  const handleRelinkPestel = useCallback(async () => {
    if (!lastUnlinkedPestAnalysisId) return;
    setIsRelinkingPestel(true);
    try {
      setErrorImport(null);
      const result = await importPestel(lastUnlinkedPestAnalysisId);
      if (!result.ok && result.conflict) {
        setPendingReplaceConfirm({ pestAnalysisId: lastUnlinkedPestAnalysisId, source: "relink", huella: null, aviso: null, ...result.confirmar });
      } else if (!result.ok && result.fallo) {
        // T5b: antes este fallo se descartaba en silencio.
        setErrorImport({ ...decidirFranjaImport(result.fallo.resp, result.fallo.datos), pestAnalysisId: lastUnlinkedPestAnalysisId, fuente: "relink" });
      }
    } finally {
      setIsRelinkingPestel(false);
    }
  }, [lastUnlinkedPestAnalysisId, importPestel]);

  // T5b — «Reintentar» y «Cerrar» de la franja. Reintentar usa el mismo camino de cada origen (la guarda impide dos
  // vuelos); Cerrar quita `pest_analysis_id` de la URL (el automático) para que F5 no repita y deja callado al efecto.
  const reintentarImport = useCallback(() => {
    if (!errorImport) return;
    if (errorImport.fuente === "sync") void lanzarImportAuto(errorImport.pestAnalysisId);
    else void handleRelinkPestel();
  }, [errorImport, lanzarImportAuto, handleRelinkPestel]);
  const cerrarErrorImport = useCallback(() => {
    if (!errorImport) return;
    controlImportRef.current.cerrar(errorImport.pestAnalysisId);
    const limpia = urlAlCancelarImport(errorImport.fuente, window.location.href);
    if (limpia) router.replace(limpia, { scroll: false });
    setErrorImport(null);
  }, [errorImport, router]);

  // Confirma el reemplazo tras un 409 de import-pestel (mapaPESTEL de otra
  // fuente) — reintenta con confirmReplace: true.
  const handleConfirmReplace = useCallback(async () => {
    if (!pendingReplaceConfirm) return;
    setIsConfirmingReplace(true);
    setErrorReplace(null);
    setErrorReplaceAmbiguo(false);
    try {
      const r = await importPestel(pendingReplaceConfirm.pestAnalysisId, { huella: pendingReplaceConfirm.huella, huellaOrigen: pendingReplaceConfirm.origen?.huella ?? null });
      // The state changed since the user looked (huella_vencida): keep asking, with the fresh lines.
      if (!r.ok && r.conflict && r.confirmar) {
        setPendingReplaceConfirm({ pestAnalysisId: pendingReplaceConfirm.pestAnalysisId, source: pendingReplaceConfirm.source, ...r.confirmar });
        return;
      }
      // Any other failure: the modal stays open with the message (never a silent close).
      if (!r.ok && r.fallo) {
        const d = decidirConfirmacionImport(r.fallo.resp, r.fallo.datos);
        if (d.tipo === "reconfirmar") {
          setPendingReplaceConfirm({ pestAnalysisId: pendingReplaceConfirm.pestAnalysisId, source: pendingReplaceConfirm.source, lineas: d.lineas, huella: d.huella, aviso: d.aviso, motivo: pendingReplaceConfirm.motivo, ...(d.origen ? { origen: d.origen } : {}) });
        } else {
          setErrorReplace(d.mensaje);
          setErrorReplaceAmbiguo(d.reintentable);
        }
        return;
      }
    } finally {
      setIsConfirmingReplace(false);
    }
    setPendingReplaceConfirm(null);
  }, [pendingReplaceConfirm, importPestel]);

  const [isRegeneratingReport, setIsRegeneratingReport] = useState(false);
  const [isVerificandoReemplazo, setIsVerificandoReemplazo] = useState(false);
  const [reportRegenError, setReportRegenError] = useState<string | null>(null);
  // "Reemplazar análisis finalizado…" (H15 / M8). The server decides: without the
  // user's confirmation it answers 409 with the real impact (no Claude call), and
  // it re-checks that impact inside the write transaction. This page only performs
  // effects; the decisions live in lib/moddulo/guardadoHonesto.ts.
  const [reemplazoModal, setReemplazoModal] = useState<{
    modo: ModoReemplazo;
    variante: VarianteReemplazo;
    lineas: string[];
    huella: string | null;
    motivoBloqueo: string | null;
    aviso: string | null;
    eliminados: EliminadosModal | null;
  } | null>(null);

  // Opens the modal for the 409s of finalize-dvs ("Guardar cambios" and
  // "Finalizar análisis"): same codes and body as generate-dvs, plus `eliminados`.
  const abrirModalDeCandado = (
    tipo: "requiere_confirmacion" | "huella_vencida" | "bloqueado",
    variante: VarianteReemplazo,
    cuerpo: { lineas?: string[]; huella?: string; mensaje?: string; eliminados?: EliminadosModal }
  ) => {
    if (tipo === "bloqueado") {
      setReemplazoModal({
        modo: "bloqueado", variante, lineas: [], huella: null,
        motivoBloqueo: cuerpo.mensaje ?? null, aviso: null, eliminados: null,
      });
      return;
    }
    setReemplazoModal({
      modo: "confirmar", variante,
      lineas: cuerpo.lineas ?? [],
      huella: cuerpo.huella ?? null,
      motivoBloqueo: null,
      aviso:
        tipo === "huella_vencida"
          ? "El estado de tu Fase 3 cambió. No se reemplazó nada: revisa el impacto actualizado y confirma de nuevo."
          : null,
      eliminados: cuerpo.eliminados ?? null,
    });
  };

  const ejecutarReemplazo = useCallback(
    async (huellaConfirmada: string | null) => {
      const confirmando = huellaConfirmada !== null;
      setReportRegenError(null);
      if (confirmando) {
        setReemplazoModal(null);
        setIsRegeneratingReport(true);
      } else {
        setIsVerificandoReemplazo(true);
      }
      try {
        let resp: RespuestaGuardado;
        let cuerpo: {
          dvs?: DVSF2;
          error?: string;
          motor?: string;
          mensaje?: string;
          lineas?: string[];
          huella?: string;
        } = {};
        try {
          const r = await fetch("/api/moddulo/f2/generate-dvs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              projectId,
              saveas: "final",
              ...(confirmando ? { confirmar: true, huella: huellaConfirmada } : {}),
            }),
          });
          let cuerpoValido: boolean | undefined;
          try {
            cuerpo = (await r.json()) as typeof cuerpo;
            cuerpoValido = r.ok ? Boolean(cuerpo?.dvs) : undefined;
          } catch {
            cuerpoValido = r.ok ? false : undefined;
          }
          resp = {
            tipo: "respuesta",
            ok: r.ok,
            status: r.status,
            cuerpoValido,
            codigo: typeof cuerpo?.error === "string" ? cuerpo.error : undefined,
            motor: typeof cuerpo?.motor === "string" ? cuerpo.motor : undefined,
          };
        } catch {
          resp = { tipo: "error_red" };
        }

        const d = decidirReemplazoAnalisis(resp, { confirmado: confirmando });
        switch (d.tipo) {
          case "exito":
            if (cuerpo.dvs) setDvs(cuerpo.dvs);
            break;
          case "requiere_confirmacion":
          case "huella_vencida":
            setReemplazoModal({
              modo: "confirmar",
              variante: "regenerar",
              eliminados: null,
              lineas: cuerpo.lineas ?? [],
              huella: cuerpo.huella ?? null,
              motivoBloqueo: null,
              aviso:
                d.tipo === "huella_vencida"
                  ? "El estado de tu Fase 3 cambió. No se reemplazó nada: revisa el impacto actualizado y confirma de nuevo."
                  : null,
            });
            break;
          case "bloqueado":
            setReemplazoModal({
              modo: "bloqueado",
              variante: "regenerar",
              eliminados: null,
              lineas: [],
              huella: null,
              motivoBloqueo: cuerpo.mensaje ?? null,
              aviso: null,
            });
            break;
          case "error":
            setReportRegenError(d.mensajeError);
            break;
        }
      } finally {
        setIsRegeneratingReport(false);
        setIsVerificandoReemplazo(false);
      }
    },
    [projectId]
  );

  // Abre el modal de cierre evaluando los 10 criterios DVS
  const handleOpenReview = () => {
    if (motivoCierre !== null) return;
    if (dvs) setDvsChecklist(evaluarCriteriosDVS(dvs, elegirMapaParaCriterios({ aprobacionValida: m1.resumen?.aprobacionValida ?? false, aprobacion: m1.datos?.aprobacion, payload: mapaPESTEL }), projectType));
    setShowReview(true);
  };

  // C6 — Cerrar Fase 2 con propagación de PIP e incertidumbres
  const handleClosePhase = async () => {
    setIsClosingPhase(true);
    setCloseError(null);
    try {
      // Step 1: close the phase. Nothing else runs (and we do not navigate)
      // unless the server confirmed it.
      // The body is read so the server's own code (m1_no_aprobado, reporte_f2_no_finalizado) reaches the message.
      const { resp: paso1 } = await leerRespuestaGuardado(() =>
        fetch(`/api/moddulo/projects/${projectId}/complete-phase`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            phaseId: "exploracion",
            reportText: reportText ?? undefined,
          }),
        })
      );

      // `aprobadoEn` is written by the server in the same transaction as the close: no second step.

      const d = decidirCierreDeFase(paso1, null, { fase: "Fase 2", hayReporte: dvs !== null });
      if (!d.navegar) {
        setCloseError(d.mensajeBloqueante);
        return;
      }
      setShowReview(false);
      router.push(
        urlTrasCierre(`/moddulo/proyecto/${projectId}/investigacion`, d.avisoNoBloqueante)
      );
    } catch {
      setCloseError("No se pudo completar el cierre de Fase 2. Inténtalo de nuevo.");
    } finally {
      setIsClosingPhase(false);
    }
  };

  // A1 — Iniciar F2: oculta landing y persiste flag
  const handleComenzarF2 = () => {
    setShowLanding(false);
    fetch(`/api/moddulo/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ phaseData: { phaseId: "exploracion", started: true } }),
    }).catch(() => {});
  };

  // Aprobación secuencial de motores M2→M5.
  // Decisions (success / error / revert / out-of-order) live in
  // lib/moddulo/guardadoHonesto.ts; this handler only performs effects.
  const aprobSeqRef = useRef<Record<string, number>>({});
  const borradorSeqRef = useRef(0);

  const handleApproveMotor = async (motor: "M2" | "M3" | "M4" | "M5", huellaConfirmada: string | null = null) => {
    const aprobadoPrevio = motorAprobaciones[motor] === true;
    const seq = (aprobSeqRef.current[motor] ?? 0) + 1;
    aprobSeqRef.current[motor] = seq;
    // Actualización optimista
    setMotorAprobaciones((prev) => ({ ...prev, [motor]: true }));
    if (huellaConfirmada) setReemplazoModal(null);

    const accion = motor === "M5" ? "finalizar_analisis" : "aprobar_motor";
    let resp: RespuestaGuardado;
    type CuerpoFinalize = {
      dvs?: DVSF2; error?: string; mensaje?: string; lineas?: string[]; huella?: string; eliminados?: EliminadosModal;
    };
    let data = null as CuerpoFinalize | null;
    try {
      const r = await fetch(
        motor === "M5" ? "/api/moddulo/f2/finalize-dvs" : "/api/moddulo/f2/approve-motor",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(
            motor === "M5"
              ? { projectId, draftDVS, ...(huellaConfirmada ? { confirmar: true, huella: huellaConfirmada } : {}) }
              : { projectId, motor }
          ),
        }
      );
      let cuerpoValido: boolean | undefined;
      if (motor === "M5") {
        // The body is read for every status: the 409s of the lock carry the
        // impact lines, the fingerprint and the removed ids.
        try {
          data = (await r.json()) as CuerpoFinalize;
          cuerpoValido = r.ok ? !!data?.dvs : undefined;
        } catch {
          cuerpoValido = r.ok ? false : undefined;
        }
      }
      resp = {
        tipo: "respuesta", ok: r.ok, status: r.status, cuerpoValido,
        ...(motor === "M5" && typeof data?.error === "string" ? { codigo: data.error } : {}),
      };
    } catch {
      resp = { tipo: "error_red" };
    }

    // A slower, older request must not overwrite the screen state of a newer one.
    if (!esRespuestaVigente(seq, aprobSeqRef.current[motor] ?? 0)) return;

    // M5 can be answered with the lock's 409s (a finalized analysis already exists
    // and the draft removes ids F3 uses). Whatever does not end in a finalized
    // analysis — including those 409s — puts the approval back to its previous
    // value, so Cancel leaves the screen as it was before the click.
    const d =
      motor === "M5"
        ? decidirReemplazoAnalisis(resp, { aprobadoPrevio, confirmado: huellaConfirmada !== null }, "finalizar_analisis")
        : null;
    const dg = d === null ? decidirResultadoGuardado(accion, resp, { motor, aprobadoPrevio }) : null;
    const exito = d !== null ? d.tipo === "exito" : dg!.exito;
    if (!exito) {
      const revierte = d !== null ? d.revertirAprobacion === true : dg!.revertirAprobacion;
      const restaurado = d !== null ? d.valorRestaurado : dg!.valorRestaurado;
      if (revierte) {
        setMotorAprobaciones((prev) => ({ ...prev, [motor]: restaurado === true }));
      }
      if (d !== null && (d.tipo === "requiere_confirmacion" || d.tipo === "huella_vencida" || d.tipo === "bloqueado")) {
        abrirModalDeCandado(d.tipo, "finalizar", data ?? {});
        return;
      }
      setSaveError(d !== null ? (d as { mensajeError: string }).mensajeError : dg!.mensajeError);
      return;
    }
    setSaveError(null);
    if (motor === "M5" && data?.dvs) {
      setDvs(data.dvs);
      setDraftDVS(null);
      setMotorAprobaciones({});
      if (mode !== "completed") setMode("completed");
      // The finalization seal is on the server now: re-read so the notice, the label and the blocks follow it.
      void refrescarM1Ref.current();
      // showReporte queda en false — el usuario ve el panel "Análisis completo"
      // y decide cuándo abrir el Reporte F2
    }
  };

  // finalize-dvs promotes the draft the CLIENT sends (`clientDraft ?? storedDraft`),
  // so a failed save-draft cannot make "Finalizar análisis" freeze an older version
  // than the one on screen; the failed save is only reported, nothing else to gate.
  const handleSaveMotorEdit = async (_motor: "M2" | "M3" | "M4" | "M5") => {
    if (!draftDVS) return;
    const seq = ++borradorSeqRef.current;
    let resp: RespuestaGuardado;
    try {
      const r = await fetch("/api/moddulo/f2/save-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ projectId, draftDVS }),
      });
      resp = { tipo: "respuesta", ok: r.ok, status: r.status };
    } catch {
      resp = { tipo: "error_red" };
    }
    // The draft is saved whole, so any later save supersedes an earlier one.
    if (!esRespuestaVigente(seq, borradorSeqRef.current)) return;
    const d = decidirResultadoGuardado("guardar_borrador", resp, { motor: _motor });
    if (d.exito) {
      setSaveError(null);
      setLastSaved(new Date());
    } else {
      setSaveError(d.mensajeError);
    }
  };

  const handleStartEdit = () => {
    if (dvs) {
      // Modo edición de motores: copia dvs actual a draftDVS con todos pre-aprobados
      setDraftDVS(structuredClone(dvs));
      setMotorAprobaciones({ M2: true, M3: true, M4: true, M5: true });
    } else {
      setEditForm(structuredClone(form));
    }
    setMode("editing");
  };

  const handleCancelEdit = () => {
    if (dvs) {
      // Restaurar draftDVS y aprobaciones al estado previo a la edición
      setDraftDVS(null);
      setMotorAprobaciones({});
      setShowReporte(true);
    }
    setMode(dvs ? "completed" : "active");
  };

  // "Guardar cambios" over a finalized analysis. finalize-dvs only asks for
  // confirmation when the edit REMOVES ids F3 uses (409 + impact + fingerprint);
  // an edit that keeps every id saves as before. Decisions live in guardadoHonesto.
  const guardarEdicionDvs = async (huellaConfirmada: string | null) => {
    if (!draftDVS) return;
    const confirmando = huellaConfirmada !== null;
    if (confirmando) setReemplazoModal(null);
    setIsSaving(true);
    setSaveError(null);
    try {
      let resp: RespuestaGuardado;
      let cuerpo: {
        dvs?: DVSF2; error?: string; mensaje?: string; lineas?: string[]; huella?: string; eliminados?: EliminadosModal;
      } = {};
      try {
        const r = await fetch("/api/moddulo/f2/finalize-dvs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ projectId, draftDVS, ...(confirmando ? { confirmar: true, huella: huellaConfirmada } : {}) }),
        });
        let cuerpoValido: boolean | undefined;
        try {
          cuerpo = (await r.json()) as typeof cuerpo;
          cuerpoValido = r.ok ? Boolean(cuerpo?.dvs) : undefined;
        } catch {
          cuerpoValido = r.ok ? false : undefined;
        }
        resp = {
          tipo: "respuesta", ok: r.ok, status: r.status, cuerpoValido,
          codigo: typeof cuerpo?.error === "string" ? cuerpo.error : undefined,
        };
      } catch {
        resp = { tipo: "error_red" };
      }
      const d = decidirReemplazoAnalisis(resp, { confirmado: confirmando }, "guardar_analisis");
      switch (d.tipo) {
        case "exito":
          if (cuerpo.dvs) {
            setDvs(cuerpo.dvs);
            setDraftDVS(null);
            setMotorAprobaciones({});
            setMode("completed");
            setShowReporte(true);
            setLastSaved(new Date());
            void refrescarM1Ref.current();
          }
          break;
        case "requiere_confirmacion":
        case "huella_vencida":
        case "bloqueado":
          abrirModalDeCandado(d.tipo, "guardar", cuerpo);
          break;
        case "error":
          setSaveError(d.mensajeError);
          break;
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    // ── Modo edición de motores (dvs ya existe) ──────────────────────────────
    if (dvs !== null) {
      await guardarEdicionDvs(null);
      return;
    }

    // ── Modo edición de formulario (dvs aún no existe) ───────────────────────
    setIsSaving(true);
    setSaveError(null);
    try {
      const rForm = await fetch(`/api/moddulo/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phaseData: { phaseId: "exploracion", data: editForm } }),
      });
      if (!rForm.ok) {
        setSaveError("No se pudo guardar los cambios. Intenta de nuevo.");
        setIsSaving(false);
        return;
      }
      setForm(structuredClone(editForm));
      setLastSaved(new Date());

      setGenerandoDVS(true);
      // The form data above was already saved (rForm.ok). If the generation does
      // not succeed, the page must NOT run the back-propagation check, switch to
      // "completed" or open the report (camino #8). The decision is pure.
      let respGen: RespuestaGuardado;
      let dvsNuevo: DVSF2 | undefined;
      try {
        const r = await fetch("/api/moddulo/f2/generate-dvs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ projectId, saveas: "final" }),
        });
        type CuerpoGenerate = { dvs?: DVSF2; error?: string; motor?: string };
        let cuerpo: CuerpoGenerate | null = null;
        try {
          cuerpo = (await r.json()) as CuerpoGenerate;
        } catch {
          cuerpo = null;
        }
        dvsNuevo = cuerpo?.dvs;
        respGen = {
          tipo: "respuesta",
          ok: r.ok,
          status: r.status,
          cuerpoValido: r.ok ? Boolean(cuerpo?.dvs) : undefined,
          codigo: typeof cuerpo?.error === "string" ? cuerpo.error : undefined,
          motor: typeof cuerpo?.motor === "string" ? cuerpo.motor : undefined,
        };
      } catch {
        respGen = { tipo: "error_red" };
      }
      const dg = decidirResultadoGeneracionF2(respGen);
      if (!dg.exito) {
        setSaveError(dg.mensajeError);
        return;
      }
      if (dvsNuevo) setDvs(dvsNuevo);
      if (dg.abrirReporte) setShowReporte(true);

      const affected = dg.propagar ? await checkBackPropagation(projectId) : [];
      if (affected.length > 0) setPropagationWarning(affected);
      else if (dg.pasarACompleted) { setMode("completed"); setShowReporte(true); }
    } catch {
      setSaveError("Error de conexión al guardar. Intenta de nuevo.");
    } finally {
      setIsSaving(false);
      setGenerandoDVS(false);
    }
  };

  const activeForm = mode === "editing" ? editForm : form;
  const setActiveForm = mode === "editing" ? setEditForm : (mode === "active" ? setForm : () => {});

  // ==========================================
  // RENDER
  // ==========================================

  // Moddulo project was hard-deleted — show recovery UI
  if (projectNotFound) {
    const pestAnalysisIdFromUrl =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("pest_analysis_id")
        : null;
    return (
      <OrphanRecoveryView
        pestAnalysisId={pestAnalysisIdFromUrl}
        deadProjectId={projectId}
      />
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">

      {/* ===== HEADER ===== */}
      <div className="shrink-0 px-3 sm:px-6 py-2 sm:py-3 border-b border-gray-eske-20 dark:border-white/10 bg-white-eske dark:bg-[#18324A]">
        {/* Fila 1: título + badge + descarga */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold uppercase tracking-widest text-bluegreen-eske dark:text-blue-eske-20 shrink-0">F2</span>
            <h1 className="text-sm sm:text-base font-bold text-black-eske dark:text-[#EAF2F8] truncate">Exploración</h1>
            {(() => {
              const insignia = insigniaF2({ f2Cerrada: m1.f2Cerrada, hayDvs: dvs !== null, editando: mode === "editing" });
              return insignia === "Lista" || insignia === "Cerrada" ? (
                <span className="shrink-0 text-xs font-medium px-1.5 py-0.5 bg-green-eske/20 text-green-eske-80 dark:text-green-eske-30 rounded-full">✓ {insignia}</span>
              ) : null;
            })()}
            {mode === "editing" && (
              <span className="shrink-0 text-xs font-medium px-1.5 py-0.5 bg-orange-eske/20 text-orange-eske-80 dark:text-orange-eske-20 rounded-full">Editando</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0 ml-2">
            <span className="text-xs hidden sm:block">
              {isSaving || generandoDVS ? (
                <span className="text-gray-eske-40 dark:text-[#6D8294]">{generandoDVS ? "Generando..." : "Guardando..."}</span>
              ) : saveError ? (
                <span className="text-red-eske-60 dark:text-red-eske-10 font-medium">⚠ {saveError}</span>
              ) : lastSaved ? (
                <span className="text-gray-eske-40 dark:text-[#6D8294]">✓ {lastSaved.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}</span>
              ) : null}
            </span>
            {saveError && !isSaving && !generandoDVS && (
              <span className="sm:hidden text-xs text-red-eske-60 dark:text-red-eske-10 font-medium" role="alert">⚠ Error al guardar</span>
            )}
            <PhaseDownloadMenu
              phaseId="exploracion"
              projectName={projectName}
              content={{
                // The line only goes with the finalized report; the PESTEL download carries the APPROVED copy when
                // the approval is valid (what M2–M5 read), not the working payload.
                reporte: (dvs ?? draftDVS) ? formatF2Report(dvs ?? draftDVS!, dvs ? m1.resumen?.trazabilidad : null) : null,
                pestel: (() => {
                  const copia = m1.resumen?.aprobacionValida ? m1.datos?.aprobacion?.mapa : undefined;
                  const mapa = copia ?? mapaPESTEL;
                  return mapa ? formatPestelAnalysis(mapa, m1.resumen?.trazabilidadPestel) : null;
                })(),
              }}
            />
          </div>
        </div>

        {/* Fila 2: 3 chips — idéntico a F1 */}
        {(() => {
          const btnBase = "px-2.5 py-1.5 border border-bluegreen-eske-60 dark:border-blue-eske-20 text-bluegreen-eske-60 dark:text-blue-eske-20 bg-transparent rounded-full text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed transition-colors hover:bg-bluegreen-eske/5 dark:hover:bg-blue-eske-20/10";
          const btnClose = "px-2.5 py-1.5 bg-bluegreen-eske-60 text-white-eske rounded-full text-xs font-semibold disabled:opacity-30 disabled:cursor-not-allowed transition-colors";

          return (
            <div className="mt-2">
              <div className="flex flex-wrap gap-1.5">
                {/* Chip 1: Reporte F2 / Cancelar */}
                {headerState === "editando" ? (
                  <button onClick={handleCancelEdit} className={btnBase}>Cancelar</button>
                ) : (
                  <button
                    onClick={() => setShowReporte(true)}
                    disabled={headerState === "en_progreso" || bloqueoAcciones !== null}
                    title={textoBloqueo}
                    className={btnBase}
                  >
                    Reporte F2
                  </button>
                )}

                {/* Chip 2: Editar análisis / Guardar cambios */}
                {headerState === "editando" ? (
                  <button onClick={handleSaveEdit} disabled={isSaving || generandoDVS} className={btnBase}>
                    {isSaving || generandoDVS ? "Guardando..." : "Guardar cambios"}
                  </button>
                ) : (
                  <button
                    onClick={handleStartEdit}
                    disabled={headerState === "en_progreso" || bloqueoEditar !== null || !puedeEditarMotores(m1.estado, motoresGeneradosM1)}
                    title={textoBloqueoEditar ?? (!puedeEditarMotores(m1.estado, motoresGeneradosM1) ? motivoSinEditarMotores(m1.estado, m1.f2Cerrada) ?? undefined : undefined)}
                    className={btnBase}
                  >
                    Editar análisis
                  </button>
                )}

                {/* Chip 3: Cerrar Fase 2 */}
                <button
                  onClick={handleOpenReview}
                  disabled={headerState !== "lista" || motivoCierre !== null || bloqueoAcciones !== null}
                  title={textoBloqueo ?? (motivoCierre !== null ? textoBotonCierreApagado(motivoCierre, puedeAprobar) : undefined)}
                  className={headerState === "lista" && motivoCierre === null && bloqueoAcciones === null ? btnClose : btnBase}
                >
                  Cerrar Fase 2
                </button>
              </div>

            </div>
          );
        })()}
        {/* Server check of «Nuevo análisis» / «Desvincular» (convención candidata: sin modal, el error va en la franja del
            encabezado —siempre visible, no depende del scroll—). Proceso: role=status; error: role=alert. */}
        {verificandoAccion !== null && (
          <p role="status" className="mt-2 text-xs text-red-eske-60 dark:text-red-eske-10">Verificando lo que se perdería…</p>
        )}
        {errorSondeo !== null && (
          <div role="alert" className="mt-2 flex items-start justify-between gap-3 rounded-lg border border-red-eske/30 bg-red-eske/10 px-3 py-2 text-xs text-red-eske-60 dark:text-red-eske-10">
            <span className="min-w-0">{errorSondeo.mensaje}</span>
            <span className="shrink-0 flex items-center gap-3">
              {errorSondeo.reintentable && (
                <button type="button" onClick={() => (errorSondeo.accion === "nuevo_analisis" ? void solicitarNuevoAnalisis() : void pedirDesvincular())} className="font-semibold hover:underline">
                  Reintentar
                </button>
              )}
              <button type="button" onClick={() => setErrorSondeo(null)} className="font-semibold hover:underline">Cerrar</button>
            </span>
          </div>
        )}
        {/* T5b: el import que no pudo hacerse (al volver de Centinela o «Vincular de nuevo»). Mismo markup y colores que la
            franja de arriba; role=alert. Con red/5xx ofrece «Reintentar»; un 4xx no escribió nada y solo se puede cerrar. */}
        {errorImport !== null && (
          <div role="alert" className="mt-2 flex items-start justify-between gap-3 rounded-lg border border-red-eske/30 bg-red-eske/10 px-3 py-2 text-xs text-red-eske-60 dark:text-red-eske-10">
            <span className="min-w-0">{errorImport.mensaje}</span>
            <span className="shrink-0 flex items-center gap-3">
              {errorImport.reintentable && (
                <button type="button" onClick={reintentarImport} disabled={importando || isRelinkingPestel} className="font-semibold hover:underline disabled:opacity-50 disabled:no-underline">
                  {importando || isRelinkingPestel ? "Reintentando…" : "Reintentar"}
                </button>
              )}
              <button type="button" onClick={cerrarErrorImport} className="font-semibold hover:underline">Cerrar</button>
            </span>
          </div>
        )}
      </div>

      {/* Invitación a completar F1 — hay análisis importado, F1 sin completar y F2 abierta. No es una alerta ni un bloqueo
          (los motores se generan igual): role=status, sin botón de cierre. */}
      {debeInvitarCompletarF1({ hayMapaPestel: !!mapaPESTEL, estadoF1: phaseStatusF1, f2Cerrada: m1.f2Cerrada }) && (
        <div
          role="status"
          className="shrink-0 flex items-center gap-2 px-4 py-2.5 bg-yellow-eske/10 border-l-4 border-yellow-eske text-sm"
        >
          <svg className="w-4 h-4 shrink-0 text-yellow-eske-70 dark:text-yellow-eske" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          </svg>
          <span className="text-black-eske dark:text-[#EAF2F8]">{TEXTO_INVITACION_F1}</span>
          <Link
            href={`/moddulo/proyecto/${projectId}/proposito`}
            className="ml-auto text-bluegreen-eske dark:text-blue-eske-20 underline text-xs shrink-0 hover:text-bluegreen-eske-60"
          >
            {BOTON_INVITACION_F1}
          </Link>
        </div>
      )}

      {/* ===== TABS MOBILE (solo cuando no está en landing) ===== */}
      {!showLanding && (
        <div className="lg:hidden shrink-0 flex border-b border-gray-eske-20 dark:border-white/10 bg-white-eske dark:bg-[#18324A]">
          {[
            { id: "chat" as const, label: mode === "editing" && dvs !== null ? "Editando motores" : showReporte && dvs !== null ? "Reporte F2" : mapaPESTEL !== null && mode !== "editing" ? "Motores" : "Chat" },
            { id: "form" as const, label: "Análisis PESTEL" },
          ].map(({ id, label }) => (
            <button key={id} onClick={() => setMobileTab(id)}
              className={`flex-1 py-2 text-xs font-semibold transition-colors border-b-2 ${
                mobileTab === id ? "border-bluegreen-eske text-bluegreen-eske dark:border-blue-eske-20 dark:text-blue-eske-20" : "border-transparent text-black-eske-20 dark:text-[#9AAEBE]"
              }`}>
              {label}
            </button>
          ))}
        </div>
      )}

      {/* ===== CONTENIDO PRINCIPAL ===== */}
      <div className="flex-1 flex overflow-hidden">

        {/* A1 — Landing page de F2 */}
        {showLanding && isLoaded && (
          <F2LandingView
            projectName={projectName}
            projectType={projectType}
            projectTerritory={projectTerritory}
            onComenzar={handleComenzarF2}
          />
        )}

        {/* Columnas de trabajo (ocultas cuando se muestra la landing) */}
        {!showLanding && (<>
        <div className={`flex-1 flex-col p-3 sm:p-4 overflow-hidden min-w-0 ${mobileTab === "chat" ? "flex" : "hidden lg:flex"}`}>

          {/* Reporte F2 — DVS finalizado */}
          {showReporte && dvs !== null && mode !== "editing" && bloqueoAcciones === null ? (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="shrink-0 mb-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    onClick={() => setShowReporte(false)}
                    className="flex items-center gap-1.5 text-sm font-medium text-bluegreen-eske dark:text-blue-eske-20 hover:text-bluegreen-eske/80 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                    Volver al chat
                  </button>
                  <div className="flex items-center gap-2">
                    {isRegeneratingReport ? (
                      <span className="text-xs text-black-eske-20 dark:text-[#6D8294]">Regenerando...</span>
                    ) : reporteAnterior ? (
                      <span className="text-xs text-brown-eske-60 dark:text-yellow-eske font-medium">
                        {m1.estado === "aprobado" ? ETIQUETA_REPORTE_VERSION_ANTERIOR : "Reporte del análisis anterior"}
                      </span>
                    ) : (
                      <span className="text-xs text-green-eske-60 dark:text-green-eske-30 font-medium">Reporte generado</span>
                    )}
                    <button
                      type="button"
                      onClick={() => void ejecutarReemplazo(null)}
                      disabled={isRegeneratingReport || isVerificandoReemplazo || reemplazoModal !== null}
                      className="text-xs font-medium text-bluegreen-eske-60 dark:text-blue-eske-20 underline-offset-2 hover:underline disabled:opacity-40 disabled:no-underline transition-colors focus-visible:outline focus-visible:outline-2"
                    >
                      {isVerificandoReemplazo ? "Verificando…" : "Reemplazar análisis finalizado…"}
                    </button>
                  </div>
                </div>
                {reporteAnterior && m1.estado !== "aprobado" && (
                  <p role="status" className="rounded-lg border border-yellow-eske/40 bg-yellow-eske/10 px-3 py-2 text-xs text-brown-eske-60 dark:text-yellow-eske">{textoReporteAnterior(puedeAprobar)}</p>
                )}
                {reporteAnterior && m1.estado === "aprobado" && borradorGuardado && (
                  <p role="status" className="rounded-lg border border-yellow-eske/40 bg-yellow-eske/10 px-3 py-2 text-xs text-brown-eske-60 dark:text-yellow-eske">
                    <button type="button" onClick={() => setShowReporte(false)} className="font-semibold underline underline-offset-2 hover:no-underline">
                      {ACCION_REVISAR_MOTORES_NUEVOS}
                    </button>
                  </p>
                )}
                {reportRegenError && (
                  <p role="alert" className="text-xs text-red-eske-60 dark:text-red-eske-10 text-right">{reportRegenError}</p>
                )}
              </div>
              <div className="flex-1 overflow-y-auto">
                <DVSView dvs={dvs} trazabilidad={m1.resumen?.trazabilidad} />
              </div>
            </div>

          /* Modo edición de motores — dvs existe y se está editando */
          ) : mode === "editing" && dvs !== null ? (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="shrink-0 mb-2 px-1">
                <p className="text-xs text-bluegreen-eske/60 dark:text-blue-eske-20/70">
                  Edita los motores y guarda los cambios para actualizar el reporte.
                </p>
              </div>
              <div className="flex-1 overflow-y-auto">
                <MotoresSequentialView
                  projectId={projectId}
                  draftDVS={draftDVS}
                  motorAprobaciones={motorAprobaciones}
                  isGenerating={false}
                  editMode={true}
                  onApprove={handleApproveMotor}
                  onDraftChange={setDraftDVS}
                  onSaveEdit={handleSaveMotorEdit}
                />
              </div>
            </div>

          /* Estado de carga — express path: Claude analizando entorno */
          ) : isExpressAnalyzing ? (
            <div className="flex-1 flex items-center justify-center p-4">
              <div className="bg-white-eske dark:bg-[#18324A] rounded-xl shadow-sm border border-gray-eske-20 dark:border-white/10 p-8 flex flex-col items-center gap-4 w-full max-w-md">
                <div className="w-10 h-10 border-4 border-bluegreen-eske border-t-transparent rounded-full animate-spin" aria-hidden />
                <div className="text-center">
                  <p className="font-semibold text-black-eske dark:text-[#EAF2F8]">Analizando con IA…</p>
                  <p className="text-sm text-black-eske dark:text-[#C7D6E0] mt-1">
                    Moddulo está procesando las 6 dimensiones PESTEL.
                  </p>
                  <p className="text-sm text-black-eske dark:text-[#C7D6E0]">
                    El proceso tarda varios minutos. Por favor, espera.
                  </p>
                  {elapsedSeconds > 0 && (
                    <p className="text-xs text-black-eske-20 dark:text-[#9AAEBE] mt-2">
                      Tiempo transcurrido:{" "}
                      {Math.floor(elapsedSeconds / 60) > 0 ? `${Math.floor(elapsedSeconds / 60)} min ` : ""}
                      {elapsedSeconds % 60} seg
                    </p>
                  )}
                </div>
                <div className="w-full max-w-xs h-1.5 bg-gray-eske-20 dark:bg-[#21425E] rounded-full overflow-hidden">
                  <div className="h-1.5 bg-bluegreen-eske rounded-full animate-pulse w-2/3" />
                </div>
              </div>
            </div>

          /* Estado B — mapaPESTEL disponible (con o sin DVS previo) */
          ) : mapaPESTEL !== null && mode !== "editing" ? (
            <div className="flex-1 flex flex-col overflow-hidden">
              {expressError === null && avisoExitoNuevoAnalisisVisible({ aviso: avisoNuevoAnalisis, estado: m1.estado, f2Cerrada: m1.f2Cerrada }) && (
                <div role="status" className="shrink-0 mb-3 flex items-start justify-between gap-3 rounded-lg border border-green-eske/30 bg-green-eske/10 px-3 py-2 text-xs text-green-eske-80 dark:text-green-eske-30">
                  <span className="min-w-0">{avisoNuevoAnalisis}</span>
                  <button type="button" onClick={() => setAvisoNuevoAnalisis(null)} aria-label="Cerrar aviso" className="shrink-0 font-semibold hover:underline">Cerrar</button>
                </div>
              )}
              {expressError !== null && (
                <div role="alert" className="shrink-0 mb-3 flex items-start justify-between gap-3 rounded-lg border border-red-eske/30 bg-red-eske/10 px-3 py-2 text-xs text-red-eske-60 dark:text-red-eske-10">
                  <span className="min-w-0">{expressError}</span>
                  <button type="button" onClick={() => setExpressError(null)} aria-label="Cerrar aviso" className="shrink-0 font-semibold hover:underline">Cerrar</button>
                </div>
              )}
              <div className="shrink-0 mb-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-black-eske dark:text-white">
                    Análisis por motores
                  </p>
                  <p className="text-xs text-black-eske-40 dark:text-[#9AAEBE]">
                    {subtituloAreaMotores(m1.estado, m1.f2Cerrada)}
                  </p>
                </div>
                {pestlVia === "pestel" && (pestProjectId || (pestPendienteId && !pendienteHuerfano)) && (
                  <div className="shrink-0 flex items-center gap-2">
                    <button
                      onClick={() => {
                        const dest = pestProjectId ? `/centinela/pestel/${pestProjectId}/analisis` : `/centinela/pestel/${pestPendienteId}/${pestCurrentStage !== null && pestCurrentStage >= 5 ? "analisis" : "datos"}`;
                        void salirHaciaCentinela(() => router.push(dest));
                      }}
                      disabled={verificandoSalida}
                      className="px-3 py-1.5 border border-bluegreen-eske-60 text-bluegreen-eske-60 dark:border-blue-eske-20 dark:text-blue-eske-20 rounded-lg text-xs font-semibold hover:bg-bluegreen-eske/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {verificandoSalida ? TEXTO_VERIFICANDO_SALIDA : "Regresar a PESTEL →"}
                    </button>
                    {pestProjectId && (<span className="flex items-center gap-0.5">
                      <button
                        onClick={() => void pedirDesvincular()}
                        // Fase 2 cerrada: el servidor siempre responde fase_cerrada, así que el botón se apaga con su motivo.
                        disabled={isUnlinkingPestel || verificandoAccion !== null || m1.f2Cerrada}
                        title={m1.f2Cerrada ? "La fase está cerrada" : undefined}
                        className="px-3 py-1.5 text-black-eske/50 dark:text-[#9AAEBE] text-xs font-medium hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                      >
                        {isUnlinkingPestel ? "Desvinculando…" : verificandoAccion === "desvincular" ? "Verificando…" : "Desvincular"}
                      </button>
                      <InfoTooltip
                        content="Rompe el vínculo de este proyecto con el análisis de Centinela PESTEL. El escaneo PESTEL actual (M1) y las secciones M2-M5 ya aprobadas se borran. Podrás regenerar vía el flujo express de Moddulo, o restaurar este mismo vínculo después."
                        placement="left"
                      />
                    </span>)}
                  </div>
                )}
              </div>
              {/* T4: una decisión pura (lib/moddulo/avisoOrigen): nada con la fase cerrada ni si no se pudo verificar.
                  Sin descarte: describe un estado del proyecto y se quita al actualizar el análisis. */}
              <AvisoOrigenPestel aviso={decidirAvisoOrigen({ origen: origenPestel, f2Cerrada: m1.f2Cerrada })} pestProjectId={pestProjectId} />
              {/* T7 C3: la nota de aprobación del analista (confianza baja); importaciones anteriores: «no disponible». */}
              {notaOrigen && mapaPESTEL && <NotaAprobacionOrigen v={notaOrigen.v} nota={notaOrigen.nota} />}
              {xpctoStaleChanges.length > 0 && (() => {
                // One pure decision (lib/moddulo/avisoXpcto): a Centinela M1 never depends on the XPCTO, an empty XPCTO
                // at import is not stale, no notice in a closed phase (provisional until Bloque 4) or while the M1 is
                // not approved (the gate would answer 409).
                const aviso = decidirAvisoXpcto({
                  kind: m1.kind,
                  hayMotores: motoresGeneradosM1,
                  camposCambiados: xpctoStaleChanges.map((d) => d.field),
                  f2Cerrada: m1.f2Cerrada,
                  m1Estado: m1.estado,
                });
                if (aviso === "ninguno") return null;
                const regenerarM1 = aviso === "regenerar_m1";
                return (
                  <div className="shrink-0 bg-yellow-eske-10 dark:bg-yellow-eske-80/10 border border-yellow-eske-30 dark:border-yellow-eske-60/40 rounded-lg p-3 mb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-black-eske dark:text-[#EAF2F8] mb-1">
                          {regenerarM1
                            ? "Cambios en el sujeto o capacidades requieren regenerar el análisis completo."
                            : "El XPCTO fue modificado en F1. El contraste con el entorno está desactualizado."}
                        </p>
                        <ul className="text-xs text-black-eske dark:text-[#C7D6E0] space-y-0.5">
                          {xpctoStaleChanges.slice(0, 3).map((d) => (
                            <li key={d.field}>
                              <span className="font-medium">{d.field}:</span>{" "}
                              {(() => {
                                const v = ventanaDeDiferencia(d.from, d.to);
                                return (
                                  <>
                                    <span className="line-through opacity-60" title={d.from}>{v.anterior}</span>
                                    {" → "}
                                    <span title={d.to}>{v.nuevo}</span>
                                  </>
                                );
                              })()}
                            </li>
                          ))}
                          {xpctoStaleChanges.length > 3 && (
                            <li className="opacity-60">+{xpctoStaleChanges.length - 3} campos más</li>
                          )}
                        </ul>
                        <p className="text-xs text-black-eske/50 dark:text-[#9AAEBE] mt-1.5">
                          {regenerarM1
                            ? "Se regenerará el escaneo PESTEL completo (M1) y el contraste XPCTO-Entorno."
                            : "El escaneo de fuentes no se repite — solo se actualiza el contraste XPCTO-Entorno."}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          if (regenerarM1) {
                            // Replaces M1: same notice (and server confirmation) as "Nuevo análisis".
                            setRegenKind("full");
                            solicitarNuevoAnalisis();
                          } else {
                            // Only the contrast against the XPCTO is refreshed; M1 (already
                            // approved) does not change, so its approval is kept.
                            // The list is NOT cleared here: it is recomputed from the project when the generation ends,
                            // so a failed generation keeps the notice (the contrast is still outdated).
                            setMotorAprobaciones({});
                            setRegenKind("partial");
                            void generarDraftDVS();
                          }
                        }}
                        disabled={isGeneratingMotors}
                        className="shrink-0 text-sm font-medium text-orange-eske hover:underline whitespace-nowrap disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed"
                      >
                        {regenerarM1 ? "Regenerar análisis completo ↺" : "Actualizar contraste XPCTO ↺"}
                      </button>
                    </div>
                  </div>
                );
              })()}
              {/* Ronda 13 (26-08-18) — propagación de cambios de territorio.
                  Banner separado del de XPCTO — siempre "regeneración
                  completa" (el territorio cambia las queries de búsqueda de
                  origen, no solo el contraste), sin camino "partial". */}
              {territorioStaleChanges.length > 0 && (
                <div className="shrink-0 bg-yellow-eske-10 dark:bg-yellow-eske-80/10 border border-yellow-eske-30 dark:border-yellow-eske-60/40 rounded-lg p-3 mb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-black-eske dark:text-[#EAF2F8] mb-1">
                        El territorio del proyecto cambió desde que se generó el Análisis PESTEL.
                      </p>
                      <ul className="text-xs text-black-eske dark:text-[#C7D6E0] space-y-0.5">
                        {territorioStaleChanges.slice(0, 3).map((d) => (
                          <li key={d.field}>
                            <span className="font-medium">{d.field}:</span>{" "}
                            {(() => {
                              const v = ventanaDeDiferencia(d.from, d.to);
                              return (
                                <>
                                  <span className="line-through opacity-60" title={d.from}>{v.anterior}</span>
                                  {" → "}
                                  <span title={d.to}>{v.nuevo}</span>
                                </>
                              );
                            })()}
                          </li>
                        ))}
                        {territorioStaleChanges.length > 3 && (
                          <li className="opacity-60">+{territorioStaleChanges.length - 3} campos más</li>
                        )}
                      </ul>
                      <p className="text-xs text-black-eske/50 dark:text-[#9AAEBE] mt-1.5">
                        Se regenerará el escaneo PESTEL completo (M1) con el territorio vigente.
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setRegenKind("full");
                        solicitarNuevoAnalisis();
                      }}
                      className="shrink-0 text-sm font-medium text-orange-eske hover:underline whitespace-nowrap"
                    >
                      Regenerar análisis ↺
                    </button>
                  </div>
                </div>
              )}
              {avisoActualizados && (
                <div role="status" className="shrink-0 mb-3 rounded-lg border border-green-eske/30 bg-green-eske/10 px-3 py-2 text-xs text-green-eske-80 dark:text-green-eske-30">
                  {textoMotoresActualizados(m1.resumen?.dimensionesEditadas ?? [])}
                </div>
              )}
              {textoProceso !== null && (
                <div role="status" className="shrink-0 mb-3 flex items-center gap-2.5 px-4 py-2.5 rounded-xl border border-bluegreen-eske-30 dark:border-bluegreen-eske/40 bg-bluegreen-eske/5 dark:bg-bluegreen-eske/10 text-xs text-red-eske-60 dark:text-red-eske-10">
                  <span className="w-3.5 h-3.5 border-2 border-bluegreen-eske border-t-transparent rounded-full animate-spin shrink-0" aria-hidden="true" />
                  {textoProceso}
                </div>
              )}
              <div className="flex-1 overflow-y-auto">
                {zonaCentro === "completo" ? (
                  <div className="rounded-xl p-6 border border-bluegreen-eske/30 bg-bluegreen-eske/5 dark:bg-bluegreen-eske/10">
                    <p className="text-xs font-bold uppercase tracking-wider text-bluegreen-eske-70 dark:text-blue-eske-20 mb-2">
                      Análisis de exploración completo
                    </p>
                    <p className="text-sm text-black-eske-40 dark:text-[#C5D8E8] leading-relaxed mb-5">
                      El Documento de Viabilidad Situacional está listo. Genera el Reporte F2
                      para revisar el análisis completo, edítalo si lo necesitas y, cuando estés
                      conforme, cierra la fase para avanzar a{" "}
                      <strong className="text-black-eske dark:text-[#EAF2F8]">F3 — Investigación</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowReporte(true)}
                      disabled={bloqueoAcciones !== null}
                      title={textoBloqueo}
                      className="px-5 py-2 bg-bluegreen-eske text-white rounded-full text-sm font-semibold hover:bg-bluegreen-eske/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Generar Reporte F2
                    </button>
                  </div>
                ) : zonaCentro === "mensaje" ? (
                  <div role="status" className="rounded-xl border border-gray-eske-20 dark:border-white/10 bg-white-eske dark:bg-[#18324A] p-6 text-center">
                    <p className="text-sm font-semibold text-black-eske dark:text-[#EAF2F8] mb-1">Motores M2–M5</p>
                    <p className="text-sm text-black-eske-20 dark:text-[#9AAEBE]">{mensajeAreaMotores(m1.estado, m1.f2Cerrada)}</p>
                  </div>
                ) : zonaCentro === "sin_generar" ? (
                  <div role="status" className="rounded-xl border border-gray-eske-20 dark:border-white/10 bg-white-eske dark:bg-[#18324A] p-6 text-center space-y-3">
                    <p className="text-sm font-semibold text-black-eske dark:text-[#EAF2F8]">M1 aprobado, motores sin generar</p>
                    <p className="text-sm text-black-eske-20 dark:text-[#9AAEBE]">Usa «Reintentar generación», en el panel «Análisis PESTEL», para generar M2–M5.</p>
                    <p className="text-xs text-black-eske-20 dark:text-[#9AAEBE]">{TEXTO_CAUTELA_RECARGA}</p>
                  </div>
                ) : (
                  <MotoresSequentialView
                    projectId={projectId}
                    draftDVS={draftDVS}
                    motorAprobaciones={motorAprobaciones}
                    isGenerating={isGeneratingMotors}
                    generationError={motorGenerationError}
                    onRetry={generarDraftDVS}
                    generandoDesde={generandoMotoresDesde}
                    onRevisarEstado={revisarEstadoMotores}
                    retryLabel={regenKind === "partial" ? "Reintentar actualización" : "Reintentar generación"}
                    onApprove={handleApproveMotor}
                    onDraftChange={setDraftDVS}
                    onSaveEdit={handleSaveMotorEdit}
                  />
                )}
              </div>
            </div>

          /* Error express — análisis falló, mostrar panel con Reintentar */
          ) : expressError !== null ? (
            <div className="flex-1 flex items-center justify-center p-4">
              <div className="bg-white-eske dark:bg-[#18324A] rounded-xl shadow-sm border border-red-eske/20 dark:border-red-eske/30 p-8 flex flex-col items-center gap-4 w-full max-w-md">
                <div className="w-10 h-10 rounded-full bg-red-eske/20 flex items-center justify-center">
                  <svg className="w-5 h-5 text-red-eske-60 dark:text-red-eske-20" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                  </svg>
                </div>
                <div className="text-center">
                  <p className="font-semibold text-black-eske dark:text-[#EAF2F8]">Análisis no completado</p>
                  <p className="text-sm text-black-eske-20 dark:text-[#9AAEBE] mt-1">{expressError}</p>
                </div>
                <button
                  onClick={() => { setExpressError(null); solicitarNuevoAnalisis(); }}
                  className="px-4 py-2 bg-bluegreen-eske text-white-eske rounded-lg text-sm font-medium hover:bg-bluegreen-eske/90 transition-colors"
                >
                  Reintentar análisis express
                </button>
                <button
                  onClick={() => setExpressError(null)}
                  className="text-xs text-black-eske-20 dark:text-[#9AAEBE] hover:text-black-eske dark:hover:text-[#EAF2F8] transition-colors"
                >
                  Volver al chat
                </button>
              </div>
            </div>

          /* Estado A — chat (sin mapaPESTEL o en modo edición) */
          ) : (
            <div className="flex-1 flex flex-col overflow-hidden gap-3">
              <ModduloChat
                phaseId="exploracion"
                projectId={projectId}
                currentFormData={currentFormData}
                xpctoContext={xpctoContext}
                onDataExtracted={handleDataExtracted}
                onMessagesChange={setChatMessages}
                className="flex-1 overflow-hidden"
                renderAfterWelcome={null}
              />
              {/* Botón PESTEL — posición inferior */}
              {(dvs === null || pestlVia === "pestel") && mode !== "editing" && (
                <div className="shrink-0 flex justify-end">
                  <button
                    onClick={pestlVia === "pestel" && pestDestinoId
                      ? () => {
                          const dest = pestCurrentStage !== null && pestCurrentStage >= 5
                            ? `/centinela/pestel/${pestDestinoId}/analisis`
                            : `/centinela/pestel/${pestDestinoId}/datos`;
                          void salirHaciaCentinela(() => router.push(dest));
                        }
                      : irAPestelConAviso}
                    disabled={verificandoSalida || !!(pestlVia === "pestel" && pestDestinoId && pestStageLoading)}
                    className="px-3 py-2 border border-bluegreen-eske-60 text-bluegreen-eske-60 dark:border-blue-eske-20 dark:text-blue-eske-20 rounded-lg text-xs font-semibold hover:bg-bluegreen-eske/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {verificandoSalida
                      ? TEXTO_VERIFICANDO_SALIDA
                      : pestlVia === "pestel" && pestDestinoId
                        ? pestStageLoading ? <span className="text-red-eske">Cargando…</span> : "Regresar a PESTEL →"
                        : "Abrir PESTEL"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Columna derecha: formulario PEST-L */}
        <div className={`flex-col w-full lg:w-80 xl:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-gray-eske-20 dark:border-white/10 overflow-hidden bg-gray-eske-10/50 dark:bg-[#112230] ${mobileTab === "form" ? "flex" : "hidden lg:flex"}`}>
          <ExplorationFormPanel
            form={activeForm}
            onChange={setActiveForm}
            activeSection={activeSection}
            onSectionChange={setActiveSection}
            readOnly={mode === "completed"}
            projectType={projectType}
            sefixData={sefixData}
            mapaPESTEL={mapaPESTEL}
            isAnalyzing={isExpressAnalyzing}
            pestProjectId={pestProjectId}
            pestPendienteId={pestPendienteId}
            pendienteArchivado={pendienteArchivado}
            pendienteHuerfano={pendienteHuerfano}
            pestCurrentStage={pestCurrentStage}
            cancelandoPendiente={isCancelandoPendiente}
            onCancelarPendiente={() => { setCancelPendienteError(null); setShowCancelPendiente(true); }}
            onNuevoAnalisis={pestProjectId === null ? solicitarNuevoAnalisis : undefined}
            verificando={verificandoAccion !== null}
            onEditarNarrativas={() => void m1.pedirReabrir()}
            m1={m1}
            motoresGenerados={motoresGeneradosM1}
            generandoMotores={isGeneratingMotors}
            onReintentarGeneracion={() => void generarDraftDVS()}
            lastUnlinkedPestAnalysisId={lastUnlinkedPestAnalysisId}
            onRelinkPestel={handleRelinkPestel}
            isRelinkingPestel={isRelinkingPestel}
            onLinkExisting={() => setShowLinkExistingPicker(true)}
            onAnalizarConPESTEL={irAPestelConAviso}
            verificandoSalida={verificandoSalida}
            onIrACentinela={(destino) => void salirHaciaCentinela(() => router.push(destino))}
            esMexico={esMexico}
            webElectoralData={webElectoralData}
            webElectoralLoading={webElectoralLoading}
          />
        </div>
        </>)}
      </div>

      {/* Nuevo análisis: lines from the real state (or the server's, when it answered a 409) */}
      {nuevoModal && (
        <ModalM1
          texto={textoModalM1("nuevo_analisis", impactoPantalla, { lineasServidor: nuevoModal.lineasServidor })}
          aviso={nuevoModal.aviso}
          confirmarUnaVez
          onCancelar={() => setNuevoModal(null)}
          onConfirmar={() => {
            const huella = nuevoModal.huella;
            setNuevoModal(null);
            setRegenKind("full");
            // C4c-0b-3: the ONLY place that authorizes a call to the model.
            void handleGenerarDVS({ huella, autorizarIA: true });
          }}
        />
      )}

      {/* Editar narrativas (reabrir M1): the lines and the fingerprint come from the server (H15) */}
      {m1.reabrirModal && (
        <ModalM1
          texto={textoModalM1("reabrir", impactoPantalla, { lineasServidor: m1.reabrirModal.lineas })}
          aviso={m1.reabrirModal.aviso}
          error={m1.reabrirModal.error}
          ocupado={m1.reabrirModal.ocupado}
          onCancelar={() => m1.setReabrirModal(null)}
          onConfirmar={() => void m1.confirmarReabrir()}
        />
      )}

      {/* Desvincular de Centinela PESTEL: se descartan M1, el borrador de motores y sus aprobaciones */}
      {showConfirmUnlink && (
        <ModalM1
          texto={textoModalM1("desvincular", impactoPantalla, { lineasServidor: unlinkServidor?.lineas })}
          aviso={unlinkServidor?.aviso ?? null}
          error={unlinkError}
          ocupado={isUnlinkingPestel}
          onCancelar={() => { setShowConfirmUnlink(false); setUnlinkError(null); setUnlinkServidor(null); }}
          onConfirmar={handleUnlinkPestel}
        />
      )}

      {/* T5b: aviso al salir hacia Centinela (solo con algo que reemplazar, o si no se pudo verificar) */}
      {modalSalida && (
        <ModalM1
          texto={textoModalSalida(modalSalida.decision)}
          aviso={null}
          error={null}
          ocultarCierre={false}
          ocupado={false}
          onCancelar={() => setModalSalida(null)}
          onConfirmar={() => { const d = modalSalida.destino; setModalSalida(null); d(); }}
        />
      )}

      {/* T5: cancelar el vínculo pendiente (sin H15) */}
      {showCancelPendiente && (
        <ModalM1
          texto={textoModalPendiente({ archivado: pendienteArchivado, huerfano: pendienteHuerfano })}
          aviso={null}
          error={cancelPendienteError}
          ocultarCierre={false}
          ocupado={isCancelandoPendiente}
          onCancelar={() => { setShowCancelPendiente(false); setCancelPendienteError(null); }}
          onConfirmar={() => void handleCancelarPendiente()}
        />
      )}

      {/* Modal confirmación reemplazo — mapaPESTEL existente viene de otra fuente */}
      {pendingReplaceConfirm && (
        <ModalM1
          texto={textoModalM1("vincular", impactoPantalla, {
            lineasServidor: pendingReplaceConfirm.lineas,
            origenCambio: pendingReplaceConfirm.motivo === "analisis_cambio",
            // T7 C2: las razones reales del gate de origen; sin repetir lo que ya dice el aviso de origen de T4.
            avisosOrigen: pendingReplaceConfirm.origen
              ? avisosDeOrigenParaModal(
                  pendingReplaceConfirm.origen.razones,
                  origenPestel?.estado,
                  (() => { const av = decidirAvisoOrigen({ origen: origenPestel, f2Cerrada: false }); return av.tipo === "version_nueva" ? av.texto : null; })()
                )
              : undefined,
          })}
          aviso={pendingReplaceConfirm.aviso}
          error={errorReplace}
          ocultarCierre={errorReplace !== null && errorReplaceAmbiguo}
          ocupado={isConfirmingReplace}
          onCancelar={() => {
            setErrorReplace(null);
            setErrorReplaceAmbiguo(false);
            // Cancelling the AUTOMATIC import removes the parameter from the URL, or F5 would ask again.
            const limpia = urlAlCancelarImport(pendingReplaceConfirm.source, window.location.href);
            if (limpia) router.replace(limpia, { scroll: false });
            setPendingReplaceConfirm(null);
          }}
          onConfirmar={handleConfirmReplace}
        />
      )}

      {/* Picker: vincular a un análisis PESTEL existente (upgrade express→Centinela) */}
      {showLinkExistingPicker && (
        <LinkExistingPestelModal
          projectId={projectId}
          projectType={projectType}
          projectTerritory={projectTerritory}
          impacto={impactoPantalla}
          onClose={() => setShowLinkExistingPicker(false)}
        />
      )}

      {/* Modal de revisión al cerrar */}
      {showReview && (
        <PhaseTransitionReview
          phaseId="exploracion"
          nextPhaseId="investigacion"
          xpcto={xpcto ?? {}}
          risks={[]}
          onConfirm={handleClosePhase}
          onCancel={() => { setShowReview(false); setCloseError(null); }}
          isSubmitting={isClosingPhase}
          errorMessage={closeError}
          dvsChecklist={dvsChecklist.length > 0 ? dvsChecklist : undefined}
        />
      )}

      {reemplazoModal && (
        <ReemplazarAnalisisModal
          modo={reemplazoModal.modo}
          variante={reemplazoModal.variante}
          eliminados={reemplazoModal.eliminados}
          lineas={reemplazoModal.lineas}
          motivoBloqueo={reemplazoModal.motivoBloqueo}
          aviso={reemplazoModal.aviso}
          onConfirmar={() => {
            const huella = reemplazoModal.huella;
            if (!huella) return;
            if (reemplazoModal.variante === "guardar") void guardarEdicionDvs(huella);
            else if (reemplazoModal.variante === "finalizar") void handleApproveMotor("M5", huella);
            else void ejecutarReemplazo(huella);
          }}
          onCancelar={() => setReemplazoModal(null)}
        />
      )}

      {/* Modal back-propagation */}
      {propagationWarning.length > 0 && (
        <BackPropagationModal
          affectedPhases={propagationWarning}
          onDismiss={() => { setPropagationWarning([]); setMode("completed"); }}
        />
      )}
    </div>
  );
}

// ==========================================
// PANEL DEL FORMULARIO PEST-L
// ==========================================

function SkeletonDimension() {
  return (
    <div className="space-y-3 animate-pulse py-1">
      <div className="h-4 w-20 bg-gray-eske-20 dark:bg-white/10 rounded" />
      <div className="h-3 w-full bg-gray-eske-10 dark:bg-white/5 rounded" />
      <div className="h-3 w-4/5 bg-gray-eske-10 dark:bg-white/5 rounded" />
      <div className="h-3 w-3/5 bg-gray-eske-10 dark:bg-white/5 rounded" />
      <div className="mt-3 h-8 w-full bg-gray-eske-10 dark:bg-white/5 rounded-lg" />
      <div className="h-8 w-full bg-gray-eske-10 dark:bg-white/5 rounded-lg" />
    </div>
  );
}

function ExplorationFormPanel({
  form, onChange, activeSection, onSectionChange, readOnly, projectType, sefixData, mapaPESTEL,
  isAnalyzing = false, onNuevoAnalisis, verificando = false, pestProjectId,
  pestPendienteId = null, pendienteArchivado = false, pendienteHuerfano = false, pestCurrentStage = null, cancelandoPendiente = false, onCancelarPendiente,
  lastUnlinkedPestAnalysisId, onRelinkPestel, isRelinkingPestel, onLinkExisting, onAnalizarConPESTEL, verificandoSalida = false, onIrACentinela,
  esMexico, webElectoralData, webElectoralLoading,
  onEditarNarrativas, m1, motoresGenerados, generandoMotores, onReintentarGeneracion,
}: {
  form: ExplorationForm;
  onChange: (f: ExplorationForm) => void;
  activeSection: PestlSection;
  onSectionChange: (s: PestlSection) => void;
  readOnly: boolean;
  projectType: ProjectType;
  sefixData: SefixData | null;
  mapaPESTEL: MapaPESTEL | null;
  isAnalyzing?: boolean;
  onNuevoAnalisis?: () => void;
  /** A server check («what would be lost?») is running: the actions that start one are off. */
  verificando?: boolean;
  pestProjectId?: string | null;
  /** T5: proyecto PESTEL en preparación (vínculo pendiente, sin análisis importado). */
  pestPendienteId?: string | null;
  pendienteArchivado?: boolean;
  pendienteHuerfano?: boolean;
  pestCurrentStage?: number | null;
  cancelandoPendiente?: boolean;
  onCancelarPendiente?: () => void;
  lastUnlinkedPestAnalysisId?: string | null;
  onRelinkPestel?: () => void;
  isRelinkingPestel?: boolean;
  onLinkExisting?: () => void;
  onAnalizarConPESTEL?: () => void;
  /** T5b: una verificación previa a salir hacia Centinela está en curso. */
  verificandoSalida?: boolean;
  onIrACentinela?: (destino: string) => void;
  esMexico: boolean;
  webElectoralData: WebContextResult | null;
  webElectoralLoading: boolean;
  /** M1 review (edit / approve / reopen), see useM1Revision. */
  m1: M1Revision;
  onEditarNarrativas?: () => void;
  motoresGenerados: boolean;
  generandoMotores: boolean;
  onReintentarGeneracion: () => void;
}) {
  const fieldClass =
    "w-full px-3 py-2 text-sm font-normal rounded-lg border border-gray-eske-20 dark:border-white/10 " +
    "focus:outline-none focus:ring-2 focus:ring-bluegreen-eske/30 focus:border-bluegreen-eske " +
    "text-black-eske dark:text-[#EAF2F8] bg-white-eske dark:bg-[#112230] " +
    "disabled:bg-gray-eske-10 dark:disabled:bg-[#21425E] disabled:text-black-eske-10 dark:disabled:text-[#9AAEBE] " +
    "placeholder:text-gray-eske-40 dark:placeholder:text-[#6D8294] resize-none";

  // Menú kebab — consolida "Analizar con PESTEL" / "Nuevo análisis" /
  // "Vincular con análisis independiente" (mismo patrón que app/moddulo/page.tsx).
  const [kebabOpen, setKebabOpen] = useState(false);
  const kebabRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!kebabOpen) return;
    function onOutsideClick(e: MouseEvent) {
      if (kebabRef.current && !kebabRef.current.contains(e.target as Node)) {
        setKebabOpen(false);
      }
    }
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, [kebabOpen]);

  // M1 review: pencil refs (focus goes back to the pencil after saving / cancelling), the footer
  // and the per-dimension editor props. Decisions come from lib/moddulo/pantallaM1.
  const lapizRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const { dimParaFoco, consumirFoco } = m1;
  useEffect(() => {
    if (!dimParaFoco) return;
    lapizRefs.current[dimParaFoco]?.focus();
    consumirFoco();
  }, [dimParaFoco, consumirFoco]);
  const kebabM1 = opcionesKebabM1({ kind: m1.kind, estado: m1.estado, f2Cerrada: m1.f2Cerrada, vinculo: pestProjectId ? "vinculado" : pestPendienteId ? "pendiente" : "sin_pestel" });
  const pie = pieM1({
    estado: m1.estado,
    f2Cerrada: m1.f2Cerrada,
    kind: m1.kind,
    aprobadoEn: m1.datos?.aprobacion?.en,
    motoresSinGenerarServidor: m1.resumen?.motoresSinGenerar ?? false,
    motoresGenerados,
    dimensionesConCambios: m1.cambiosSinGuardar,
    aprobando: m1.aprobando,
    generando: generandoMotores,
    creadoEn: m1.datos?.creadoEn,
    recuperadoDe: m1.datos?.recuperadoDe,
  });
  const renderM1 = (code: string) => {
    const dim = mapaPESTEL![code]!;
    const entradas = Object.entries(m1.datos?.ediciones ?? {}).filter(([ruta]) => ruta.startsWith(`${code}.`));
    const ultima = entradas.map(([, e]) => aFecha(e?.en)?.getTime() ?? 0).reduce((a, b) => Math.max(a, b), 0);
    return (
      <TripartiteSignalsPanel
        dim={dim}
        edicion={{
          puede: m1.permiso.puede,
          editando: !!m1.borradores[code],
          borrador: m1.borradores[code] ?? null,
          guardando: m1.guardando === code,
          error: m1.errorDim[code] ?? null,
          editado: dimensionEditada(m1.datos?.ediciones, mapaPESTEL ?? undefined, code),
          tooltipEditado: tooltipEditado(ultima ? new Date(ultima) : null),
          confirmarRestaurar: m1.confirmarRestaurar === code,
          onEditar: () => m1.iniciarEdicion(code),
          onCambiar: (patch) => m1.cambiarBorrador(code, patch),
          onGuardar: () => void m1.guardarEdicion(code),
          onCancelar: () => m1.cancelarEdicion(code),
          onPedirRestaurar: () => m1.setConfirmarRestaurar(code),
          onCancelarRestaurar: () => m1.setConfirmarRestaurar(null),
          onRestaurar: () => void m1.restaurar(code),
          lapizRef: (el) => { lapizRefs.current[code] = el; },
        }}
      />
    );
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-3 py-2 border-b border-gray-eske-20 dark:border-white/10 bg-white-eske dark:bg-[#18324A] flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-widest text-black-eske-40 dark:text-[#9AAEBE]">Análisis PESTEL</h2>
        {m1.f2Cerrada ? (
          m1.permiso.puede ? null : <span className="text-xs text-black-eske-20 dark:text-[#6D8294]">Solo lectura</span>
        ) : pestProjectId ? (
          <Link
            href={`/centinela/pestel/${pestProjectId}/analisis`}
            className="text-xs text-bluegreen-eske dark:text-blue-eske-20 hover:underline font-medium"
          >
            Ver en Centinela →
          </Link>
        ) : lastUnlinkedPestAnalysisId && onRelinkPestel && kebabM1.vincularDeNuevo ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRelinkPestel}
              disabled={isRelinkingPestel}
              className="text-xs text-bluegreen-eske dark:text-blue-eske-20 hover:underline font-medium disabled:opacity-50"
            >
              {isRelinkingPestel ? "Vinculando…" : "Vincular de nuevo ↺"}
            </button>
            {onNuevoAnalisis && kebabM1.nuevoAnalisis && (
              <button
                type="button"
                onClick={onNuevoAnalisis}
                disabled={verificando}
                className="text-xs text-black-eske-20 dark:text-[#9AAEBE] hover:underline disabled:opacity-50"
              >
                Nuevo análisis
              </button>
            )}
          </div>
        ) : onNuevoAnalisis && kebabM1.hayOpciones ? (
          <div className="relative shrink-0" ref={kebabRef}>
            <button
              type="button"
              aria-label="Opciones de análisis PESTEL"
              onClick={() => setKebabOpen((o) => !o)}
              className="flex items-center justify-center w-7 h-7 rounded-md text-black-eske-20 dark:text-[#9AAEBE]
                hover:bg-gray-eske-10 dark:hover:bg-white/5 transition-colors"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <circle cx="8" cy="3" r="1.5" />
                <circle cx="8" cy="8" r="1.5" />
                <circle cx="8" cy="13" r="1.5" />
              </svg>
            </button>
            {kebabOpen && (
              <div
                className="absolute right-0 top-full mt-1 w-56 max-w-[calc(100vw-1.5rem)] bg-white-eske dark:bg-[#1E3A52]
                  rounded-lg shadow-lg border border-gray-eske-20 dark:border-white/10 py-1 z-20"
              >
                {onAnalizarConPESTEL && kebabM1.analizarConPestel && (
                  <button
                    type="button"
                    onClick={() => { setKebabOpen(false); onAnalizarConPESTEL(); }}
                    className="w-full text-left px-3 py-2 text-sm font-medium text-bluegreen-eske dark:text-blue-eske-20 hover:bg-gray-eske-10 dark:hover:bg-white/5 transition-colors"
                  >
                    Analizar con PESTEL
                  </button>
                )}
                {kebabM1.nuevoAnalisis && (
                  <button
                    type="button"
                    onClick={() => { setKebabOpen(false); onNuevoAnalisis(); }}
                    disabled={verificando}
                    className="w-full text-left px-3 py-2 text-sm text-black-eske-20 dark:text-[#C7D6E0] hover:bg-gray-eske-10 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
                  >
                    Nuevo análisis ↺
                  </button>
                )}
                {onLinkExisting && kebabM1.vincularIndependiente && (
                  <button
                    type="button"
                    onClick={() => { setKebabOpen(false); onLinkExisting(); }}
                    className="w-full text-left px-3 py-2 text-sm text-black-eske-20 dark:text-[#C7D6E0] hover:bg-gray-eske-10 dark:hover:bg-white/5 transition-colors"
                  >
                    Vincular con análisis independiente
                  </button>
                )}
                {kebabM1.editarNarrativas && onEditarNarrativas && (
                  <button
                    type="button"
                    onClick={() => { setKebabOpen(false); onEditarNarrativas(); }}
                    className="w-full text-left px-3 py-2 text-sm text-black-eske-20 dark:text-[#C7D6E0] hover:bg-gray-eske-10 dark:hover:bg-white/5 transition-colors"
                  >
                    Editar narrativas
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <span className="text-xs text-black-eske-20 dark:text-[#6D8294]">Auto-rellena via chat</span>
        )}
      </div>

      {/* T5: vínculo PENDIENTE con Centinela (proyecto PESTEL en preparación, aún sin importar) */}
      {!pestProjectId && pestPendienteId && onCancelarPendiente && (
        <PendientePestel
          pestelId={pestPendienteId}
          etapa={pestCurrentStage}
          archivado={pendienteArchivado}
          huerfano={pendienteHuerfano}
          f2Cerrada={m1.f2Cerrada}
          cancelando={cancelandoPendiente}
          onCancelar={onCancelarPendiente}
          verificandoSalida={verificandoSalida}
          onIrACentinela={onIrACentinela}
        />
      )}

      {/* Tabs de secciones */}
      <div className="shrink-0 flex overflow-x-auto border-b border-gray-eske-20 dark:border-white/10 bg-white-eske dark:bg-[#18324A]">
        {PESTL_SECTIONS.map((sec) => {
          const filled = isSectionFilled(form, sec.id);
          const hasSignals = sec.dimCode && mapaPESTEL?.[sec.dimCode];
          return (
            <button key={sec.id} onClick={() => onSectionChange(sec.id)}
              className={`shrink-0 px-3 py-2 text-xs font-semibold transition-colors border-b-2 flex items-center gap-1 ${
                activeSection === sec.id
                  ? "border-bluegreen-eske text-bluegreen-eske dark:border-blue-eske-20 dark:text-blue-eske-20"
                  : "border-transparent text-black-eske-20 dark:text-[#9AAEBE] hover:text-black-eske dark:hover:text-[#EAF2F8]"
              }`}>
              <span className="hidden sm:inline">{sec.label}</span>
              <span className="sm:hidden">{sec.short}</span>
              {isAnalyzing
                ? <span className="w-1.5 h-1.5 rounded-full bg-gray-eske-30 dark:bg-white/20 animate-pulse shrink-0" />
                : sec.dimCode && m1.cambiosSinGuardar.includes(sec.dimCode)
                ? <span className="w-1.5 h-1.5 rounded-full bg-yellow-eske shrink-0" title="Cambios sin guardar" aria-label="Cambios sin guardar" />
                : hasSignals
                  ? <span className="w-1.5 h-1.5 rounded-full bg-orange-eske shrink-0" title="Esta dimensión tiene análisis" />
                  : filled && <span className="w-1.5 h-1.5 rounded-full bg-bluegreen-eske shrink-0" />
              }
            </button>
          );
        })}
      </div>

      {/* Contenido de la sección */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {activeSection === "politico" && (
          isAnalyzing ? <SkeletonDimension /> :
          mapaPESTEL?.["P"] ? (
            <div className="space-y-4">
              {renderM1("P")}
              {(projectType === "electoral" || projectType === "gubernamental") && (
                <div className="border-t border-gray-eske-20 dark:border-white/10 pt-3">
                  <p className="text-xs font-semibold text-black-eske-40 dark:text-[#9AAEBE] uppercase tracking-wider mb-2">
                    Contexto Electoral
                  </p>
                  {esMexico
                    ? sefixData && <SefixWidget data={sefixData} projectType={projectType} />
                    : <WebElectoralWidget data={webElectoralData} loading={webElectoralLoading} />
                  }
                </div>
              )}
            </div>
          ) : (
            <PoliticoSection form={form} onChange={onChange} readOnly={readOnly} fieldClass={fieldClass} projectType={projectType} sefixData={sefixData} esMexico={esMexico} webElectoralData={webElectoralData} webElectoralLoading={webElectoralLoading} />
          )
        )}
        {activeSection === "economico" && (
          isAnalyzing ? <SkeletonDimension /> :
          mapaPESTEL?.["E"] ? (
            renderM1("E")
          ) : (
            <SimpleDimSection
              title="Entorno Económico"
              hint={projectType === "gubernamental"
                ? "Recursos públicos, presupuesto, condiciones que afectan la gestión"
                : "Condiciones económicas que impactan la viabilidad y el electorado"}
              contexto={form.pestl.economico.contexto}
              senales={form.pestl.economico.senalesCriticas}
              onCtx={(v) => onChange({ ...form, pestl: { ...form.pestl, economico: { ...form.pestl.economico, contexto: v } } })}
              onSen={(v) => onChange({ ...form, pestl: { ...form.pestl, economico: { ...form.pestl.economico, senalesCriticas: v } } })}
              readOnly={readOnly} fieldClass={fieldClass}
            />
          )
        )}
        {activeSection === "social" && (
          isAnalyzing ? <SkeletonDimension /> :
          mapaPESTEL?.["S"] ? (
            renderM1("S")
          ) : (
            <SimpleDimSection
              title="Entorno Social"
              hint={projectType === "electoral"
                ? "Demografía, preferencias e identidades del electorado"
                : projectType === "ciudadano"
                ? "Bases sociales, capacidad de movilización, tejido asociativo"
                : "Percepción ciudadana, demandas sociales y cohesión"}
              contexto={form.pestl.social.contexto}
              senales={form.pestl.social.senalesCriticas}
              onCtx={(v) => onChange({ ...form, pestl: { ...form.pestl, social: { ...form.pestl.social, contexto: v } } })}
              onSen={(v) => onChange({ ...form, pestl: { ...form.pestl, social: { ...form.pestl.social, senalesCriticas: v } } })}
              readOnly={readOnly} fieldClass={fieldClass}
            />
          )
        )}
        {activeSection === "tecnologico" && (
          isAnalyzing ? <SkeletonDimension /> :
          mapaPESTEL?.["T"] ? (
            renderM1("T")
          ) : (
            <SimpleDimSection
              title="Entorno Tecnológico"
              hint="Infraestructura digital, redes sociales dominantes, herramientas disponibles"
              contexto={form.pestl.tecnologico.contexto}
              senales={form.pestl.tecnologico.senalesCriticas}
              onCtx={(v) => onChange({ ...form, pestl: { ...form.pestl, tecnologico: { ...form.pestl.tecnologico, contexto: v } } })}
              onSen={(v) => onChange({ ...form, pestl: { ...form.pestl, tecnologico: { ...form.pestl.tecnologico, senalesCriticas: v } } })}
              readOnly={readOnly} fieldClass={fieldClass}
            />
          )
        )}
        {activeSection === "ecologico" && (
          isAnalyzing ? <SkeletonDimension /> :
          mapaPESTEL?.["Ec"] ? (
            renderM1("Ec")
          ) : (
            <SimpleDimSection
              title="Entorno Ecológico"
              hint="Riesgos ambientales, normativa ecológica, impacto en territorio y comunidades"
              contexto={form.pestl.ecologico.contexto}
              senales={form.pestl.ecologico.senalesCriticas}
              onCtx={(v) => onChange({ ...form, pestl: { ...form.pestl, ecologico: { ...form.pestl.ecologico, contexto: v } } })}
              onSen={(v) => onChange({ ...form, pestl: { ...form.pestl, ecologico: { ...form.pestl.ecologico, senalesCriticas: v } } })}
              readOnly={readOnly} fieldClass={fieldClass}
            />
          )
        )}
        {activeSection === "legal" && (
          isAnalyzing ? <SkeletonDimension /> :
          mapaPESTEL?.["L"] ? (
            renderM1("L")
          ) : (
            <SimpleDimSection
              title="Entorno Legal"
              hint={projectType === "legislativo"
                ? "Marco normativo, bloques parlamentarios, requisitos de coalición o mayoría"
                : "Marco jurídico electoral, plazos legales, restricciones y oportunidades normativas"}
              contexto={form.pestl.legal.contexto}
              senales={form.pestl.legal.senalesCriticas}
              onCtx={(v) => onChange({ ...form, pestl: { ...form.pestl, legal: { ...form.pestl.legal, contexto: v } } })}
              onSen={(v) => onChange({ ...form, pestl: { ...form.pestl, legal: { ...form.pestl.legal, senalesCriticas: v } } })}
              readOnly={readOnly} fieldClass={fieldClass}
            />
          )
        )}
      </div>

      {/* Pie fijo del M1: estado + Aprobar / Reintentar generación / Reabrir (Centinela) */}
      {!isAnalyzing && (
      <M1Pie
        pie={pie}
        errorAprobar={m1.errorAprobar}
        aviso={m1.avisoAprobar}
        errorReabrir={m1.errorReabrir}
        reabriendo={m1.verificandoReabrir}
        onAprobar={() => void m1.aprobar()}
        onReintentarGeneracion={onReintentarGeneracion}
        onReabrir={() => void m1.pedirReabrir()}
      />
      )}
    </div>
  );
}

// ==========================================
// SEÑALES TRIPARTITAS (C4)
// ==========================================

/** What the M1 panel needs to edit ONE dimension (see useM1Revision / lib/moddulo/pantallaM1). */
interface EdicionDimensionM1 {
  puede: boolean;
  editando: boolean;
  borrador: { narrativa: string; clasificacion: string } | null;
  guardando: boolean;
  error: string | null;
  editado: boolean;
  tooltipEditado: string;
  confirmarRestaurar: boolean;
  onEditar: () => void;
  onCambiar: (patch: Partial<{ narrativa: string; clasificacion: string }>) => void;
  onGuardar: () => void;
  onCancelar: () => void;
  onPedirRestaurar: () => void;
  onCancelarRestaurar: () => void;
  onRestaurar: () => void;
  lapizRef: (el: HTMLButtonElement | null) => void;
}

function TripartiteSignalsPanel({ dim, edicion }: { dim: F2DimensionPESTEL; edicion?: EdicionDimensionM1 }) {
  const CLASIF_COLORS: Record<string, string> = {
    OPORTUNIDAD: "bg-green-eske-20 text-green-eske-80 dark:bg-green-eske/20 dark:text-[#7BC47C]",
    NEUTRAL: "bg-[#FFF2CC] text-[#816000] dark:bg-yellow-eske/20 dark:text-yellow-eske",
    AMENAZA: "bg-red-eske-20 text-red-eske-80 dark:bg-orange-eske/20 dark:text-orange-eske",
  };
  const editando = !!edicion?.editando && !!edicion.borrador;
  const idNarrativa = `m1-narrativa-${dim.code}`;
  const idClasificacion = `m1-clasificacion-${dim.code}`;
  const btn = "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-black-eske dark:text-white">{dim.label}</span>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${CLASIF_COLORS[dim.clasificacion] ?? CLASIF_COLORS.NEUTRAL}`}>
          {dim.clasificacion}
        </span>
        {dim.ajuste && (
          <span className="text-[11px] font-medium px-1.5 py-0.5 rounded border border-brown-eske-60/50 bg-brown-eske-60/10 text-brown-eske-80 dark:border-yellow-eske/30 dark:bg-yellow-eske/10 dark:text-yellow-eske">
            Ajustado por el analista
          </span>
        )}
        {edicion?.editado && (
          <span
            title={edicion.tooltipEditado}
            className="text-[11px] font-medium px-1.5 py-0.5 rounded border border-bluegreen-eske-60 text-bluegreen-eske-60 dark:border-blue-eske-20 dark:text-blue-eske-20"
          >
            Editado
          </span>
        )}
        {dim.confidence !== undefined && (
          <span className="text-xs text-black-eske-20 dark:text-[#9AAEBE]" title="Confianza del análisis generado por la IA; no se edita.">
            {dim.ajuste ? `${ROTULO_CONFIANZA_IA} (de la clasificación original)` : ROTULO_CONFIANZA_IA}: {dim.confidence}%
          </span>
        )}
        {edicion?.puede && !editando && (
          <button
            type="button"
            ref={edicion.lapizRef}
            onClick={edicion.onEditar}
            aria-label={`Editar narrativa de ${dim.label}`}
            title="Editar narrativa y clasificación"
            className="ml-auto flex items-center justify-center w-6 h-6 rounded-md text-black-eske-20 dark:text-[#9AAEBE] hover:bg-gray-eske-10 dark:hover:bg-white/5 focus-visible:outline focus-visible:outline-2"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
            </svg>
          </button>
        )}
      </div>

      {editando && edicion && edicion.borrador ? (
        <div
          className="space-y-2 rounded-lg border border-bluegreen-eske-60/40 dark:border-blue-eske-20/30 p-2.5"
          onKeyDown={(e) => {
            if (e.key === "Escape" && !edicion.guardando) {
              e.stopPropagation();
              edicion.onCancelar();
            }
          }}
        >
          <div>
            <label htmlFor={idClasificacion} className="block text-xs font-semibold text-black-eske-20 dark:text-[#C7D6E0] mb-1">Clasificación</label>
            <select
              id={idClasificacion}
              value={edicion.borrador.clasificacion}
              disabled={edicion.guardando}
              onChange={(e) => edicion.onCambiar({ clasificacion: e.target.value })}
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-gray-eske-20 dark:border-white/10 bg-white-eske dark:bg-[#112230] text-black-eske dark:text-[#EAF2F8] focus-visible:outline focus-visible:outline-2"
            >
              <option value="OPORTUNIDAD">OPORTUNIDAD</option>
              <option value="NEUTRAL">NEUTRAL</option>
              <option value="AMENAZA">AMENAZA</option>
            </select>
          </div>
          <div>
            <label htmlFor={idNarrativa} className="block text-xs font-semibold text-black-eske-20 dark:text-[#C7D6E0] mb-1">Narrativa</label>
            <AutoResizeTextarea
              id={idNarrativa}
              value={edicion.borrador.narrativa}
              onChange={(v) => edicion.onCambiar({ narrativa: v })}
              disabled={edicion.guardando}
              autoFocus
              minRows={6}
              maxRows={16}
              maxLength={MAX_TEXTO_EDICION}
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-gray-eske-20 dark:border-white/10 bg-white-eske dark:bg-[#112230] text-black-eske dark:text-[#EAF2F8] focus-visible:outline focus-visible:outline-2"
            />
            <p className="text-[11px] text-black-eske-20 dark:text-[#9AAEBE] mt-0.5">Separa los párrafos con una línea en blanco.</p>
          </div>
          {edicion.error && (
            <p role="alert" className="text-xs text-red-eske-60 dark:text-red-eske-10 leading-relaxed">{edicion.error}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={edicion.onGuardar} disabled={edicion.guardando} className={`${btn} bg-bluegreen-eske-60 text-white-eske hover:bg-bluegreen-eske-70`}>
              {edicion.guardando ? "Guardando…" : "Guardar"}
            </button>
            <button type="button" onClick={edicion.onCancelar} disabled={edicion.guardando} className={`${btn} border border-gray-eske-30 dark:border-white/20 text-black-eske-20 dark:text-[#C7D6E0] hover:bg-gray-eske-10 dark:hover:bg-white/5`}>
              Cancelar
            </button>
            {edicion.editado && !edicion.confirmarRestaurar && (
              <button type="button" onClick={edicion.onPedirRestaurar} disabled={edicion.guardando} className="text-xs text-bluegreen-eske-60 dark:text-blue-eske-20 underline-offset-2 hover:underline disabled:opacity-50 focus-visible:outline focus-visible:outline-2">
                Restaurar texto original
              </button>
            )}
          </div>
          {edicion.confirmarRestaurar && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-yellow-eske/10 border border-yellow-eske/30 px-2.5 py-2 text-xs text-brown-eske-60 dark:text-yellow-eske">
              <span>¿Restaurar el texto original? Se perderá tu edición.</span>
              <button type="button" onClick={edicion.onRestaurar} disabled={edicion.guardando} className={`${btn} bg-orange-eske-60 text-white-eske hover:bg-orange-eske-70`}>Restaurar</button>
              <button type="button" onClick={edicion.onCancelarRestaurar} className={`${btn} border border-gray-eske-30 dark:border-white/20 text-black-eske-20 dark:text-[#C7D6E0]`}>Cancelar</button>
            </div>
          )}
        </div>
      ) : (
        <>
          {dim.ajuste && <AjusteAnalista ajuste={dim.ajuste} />}
          {dim.ajuste && dim.narrativa && (
            <p className="text-xs font-semibold text-black-eske-20 dark:text-[#C7D6E0]">Narrativa de la IA (previa al ajuste)</p>
          )}
          {dim.narrativa && (
            <div className="text-xs text-black-eske-40 dark:text-[#C5D8E8] space-y-2">
              {dim.narrativa.split("\n\n").filter(Boolean).map((para, i) => (
                <p key={i}>{para.trim()}</p>
              ))}
            </div>
          )}
          {edicion?.error && (
            <p role="alert" className="text-xs text-red-eske-60 dark:text-red-eske-10 leading-relaxed">{edicion.error}</p>
          )}
        </>
      )}

      <SenalesGrupo
        title="Señales favorables"
        signals={dim.senalesFavorables}
        colorClass="text-green-eske-70 dark:text-[#7BC47C]"
        summaryClass="border border-green-eske-30 dark:border-green-eske/20"
      />
      <SenalesGrupo
        title="Señales adversas"
        signals={dim.senalesAdversas}
        colorClass="text-red-eske-70 dark:text-orange-eske"
        summaryClass="border border-red-eske-20 dark:border-orange-eske/30"
      />
      <SenalesGrupo
        title="Señales inciertas"
        signals={dim.senalesInciertas}
        colorClass="text-brown-eske-60 dark:text-yellow-eske"
        summaryClass="border border-yellow-eske/40 dark:border-yellow-eske/20"
      />
    </div>
  );
}

// ==========================================
// SECCIÓN POLÍTICO
// ==========================================

function PoliticoSection({ form, onChange, readOnly, fieldClass, projectType, sefixData, esMexico, webElectoralData, webElectoralLoading }: {
  form: ExplorationForm; onChange: (f: ExplorationForm) => void;
  readOnly: boolean; fieldClass: string; projectType: ProjectType;
  sefixData: SefixData | null;
  esMexico: boolean;
  webElectoralData: WebContextResult | null;
  webElectoralLoading: boolean;
}) {
  const hint = projectType === "legislativo"
    ? "Bloques parlamentarios, presidencias de comisión, alianzas y oposición"
    : projectType === "electoral"
    ? "Partidos, coaliciones, figuras clave y estructura de la competencia electoral"
    : "Actores gubernamentales, grupos de presión y dinámica de poder institucional";

  const upd = (patch: Partial<ExplorationForm["pestl"]["politico"]>) =>
    onChange({ ...form, pestl: { ...form.pestl, politico: { ...form.pestl.politico, ...patch } } });

  return (
    <div className="space-y-3">
      {esMexico
        ? sefixData && <SefixWidget data={sefixData} projectType={projectType} />
        : <WebElectoralWidget data={webElectoralData} loading={webElectoralLoading} />
      }
      <SectionField label="Contexto político general" hint={hint}>
        <AutoResizeTextarea value={form.pestl.politico.contexto}
          onChange={(v) => upd({ contexto: v })} disabled={readOnly}
          placeholder="Describe el panorama político del territorio y su relevancia para el proyecto..."
          minRows={3} maxRows={8} className={fieldClass} />
      </SectionField>
      <SectionField label="Actores clave">
        <AutoResizeTextarea value={form.pestl.politico.actoresClave}
          onChange={(v) => upd({ actoresClave: v })} disabled={readOnly}
          placeholder="¿Quiénes tienen influencia política real en este proyecto? (personas, partidos, organizaciones)"
          minRows={2} maxRows={6} className={fieldClass} />
      </SectionField>
      <SectionField label="Actores de veto" hint="Actores con capacidad real de bloqueo">
        <AutoResizeTextarea value={form.pestl.politico.actoresVeto}
          onChange={(v) => upd({ actoresVeto: v })} disabled={readOnly}
          placeholder="¿Quiénes pueden bloquear el proyecto y por qué razón?"
          minRows={2} maxRows={6} className={fieldClass} />
      </SectionField>
      <SectionField label="Señales críticas">
        <AutoResizeTextarea value={form.pestl.politico.senalesCriticas}
          onChange={(v) => upd({ senalesCriticas: v })} disabled={readOnly}
          placeholder="Alertas u oportunidades políticas identificadas en el entorno..."
          minRows={2} maxRows={5} className={fieldClass} />
      </SectionField>
    </div>
  );
}

// ==========================================
// SECCIÓN GENÉRICA (E, S, T, Ec, L)
// ==========================================

function SimpleDimSection({ title, hint, contexto, senales, onCtx, onSen, readOnly, fieldClass }: {
  title: string; hint: string; contexto: string; senales: string;
  onCtx: (v: string) => void; onSen: (v: string) => void;
  readOnly: boolean; fieldClass: string;
}) {
  return (
    <div className="space-y-3">
      <SectionField label={title} hint={hint}>
        <AutoResizeTextarea value={contexto} onChange={onCtx} disabled={readOnly}
          placeholder={`Describe el contexto de ${title.toLowerCase()} y su impacto en el proyecto...`}
          minRows={4} maxRows={10} className={fieldClass} />
      </SectionField>
      <SectionField label="Señales críticas">
        <AutoResizeTextarea value={senales} onChange={onSen} disabled={readOnly}
          placeholder="Alertas u oportunidades identificadas en esta dimensión..."
          minRows={2} maxRows={5} className={fieldClass} />
      </SectionField>
    </div>
  );
}

// ==========================================
// COMPONENTES DE UTILIDAD
// ==========================================

function SectionField({ label, hint, required, children }: {
  label: string; hint?: string; required?: boolean; children: React.ReactNode;
}) {
  return (
    <div>
      <label className="text-xs font-semibold text-black-eske-40 dark:text-[#9AAEBE] block mb-1">
        {label}{required && <span className="ml-1 text-red-eske dark:text-red-eske-20">*</span>}
      </label>
      {hint && <p className="text-xs text-gray-eske-40 dark:text-[#6D8294] mb-1">{hint}</p>}
      {children}
    </div>
  );
}

function AutoResizeTextarea({ value, onChange, disabled, placeholder, minRows = 2, maxRows = 10, className = "", id, autoFocus, maxLength }: {
  value: string; onChange: (v: string) => void; disabled?: boolean;
  placeholder?: string; minRows?: number; maxRows?: number; className?: string;
  id?: string; autoFocus?: boolean; maxLength?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const lh = parseInt(getComputedStyle(el).lineHeight) || 20;
    el.style.height = Math.min(Math.max(el.scrollHeight, lh * minRows + 16), lh * maxRows + 16) + "px";
  }, [value, minRows, maxRows]);

  return (
    <textarea ref={ref} id={id} autoFocus={autoFocus} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)}
      disabled={disabled} placeholder={placeholder} rows={minRows}
      className={`resize-none overflow-y-auto ${className}`} />
  );
}

// ==========================================
// MODAL BACK-PROPAGATION
// ==========================================

// ==========================================
// PICKER: VINCULAR A ANÁLISIS PESTEL EXISTENTE (upgrade express→Centinela)
// ==========================================
// Dirección inversa del picker de ModduloButton.tsx (PESTEL→Moddulo): aquí el
// usuario navega desde un proyecto Moddulo de origen express y elige un
// proyecto PESTEL de Centinela ya existente para vincularlo. Reutiliza el
// mismo endpoint link-moddulo/route.ts sin cambios — es agnóstico a qué lado
// lo invoca — y la misma lógica de compatibilidad tipo/territorio.

// checkTerritoryMatchInverse local fue consolidada 26-08-13 en
// lib/moddulo/linkCompatibility.ts (checkTerritoryMatch) — auditada contra
// esta versión antes de fusionar: el cuerpo era idéntico, la única
// diferencia real era que esta aceptaba ambos parámetros como nullable
// (projectTerritory puede ser null si el proyecto Moddulo no tiene
// territorio configurado). La versión consolidada ya adoptó esa firma más
// permisiva, así que el alias de abajo es un import directo, sin wrapper.
type TerritoryMatchKind = TerritoryMatch;
const checkTerritoryMatchInverse = checkTerritoryMatch;

type PestelPickerProject = {
  id: string;
  nombre: string;
  tipo: ProjectType;
  territorio?: Territorio;
  status?: string;
};

function LinkExistingPestelModal({ projectId, projectType, projectTerritory, impacto, onClose }: {
  projectId: string;
  projectType: ProjectType;
  projectTerritory: Territorio | null;
  /** Real M1 state: decides whether a confirmation step (what is lost) is needed. */
  impacto: EstadoParaImpactoM1;
  onClose: () => void;
}) {
  const dialogRef = useFocusTrap(true) as React.RefObject<HTMLDivElement>;
  useEscapeKey(true, onClose);
  // H15 step: lists what the link replaces (same lines as the server). The server asks for the
  // confirmation from commit 4; a 409 brings ITS lines and fingerprint and the step is shown again.
  const necesitaM1 = requiereConfirmacionM1(impacto, "vincular");
  const [m1Target, setM1Target] = useState<PestelPickerProject | null>(null);
  const [m1Server, setM1Server] = useState<{ lineas?: string[]; huella: string | null; aviso: string | null; sinAnalisis?: boolean } | null>(null);
  const [forzarTerritorio, setForzarTerritorio] = useState(false);
  const [projects, setProjects] = useState<(PestelPickerProject & { tipoOk: boolean; territoryMatch: TerritoryMatchKind })[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<(PestelPickerProject & { territoryMatch: TerritoryMatchKind }) | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/centinela/pestel/project", { credentials: "include" });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { projects: PestelPickerProject[] };
        const enriched = (data.projects ?? [])
          .filter((p) => p.status !== "archived")
          .map((p) => ({
            ...p,
            tipoOk: p.tipo === projectType,
            territoryMatch: checkTerritoryMatchInverse(projectTerritory, p.territorio),
          }));
        enriched.sort((a, b) => {
          const scoreA = !a.tipoOk ? 3 : a.territoryMatch === "exact" ? 0 : a.territoryMatch === "approximate" ? 1 : 2;
          const scoreB = !b.tipoOk ? 3 : b.territoryMatch === "exact" ? 0 : b.territoryMatch === "approximate" ? 1 : 2;
          return scoreA - scoreB;
        });
        setProjects(enriched);
      } catch {
        setFetchError("No se pudieron cargar los proyectos PESTEL.");
      } finally {
        setLoading(false);
      }
    })();
  }, [projectType, projectTerritory]);

  async function doLink(target: PestelPickerProject, force: boolean, confirmar?: { huella: string | null }) {
    setLinking(true);
    setLinkError(null);
    try {
      const res = await fetch(`/api/centinela/pestel/project/${target.id}/link-moddulo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          modduloProjectId: projectId,
          forceLink: force,
          ...(confirmar ? { confirmar: true, ...(confirmar.huella ? { huella: confirmar.huella } : {}) } : {}),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { sourceAnalysisId?: string };
        onClose();
        // H-V124: a full load. `router.push` to this same page kept the old state on screen (the replaced analysis and its buttons).
        window.location.assign(
          `/moddulo/proyecto/${projectId}/exploracion${data.sourceAnalysisId ? `?pest_analysis_id=${data.sourceAnalysisId}` : ""}`
        );
        return;
      }
      const err = (await res.json()) as { error?: string; message?: string; lineas?: string[]; huella?: string; sinAnalisis?: boolean; razones?: unknown };
      if (res.status === 409 && (err.error === "reemplazo_requiere_confirmacion" || err.error === "reemplazo_huella_vencida")) {
        setForzarTerritorio(force);
        setM1Server({
          lineas: Array.isArray(err.lineas) ? err.lineas : undefined,
          huella: typeof err.huella === "string" ? err.huella : null,
          sinAnalisis: err.sinAnalisis === true,
          aviso: err.error === "reemplazo_huella_vencida" ? "El estado del análisis cambió. No se vinculó nada: revisa lo que se perderá y confirma de nuevo." : null,
        });
        setM1Target(target);
        return;
      }
      // H-V123: the origin gate cannot be confirmed here yet; say its reasons instead of «try again».
      const razonesOrigen = res.status === 409 ? leerRazonesOrigen(err.razones) : undefined;
      if (razonesOrigen) {
        setM1Target(null);
        setM1Server(null);
        setLinkError(mensajeOrigenSinConfirmacionEnSelector(razonesOrigen));
        return;
      }
      setLinkError(mensajeRechazoVincularCentinela({ status: res.status, codigo: err.error }) ?? err.message ?? "No se pudo vincular. Intenta de nuevo.");
    } catch {
      setLinkError("Error de conexión. Intenta de nuevo.");
    } finally {
      setLinking(false);
      setConfirmTarget(null);
    }
  }

  function handleSelect(target: PestelPickerProject & { tipoOk: boolean; territoryMatch: TerritoryMatchKind }) {
    if (!target.tipoOk) return;
    setLinkError(null);
    if (target.territoryMatch !== "exact") {
      setConfirmTarget(target);
    } else if (necesitaM1) {
      setForzarTerritorio(false);
      setM1Server(null);
      setM1Target(target);
    } else {
      doLink(target, false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Vincular con análisis independiente" className="bg-white-eske dark:bg-[#18324A] rounded-xl shadow-xl w-full max-w-md flex flex-col max-h-[80vh]">
        <div className="flex items-center justify-between p-5 border-b border-gray-eske-20 dark:border-white/10 shrink-0">
          <h3 className="font-semibold text-black-eske-20 dark:text-[#C7D6E0] text-base">
            Vincular con análisis independiente
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-7 h-7 flex items-center justify-center rounded-md text-black-eske-20 hover:text-black-eske hover:bg-gray-eske-10 dark:hover:bg-white/10 transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
              <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {m1Target && (() => {
          // C4c-0b: before the server answers the screen promises nothing; afterwards the server's lines rule.
          const t = m1Server
            ? textoModalM1("vincular", impacto, { nombre: m1Target.nombre, lineasServidor: m1Server.lineas, sinAnalisis: m1Server.sinAnalisis })
            : textoPrimerPasoVincular(m1Target.nombre);
          return (
            <div className="p-5 flex flex-col gap-3">
              <p className="font-semibold text-sm text-black-eske dark:text-[#EAF2F8]">{t.titulo}</p>
              {m1Server?.aviso && (
                <p role="status" className="text-sm rounded-lg px-3 py-2 bg-yellow-eske/10 border border-yellow-eske/30 text-brown-eske-60 dark:text-yellow-eske">{m1Server.aviso}</p>
              )}
              {t.intro.map((x, i) => <p key={i} className="text-sm text-black-eske-10 dark:text-[#C7D6E0]">{x}</p>)}
              {t.lineas.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-sm text-black-eske-10 dark:text-[#C7D6E0]">
                  {t.lineas.map((l, i) => <li key={i}>{l}</li>)}
                </ul>
              )}
              {t.cierre && <p className="text-sm text-black-eske-10 dark:text-[#C7D6E0]">{t.cierre}</p>}
              {linkError && <p role="alert" className="text-sm text-red-eske-60 dark:text-red-eske-10">{linkError}</p>}
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => { setM1Target(null); setM1Server(null); setLinkError(null); }}
                  disabled={linking}
                  className="px-4 py-2 text-sm font-medium text-black-eske-20 dark:text-[#C7D6E0] hover:underline disabled:opacity-50"
                >
                  {t.cancelar}
                </button>
                <button
                  type="button"
                  onClick={() => doLink(m1Target, forzarTerritorio, { huella: m1Server?.huella ?? null })}
                  disabled={linking}
                  className="px-4 py-2 text-sm font-medium bg-orange-eske-60 text-white-eske rounded-lg hover:bg-orange-eske-70 transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  {linking && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden />}
                  {t.confirmar}
                </button>
              </div>
            </div>
          );
        })()}

        {confirmTarget && (
          <div className="p-5 flex flex-col gap-4">
            <div className="flex gap-2.5 p-3 rounded-lg bg-yellow-eske/10 border border-yellow-eske/30 text-sm leading-snug text-yellow-eske-80 dark:text-yellow-eske/90">
              <svg className="shrink-0 mt-0.5 w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
              <span>
                {confirmTarget.territoryMatch === "approximate"
                  ? explicarTerritorioApproximate(compararTerritorios(projectTerritory, confirmTarget.territorio).relacion)
                  : `El análisis es de "${confirmTarget.territorio?.nombre ?? "territorio no especificado"}", pero este proyecto cubre "${projectTerritory?.nombre ?? "territorio no especificado"}".`}
              </span>
            </div>
            {linkError && <p className="text-sm text-red-eske">{linkError}</p>}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => { setConfirmTarget(null); setLinkError(null); }}
                disabled={linking}
                className="px-4 py-2 text-sm font-medium text-gray-eske-60 hover:text-gray-eske-80 transition-colors disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (necesitaM1) {
                    setForzarTerritorio(true);
                    setM1Server(null);
                    setM1Target(confirmTarget);
                    setConfirmTarget(null);
                  } else {
                    doLink(confirmTarget, true);
                  }
                }}
                disabled={linking}
                className="px-4 py-2 text-sm font-medium bg-orange-eske text-white rounded-lg hover:bg-orange-eske-60 transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                {linking && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                Vincular de todas formas
              </button>
            </div>
          </div>
        )}

        {!confirmTarget && !m1Target && (
          <div className="overflow-y-auto flex-1 p-2">
            {loading && (
              <div className="flex justify-center py-8">
                <div className="w-6 h-6 border-2 border-bluegreen-eske border-t-transparent rounded-full animate-spin" />
              </div>
            )}
            {fetchError && <p className="text-sm text-red-eske text-center py-8">{fetchError}</p>}
            {!loading && !fetchError && projects.length === 0 && (
              <p className="text-sm text-black-eske-20 dark:text-[#9AAEBE] text-center py-8">
                No tienes proyectos PESTEL en Centinela todavía.
              </p>
            )}
            {linkError && (
              <div className="mx-2 mb-2 p-3 rounded-lg bg-red-eske/10 border border-red-eske/20 text-sm text-red-eske">
                {linkError}
              </div>
            )}
            {projects.map((p) => {
              const disabled = !p.tipoOk || linking;
              const showWarning = p.tipoOk && p.territoryMatch !== "exact";
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelect(p)}
                  disabled={disabled}
                  className={`w-full text-left px-4 py-3 rounded-lg transition-colors flex items-start gap-3 ${
                    disabled ? "opacity-40 cursor-not-allowed" : "hover:bg-gray-eske-10 dark:hover:bg-white/5 cursor-pointer"
                  }`}
                  title={!p.tipoOk ? `Tipo incompatible: el análisis es "${p.tipo}" y este proyecto es "${projectType}"` : undefined}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <span className="font-medium text-sm text-gray-eske-80 dark:text-[#C7D6E0] truncate">{p.nombre}</span>
                      {showWarning && <span className="shrink-0 text-yellow-eske text-xs" aria-label="Diferencia de territorio">⚠</span>}
                    </div>
                    <p className="text-xs text-black-eske-20 dark:text-[#9AAEBE] mt-0.5 truncate">
                      {p.tipo}{p.territorio?.nombre ? ` · ${p.territorio.nombre}` : ""}
                    </p>
                    {!p.tipoOk && <p className="text-xs text-gray-eske-40 mt-0.5">Tipo incompatible con este proyecto</p>}
                  </div>
                  {p.tipoOk && !linking && (
                    <svg className="shrink-0 mt-0.5 w-4 h-4 text-gray-eske-30 dark:text-[#9AAEBE]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function BackPropagationModal({ affectedPhases, onDismiss }: {
  affectedPhases: PhaseId[]; onDismiss: () => void;
}) {
  const NAMES: Record<PhaseId, string> = {
    proposito: "Propósito", exploracion: "Exploración", investigacion: "Investigación",
    diagnostico: "Diagnóstico", estrategia: "Diseño Estratégico", tactica: "Diseño Táctico",
    gerencia: "Gerencia", seguimiento: "Seguimiento", evaluacion: "Evaluación",
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black-eske/50">
      <div className="bg-white-eske dark:bg-[#18324A] rounded-2xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-orange-eske/20 dark:bg-orange-eske/30 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5 text-orange-eske-60 dark:text-orange-eske-20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
          </div>
          <div>
            <h2 className="font-bold text-black-eske dark:text-[#EAF2F8]">Cambios con impacto en fases posteriores</h2>
            <p className="text-sm text-black-eske-10 dark:text-[#C7D6E0] mt-1">Los cambios en la Exploración pueden afectar las decisiones tomadas en las siguientes fases:</p>
          </div>
        </div>
        <ul className="space-y-2 mb-5">
          {affectedPhases.map((id) => (
            <li key={id} className="flex items-center gap-2 text-sm text-black-eske-10 dark:text-[#C7D6E0] bg-orange-eske/10 dark:bg-orange-eske/20 px-3 py-2 rounded-lg">
              <svg className="w-4 h-4 text-orange-eske dark:text-orange-eske-20 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
              {NAMES[id]}
            </li>
          ))}
        </ul>
        <p className="text-xs text-black-eske-20 dark:text-[#9AAEBE] mb-5 leading-relaxed">
          Moddulo ha guardado los cambios. Revisa el trabajo de cada fase afectada para asegurarte de que las decisiones sigan siendo consistentes con el nuevo análisis.
        </p>
        <button onClick={onDismiss}
          className="w-full py-2.5 bg-bluegreen-eske text-white-eske rounded-lg text-sm font-medium hover:bg-bluegreen-eske/90 transition-colors">
          Entendido — revisar las fases afectadas
        </button>
      </div>
    </div>
  );
}

// ==========================================
// SEFIX WIDGET
// ==========================================

function EleccionCard({
  eleccion,
  isPrimary,
}: {
  eleccion: SefixEleccion;
  isPrimary: boolean;
}) {
  const fmtN = (n: number) =>
    n >= 1_000_000
      ? `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`
      : n >= 1_000
      ? `${(n / 1_000).toFixed(0)}K`
      : String(n);

  const { resultados, label, granularity } = eleccion;

  const wrapCls = isPrimary
    ? "rounded-lg border border-bluegreen-eske/20 bg-bluegreen-eske/5 p-3 space-y-2"
    : "rounded-lg border border-gray-eske-20 dark:border-white/10 bg-gray-eske-10/50 dark:bg-[#112230] p-3 space-y-1.5";
  const headerCls = isPrimary
    ? "text-xs font-bold uppercase tracking-widest text-bluegreen-eske dark:text-blue-eske-20"
    : "text-xs font-semibold uppercase tracking-wider text-black-eske-40 dark:text-[#C7D6E0]";

  return (
    <div className={wrapCls}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className={headerCls}>
            {label}{resultados ? ` ${resultados.anio}` : ""}
          </p>
          {granularity && (
            <p className="text-xs text-black-eske-40 dark:text-[#C7D6E0] mt-0.5">{granularity}</p>
          )}
        </div>
        {isPrimary && <span className="text-xs text-gray-eske-40 dark:text-[#6D8294] shrink-0">INE · DERFE</span>}
      </div>

      {!resultados ? (
        <p className="text-xs text-gray-eske-40 dark:text-[#6D8294] italic">Datos no disponibles</p>
      ) : (
        <div className="bg-white-eske dark:bg-[#21425E] rounded-lg px-2.5 py-2 space-y-1.5">
          <div className="flex gap-3 flex-wrap">
            {resultados.partidos.slice(0, 3).map((p) => (
              <div key={p.partido} className="text-xs">
                <span className="font-bold text-black-eske dark:text-[#EAF2F8]">{p.partido}</span>
                <span className="ml-1 text-black-eske-40 dark:text-[#9AAEBE]">{p.porcentaje}%</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-black-eske-40 dark:text-[#6D8294]">
            Participación: {resultados.participacion}%
            {isPrimary && resultados.totalVotos > 0 && ` · ${fmtN(resultados.totalVotos)} votos`}
          </p>
        </div>
      )}
    </div>
  );
}

// ── Padrón label helpers ───────────────────────────────────────────────────────

function romanToInt(s: string): number | null {
  const map: Record<string, number> = {
    I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000,
  };
  if (!/^[IVXLCDM]+$/.test(s)) return null;
  let result = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = map[s[i]], next = map[s[i + 1]];
    result += next && next > cur ? -cur : cur;
  }
  return result;
}

function parseCveDistritoFed(
  territory: import("@/types/pestel.types").Territorio
): string | null {
  if (territory.cve_distrito && /^\d+$/.test(territory.cve_distrito)) {
    return territory.cve_distrito;
  }
  const haystack = (territory.municipio ?? "") + " " + (territory.nombre ?? "");
  const m = haystack.match(/Distrito\s+Electoral\s+Federal\s+([IVX\d]+)/i);
  if (!m) return null;
  const raw = m[1].toUpperCase();
  if (/^\d+$/.test(raw)) return raw;
  const n = romanToInt(raw);
  return n !== null ? String(n) : null;
}

function nivelEquivalente(a?: string, b?: string): boolean {
  const norm = (n?: string) => (n === "distrito" ? "distrito_federal" : n);
  return norm(a) === norm(b);
}

function buildPadronLabel(territory: import("@/types/pestel.types").Territorio | null, estado: string): string {
  if (!territory) return estado.toUpperCase();
  const nivel = territory.nivel;

  if (nivel === "nacional") return "NACIONAL";
  if (nivel === "estatal") return (territory.estado ?? estado).toUpperCase();

  if (nivel === "municipal") {
    const mun = (territory.municipio ?? territory.nombre).toUpperCase();
    const abrev = abreviaturaEstado(territory.estado ?? estado)
      ?? (territory.estado ?? estado).slice(0, 3).toUpperCase() + ".";
    return `${mun}, ${abrev}`;
  }

  // distrito_federal | distrito_local | distrito (legacy)
  // NOTE: parsing depends on the user having followed the standard format
  // "Distrito Electoral Federal/Local {num} con cabecera en {ciudad}".
  // If the free-text field was filled differently, the fallback returns
  // the raw text uppercased — acceptable degradation, not an error.
  const haystack = territory.municipio ?? territory.nombre ?? "";
  const fallback  = territory.nombre ?? "";

  const fedRe = /Distrito\s+Electoral\s+Federal\s+([IVX\d]+)(?:\s+con\s+cabecera\s+en\s+([^,]+))?/i;
  const locRe = /Distrito\s+Electoral\s+Local\s+([IVX\d]+)(?:\s+(.+?))?(?:,|$)/i;

  const fedMatch = haystack.match(fedRe) ?? fallback.match(fedRe);
  if (fedMatch) {
    const raw = fedMatch[1].toUpperCase();
    const n   = /^\d+$/.test(raw) ? parseInt(raw, 10) : (romanToInt(raw) ?? 0);
    return "DTTO. FED. " + String(n).padStart(2, "0") + " " +
      (territory.estado ?? estado).toUpperCase();
  }

  const locMatch = haystack.match(locRe) ?? fallback.match(locRe);
  if (locMatch) {
    const raw = locMatch[1].toUpperCase();
    const n   = /^\d+$/.test(raw) ? parseInt(raw, 10) : (romanToInt(raw) ?? 0);
    return "DTTO. LOC. " + String(n).padStart(2, "0") + " " +
      (territory.estado ?? estado).toUpperCase();
  }

  return haystack.toUpperCase() || fallback.toUpperCase();
}

// ==========================================
// WIDGET CONTEXTO ELECTORAL WEB (no-México)
// ==========================================

function WebElectoralWidget({
  data,
  loading,
}: {
  data: WebContextResult | null;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-gray-eske-40 dark:text-[#6D8294]">
        <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
        </svg>
        Buscando contexto electoral…
      </div>
    );
  }

  if (!data || !data.disponible || data.indicadores.length === 0) {
    return (
      <p className="text-xs italic text-gray-eske-40 dark:text-[#6D8294]">
        No se encontró información electoral reciente para este territorio.
      </p>
    );
  }

  // Derive most recent date from indicators for badge
  const fechas = data.indicadores
    .map((i) => i.fecha)
    .filter(Boolean)
    .sort()
    .reverse();
  const fechaBadge = fechas[0] ?? null;

  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-blue-eske/20 bg-blue-eske/5 p-3">
        <div className="flex items-center gap-1.5 mb-2">
          <svg
            className="h-3.5 w-3.5 text-blue-eske-60 dark:text-blue-eske-20 flex-shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M2 12h20M12 2a15.3 15.3 0 010 20M12 2a15.3 15.3 0 000 20" />
          </svg>
          <span className="text-xs text-blue-eske-60 dark:text-blue-eske-20">
            Búsqueda web{fechaBadge ? ` · ${fechaBadge}` : ""}
          </span>
        </div>
        <ul className="space-y-1.5">
          {data.indicadores.map((ind, i) => (
            <li key={i} className="text-xs text-black-eske-40 dark:text-[#9AAEBE]">
              <span className="font-medium">{ind.nombre}:</span>{" "}
              {ind.valor}
              {ind.fecha ? (
                <span className="text-blue-eske-60 dark:text-blue-eske-20"> ({ind.fecha})</span>
              ) : null}
              {ind.url ? (
                <a
                  href={ind.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-1 text-blue-eske-60 dark:text-blue-eske-20 underline"
                  aria-label={`Fuente: ${ind.fuente}`}
                >
                  ↗
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function SefixWidget({ data, projectType }: { data: SefixData; projectType?: ProjectType }) {
  const { padron, primary, contraste } = data;
  const hasAnyData = padron || primary.resultados || contraste.some(c => c.resultados);
  if (!hasAnyData) return null;

  const isElectoral = !projectType || projectType === "electoral";

  const fmtN = (n: number) =>
    n >= 1_000_000
      ? `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`
      : n >= 1_000
      ? `${(n / 1_000).toFixed(0)}K`
      : String(n);

  return (
    <div className="space-y-2">
      {/* Padrón */}
      {padron && (
        <div className="rounded-lg border border-bluegreen-eske/20 bg-bluegreen-eske/5 p-3">
          <p className="text-xs font-bold uppercase tracking-widest text-bluegreen-eske dark:text-blue-eske-20 leading-snug">
            {isElectoral ? `LNE y Padrón Electoral — ${data.padronLabel}` : "Contexto Electoral de Referencia"}
          </p>
          <p className="text-xs text-black-eske-40 dark:text-[#9AAEBE] mb-2">
            INE / DERFE · al {padron.corte}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-white-eske dark:bg-[#21425E] rounded-lg px-2.5 py-2">
              <p className="text-xs text-black-eske-40 dark:text-[#9AAEBE] mb-0.5">Lista Nominal</p>
              <p className="text-sm font-bold text-black-eske dark:text-[#EAF2F8]">{fmtN(padron.listaNominal)}</p>
              <p className="text-xs text-black-eske-40 dark:text-[#6D8294]">
                {padron.listaNominalHombres && padron.listaNominalMujeres
                  ? `H: ${fmtN(padron.listaNominalHombres)} · M: ${fmtN(padron.listaNominalMujeres)}`
                  : "Desglose no disponible"}
              </p>
            </div>
            <div className="bg-white-eske dark:bg-[#21425E] rounded-lg px-2.5 py-2">
              <p className="text-xs text-black-eske-40 dark:text-[#9AAEBE] mb-0.5">Padrón Electoral</p>
              <p className="text-sm font-bold text-black-eske dark:text-[#EAF2F8]">{fmtN(padron.padronElectoral)}</p>
              <p className="text-xs text-black-eske-40 dark:text-[#6D8294]">
                H: {fmtN(padron.padronHombres)} · M: {fmtN(padron.padronMujeres)}
              </p>
            </div>
          </div>
          {padron?.granularidadReal &&
           !nivelEquivalente(padron.granularidadReal, data.nivel) && (
            <p className="text-[10px] text-gray-eske-80 dark:text-[#6D8294] mt-1.5 italic">
              Cifras a nivel estatal. No se encontraron datos a nivel{" "}
              {data.nivel.replace(/_/g, " ")}.
            </p>
          )}
        </div>
      )}

      {/* Elección primaria */}
      <EleccionCard eleccion={primary} isPrimary />

      {/* Contrastes */}
      {contraste.map((c) => (
        <EleccionCard key={c.key} eleccion={c} isPrimary={false} />
      ))}
    </div>
  );
}

// ==========================================
// HELPERS
// ==========================================

function isSectionFilled(form: ExplorationForm, section: PestlSection): boolean {
  const dim = form.pestl[section as keyof ExplorationForm["pestl"]];
  return dim ? dim.contexto.trim().length > 0 : false;
}

function mergePhaseData(base: ExplorationForm, data: Record<string, unknown>): ExplorationForm {
  const merged = structuredClone(base);
  if (data.pestl && typeof data.pestl === "object") {
    const pestl = data.pestl as Record<string, unknown>;
    for (const dim of ["politico", "economico", "social", "tecnologico", "ecologico", "legal"] as const) {
      if (pestl[dim] && typeof pestl[dim] === "object") Object.assign(merged.pestl[dim], pestl[dim]);
    }
  }
  if (data.semaforo && typeof data.semaforo === "object") Object.assign(merged.semaforo, data.semaforo);
  if (data.hipotesis && typeof data.hipotesis === "object") Object.assign(merged.hipotesis, data.hipotesis);
  return merged;
}

async function resolveGeoFilter(
  estado: string,
  key: ElecKey,
  territorio: Territorio | null,
  anio: number
): Promise<{ cabecera?: string; municipio?: string } | null> {
  if (!territorio) return null;

  if (key === "ayun") {
    return territorio.municipio ? { municipio: territorio.municipio } : null;
  }

  if (key === "diputados") {
    const geoUrl = `/api/sefix/elecciones-geo?nivel=distritos&cargo=dip&anio=${anio}&estado=${encodeURIComponent(estado)}`;
    try {
      const res = await fetch(geoUrl, { credentials: "include" });
      if (!res.ok) return null;
      const json = await res.json();
      const opciones: { cve: string; nombre: string }[] = json?.opciones ?? [];
      // TEMPORAL: con >1 candidato se toma el primero (ver primerCandidatoTemporal).
      const cabecera = primerCandidatoTemporal(
        buscarDistritoCandidatos(opciones, territorio, { estadoCve: resolverEstadoCve(estado), anio }),
        `${key} ${estado} ${anio}`
      );
      if (cabecera) return { cabecera };
    } catch { /* no-op */ }
    return null;
  }

  if (key === "dip_loc") {
    const geoUrl = `/api/sefix/elecciones-locales-geo?nivel=distritos&cargo=dip_loc&anio=${anio}&estado=${encodeURIComponent(estado)}`;
    try {
      const res = await fetch(geoUrl, { credentials: "include" });
      if (!res.ok) return null;
      const json = await res.json();
      const opciones: { cve: string; nombre: string }[] = json?.opciones ?? [];
      // TEMPORAL: con >1 candidato se toma el primero (ver primerCandidatoTemporal).
      const cabecera = primerCandidatoTemporal(
        buscarDistritoCandidatos(opciones, territorio, { estadoCve: resolverEstadoCve(estado), anio }),
        `${key} ${estado} ${anio}`
      );
      if (cabecera) return { cabecera };
    } catch { /* no-op */ }
    return null;
  }

  return null;
}

async function fetchSefixEleccion(
  estado: string,
  key: ElecKey,
  isPrimary: boolean,
  scope: SefixScope,
  territorio: Territorio | null
): Promise<SefixEleccion> {
  const label = ELEC_LABELS[key];
  const empty: SefixEleccion = { key, label, resultados: null, granularity: "" };
  const isFed = (["diputados", "senadores", "presidencia"] as ElecKey[]).includes(key);
  const isNac = scope === "nacional";

  try {
    if (isFed) {
      const estadoParam = isNac ? "" : `&estado=${encodeURIComponent(estado)}`;
      const baseUrl = `/api/sefix/resultados?cargo=${key}${estadoParam}`;
      const baseRes = await fetch(baseUrl, { credentials: "include" });
      if (!baseRes.ok) return empty;
      const baseJson = await baseRes.json();
      const baseResultados: SefixResultados | null = baseJson?.resultados ?? null;
      if (!baseResultados) return empty;

      const year = baseResultados.anio;
      let resultados = baseResultados;
      let granularity =
        key === "presidencia"
          ? "Elección de mayoría relativa a nivel Nacional"
          : isNac
          ? "Promedio ponderado de votación a nivel Nacional"
          : key === "senadores"
          ? `Elección de mayoría relativa en ${estado}`
          : `Promedio ponderado de votación en ${estado}`;

      if (isPrimary && !isNac && key === "diputados" && territorio) {
        const geo = await resolveGeoFilter(estado, key, territorio, year);
        if (geo?.cabecera) {
          const filtUrl = `/api/sefix/resultados?cargo=${key}&estado=${encodeURIComponent(estado)}&cabecera=${encodeURIComponent(geo.cabecera)}&anio=${year}`;
          const filtRes = await fetch(filtUrl, { credentials: "include" });
          if (filtRes.ok) {
            const filtJson = await filtRes.json();
            if (filtJson?.resultados) {
              resultados = filtJson.resultados;
              granularity = formatDistritoCabecera(geo.cabecera, "federal");
            }
          }
        }
      }

      return { key, label, resultados, granularity };
    } else {
      // Local cargo — first resolve year
      const locCargoKey = key === "gubernatura" ? "gob" : key;
      const yearsUrl = `/api/sefix/elecciones-locales-resultados?years_for_cargo&cargo=${locCargoKey}&estado=${encodeURIComponent(estado)}`;
      const yearsRes = await fetch(yearsUrl, { credentials: "include" });
      if (!yearsRes.ok) return empty;
      const yearsJson = await yearsRes.json();
      const years: number[] = yearsJson?.availableYears ?? [];
      if (years.length === 0) return empty;
      const maxYear = Math.max(...years);

      let geoParam = "";
      let granularity = key === "gubernatura"
        ? `Elección de mayoría relativa en ${estado}`
        : `Promedio ponderado de votación en ${estado}`;

      if (isPrimary && territorio) {
        if (key === "ayun" && territorio.municipio) {
          geoParam = `&municipio=${encodeURIComponent(territorio.municipio)}`;
          granularity = territorio.municipio;
        } else if (key === "dip_loc") {
          const geo = await resolveGeoFilter(estado, key, territorio, maxYear);
          if (geo?.cabecera) {
            geoParam = `&cabecera=${encodeURIComponent(geo.cabecera)}`;
            granularity = formatDistritoCabecera(geo.cabecera, "local");
          }
        }
      }

      const resultUrl = `/api/sefix/elecciones-locales-resultados?cargo=${locCargoKey}&anio=${maxYear}&estado=${encodeURIComponent(estado)}${geoParam}`;
      const resultRes = await fetch(resultUrl, { credentials: "include" });
      if (!resultRes.ok) return empty;
      const resultJson = await resultRes.json();
      const resultados: SefixResultados | null = resultJson?.resultados ?? null;

      return { key, label, resultados, granularity };
    }
  } catch {
    return empty;
  }
}

function calcularMesesAlHito(fechaLimite?: string): number {
  if (!fechaLimite) return 12;
  const target = new Date(fechaLimite);
  const now = new Date();
  const months = (target.getFullYear() - now.getFullYear()) * 12 +
    (target.getMonth() - now.getMonth());
  return Math.max(1, months);
}

const ESTADOS_MEXICO = [
  "aguascalientes", "baja california sur", "baja california",
  "campeche", "chiapas", "chihuahua", "coahuila", "colima",
  "ciudad de mexico", "cdmx", "durango", "estado de mexico",
  "guanajuato", "guerrero", "hidalgo", "jalisco", "michoacan",
  "morelos", "nayarit", "nuevo leon", "oaxaca", "puebla",
  "queretaro", "quintana roo", "san luis potosi", "sinaloa",
  "sonora", "tabasco", "tamaulipas", "tlaxcala", "veracruz",
  "yucatan", "zacatecas",
];

function detectEstadoFromXpcto(xpcto: XPCTO): string | null {
  const text = `${xpcto.hito ?? ""} ${xpcto.sujeto ?? ""} ${xpcto.justificacion ?? ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

  const sorted = [...ESTADOS_MEXICO].sort((a, b) => b.length - a.length);
  for (const estado of sorted) {
    const normalized = estado.normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (text.includes(normalized)) return estado;
  }
  return null;
}

// ==========================================
// A1 — LANDING PAGE F2
// ==========================================

const TYPE_LABELS: Record<string, string> = {
  electoral: "Electoral",
  gubernamental: "Gubernamental",
  legislativo: "Legislativo",
  ciudadano: "Ciudadano",
};

const F2_MOTORS = [
  {
    code: "M1",
    title: "Escaneo PESTEL situado",
    desc: "Análisis de las seis dimensiones del entorno: Político, Económico, Social, Tecnológico, Ecológico y Legal.",
  },
  {
    code: "M2",
    title: "Contraste XPCTO-Entorno",
    desc: "Veredicto por cada variable del proyecto frente a las señales del entorno.",
  },
  {
    code: "M3",
    title: "Semáforo de Riesgo de Veto",
    desc: "Identificación de actores con poder de bloqueo y su nivel de riesgo.",
  },
  {
    code: "M4",
    title: "Mapa de Incertidumbres Estratégicas",
    desc: "Clasificación de lo que no sabemos por urgencia y posibilidad de resolución.",
  },
  {
    code: "M5",
    title: "Hipótesis Estratégica Inicial",
    desc: "Síntesis interpretativa del entorno que F3 validará, ajustará o refutará.",
  },
];

function F2LandingView({
  projectName,
  projectType,
  projectTerritory,
  onComenzar,
}: {
  projectName: string;
  projectType: ProjectType;
  projectTerritory: Territorio | null;
  onComenzar: () => void;
}) {
  return (
    <div className="flex-1 overflow-y-auto flex flex-col items-center justify-start px-4 py-8 sm:py-12">
      <div className="w-full max-w-xl space-y-6">

        {/* Encabezado del proyecto */}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5 mb-1">
            <span className="text-xs font-bold uppercase tracking-widest text-bluegreen-eske dark:text-blue-eske-20">F2 — Exploración</span>
          </div>
          {projectName && (
            <h1 className="text-xl sm:text-2xl font-bold text-black-eske dark:text-[#EAF2F8] leading-tight">
              {projectName}
            </h1>
          )}
          <div className="flex flex-wrap gap-1.5">
            {projectType && (
              <span className="px-2 py-0.5 bg-bluegreen-eske/10 text-bluegreen-eske dark:text-blue-eske-20 rounded-full text-xs font-medium">
                {TYPE_LABELS[projectType] ?? projectType}
              </span>
            )}
            {projectTerritory?.nombre && (
              <span className="px-2 py-0.5 bg-gray-eske-10 dark:bg-white/10 text-black-eske-20 dark:text-[#C5D8E8] rounded-full text-xs font-medium">
                {projectTerritory.nombre}
              </span>
            )}
          </div>
        </div>

        {/* Descripción de F2 */}
        <p className="text-sm text-black-eske-40 dark:text-[#C5D8E8] leading-relaxed">
          F2 establece el mapa situacional del entorno del proyecto mediante el modelo PESTEL,
          contrasta las señales del entorno con las variables XPCTO definidas en F1,
          y produce el Programa de Investigación Profunda que guiará la Fase 3.
        </p>

        {/* Los cinco motores */}
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-black-eske-20 dark:text-[#9AAEBE]">
            Los cinco motores de F2
          </p>
          <div className="space-y-2">
            {F2_MOTORS.map((m) => (
              <div key={m.code}
                className="flex gap-3 p-3 rounded-lg bg-gray-eske-10/60 dark:bg-[#112230] border border-gray-eske-20 dark:border-white/10">
                <span className="shrink-0 w-8 h-8 flex items-center justify-center rounded-full
                  bg-bluegreen-eske/10 text-bluegreen-eske dark:text-blue-eske-20 text-xs font-bold">
                  {m.code}
                </span>
                <div>
                  <p className="text-xs font-semibold text-black-eske dark:text-[#EAF2F8]">{m.title}</p>
                  <p className="text-xs text-gray-eske-60 dark:text-[#9AAEBE] leading-relaxed mt-0.5">{m.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Nota informativa */}
        <p className="text-xs text-black-eske-20 dark:text-[#9AAEBE] leading-relaxed border-l-2 border-gray-eske-20 dark:border-white/10 pl-3">
          Los resultados de F2 son editables en cualquier momento. Cualquier cambio actualiza
          automáticamente el DVS y puede impactar las fases anteriores y posteriores.
        </p>

        {/* CTA */}
        <button
          onClick={onComenzar}
          className="w-full py-3 rounded-xl bg-bluegreen-eske text-white font-semibold text-sm
            hover:bg-bluegreen-eske/90 active:scale-[0.98] transition-all"
        >
          Comenzar Fase 2
        </button>
      </div>
    </div>
  );
}

async function checkBackPropagation(projectId: string): Promise<PhaseId[]> {
  try {
    const r = await fetch(`/api/moddulo/projects/${projectId}`, { credentials: "include" });
    if (!r.ok) return [];
    const data = await r.json();
    const phases = data.project?.phases ?? {};
    const idx = PHASE_ORDER.indexOf("exploracion");
    return PHASE_ORDER.slice(idx + 1).filter((id) => {
      const s = phases[id]?.status;
      return s === "in-progress" || s === "completed";
    }) as PhaseId[];
  } catch { return []; }
}
