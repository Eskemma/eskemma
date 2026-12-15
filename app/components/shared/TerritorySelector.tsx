"use client";

import { useState, useEffect, useRef } from "react";
import type { Territorio, NivelTerritorial } from "@/types/pestel.types";
import type { DistritoSeleccionado, MunicipioSeleccionado } from "@/types/shared.types";
import InfoTooltip from "@/app/components/ui/InfoTooltip";
import { useGeoOptionsMultiEstado, type EstadoConCve } from "@/app/components/geo/hooks/useGeoOptionsMultiEstado";
import type { GeoOptionDistrito } from "@/lib/geo/distritos";
import { getCveEntidad } from "@/lib/geo/estadoCve";
import { formatDistritoLabel } from "@/lib/geo/formatDistrito";
import { resolverPrimerElemento } from "@/lib/moddulo/territorioPlural";
import { detectarSenalesTexto } from "@/lib/moddulo/territorioHeuristicas";
import ModalAutorizacionIA from "@/app/components/shared/ModalAutorizacionIA";
import { textosModalAutorizacionIA } from "@/lib/moddulo/textosAutorizacionIA";
import { leerRespuestaGuardado } from "@/lib/moddulo/leerRespuestaGuardado";
import {
  prepararEntradaSugerencia,
  resolverAplicacionSugerencia,
  vistaTrasSugerencia,
  vistaTrasVerificacion,
  type VistaSugerencia,
  type VistaVerificacion,
} from "@/lib/moddulo/territorioIA";
import PartidosMultiSelect, { type MultiSelectOption } from "@/app/sefix/components/elecciones/PartidosMultiSelect";
import { NOMBRES_ESTADO_ORDENADOS } from "@/lib/geo/estados";
import type { CandidatoReferencia, ResultadoDesambiguacion } from "@/lib/geo/desambiguar";
import type { GeoOptionMunicipio } from "@/lib/geo/clavesMunicipioCatalogo";
import { aplicarSeleccionMunicipios, clavesSeleccionadas, opcionesMunicipios } from "@/lib/geo/municipiosMultiselect";
import {
  agregarMunicipioSeleccionado,
  aplicarRellenos,
  decidirAltaMunicipio,
  esResolubleEnCatalogo,
  mismoMunicipio,
  municipioDesdeCandidato,
  municipiosDeTerritorio,
  proponerRelleno,
  reemplazarMunicipioSeleccionado,
  type PropuestaRelleno,
} from "@/lib/geo/municipioSeleccionado";

// ==========================================
// DATOS GEOGRÁFICOS
// ==========================================

// Derivada del catálogo central (antes 32 nombres escritos a mano). Son los valores
// que se GUARDAN en `territorio.estado`: nombre y orden idénticos a la lista anterior
// (verificado en lib/geo/normalizadoresSueltos.test.ts).
const ESTADOS_MEXICO = NOMBRES_ESTADO_ORDENADOS;

const ESTADOS_MEXICO_OPTIONS: MultiSelectOption[] = ESTADOS_MEXICO.map((e) => ({ value: e, label: e }));

// `todosLabel` de PartidosMultiSelect (Fase 2, 26-08-13) — el componente lo
// usa como texto visible ("Ninguno (limpiar selección)" en el desplegable, y
// como placeholder cuando no hay nada elegido), así que debe ser un texto
// legible, no un sentinela técnico. Se filtra explícitamente en cada
// onChange antes de escribir a estadosSeleccionados/distritosAcumulados — el
// comportamiento propio del componente (selected vacío → onChange([todosLabel]))
// es de Sefix (selección vacía = "todos los partidos"), semántica que no
// aplica aquí (selección vacía = ningún territorio elegido todavía). Ningún
// estado o distrito real se llama "Ninguno", así que no hay colisión posible.
const SENTINELA_LIMPIAR = "Ninguno";

// México primero (tratamiento especial), luego USA y España, resto alfabético
const PAISES_IBEROAMERICA = [
  "México",
  "Estados Unidos",
  "España",
  "Argentina",
  "Bolivia",
  "Brasil",
  "Chile",
  "Colombia",
  "Costa Rica",
  "Cuba",
  "Ecuador",
  "El Salvador",
  "Guatemala",
  "Honduras",
  "Nicaragua",
  "Panamá",
  "Paraguay",
  "Perú",
  "Portugal",
  "Puerto Rico",
  "República Dominicana",
  "Uruguay",
  "Venezuela",
];

// ==========================================
// HELPERS DE DEDUPLICACIÓN (Fase 2, 26-08-13 / Decisión 2, 26-08-16)
// ==========================================

// Los municipios (MunicipioSeleccionado[] con estado por entrada y, desde 26-09-24, `clave`
// estable) se agregan/deduplican con lib/geo/municipioSeleccionado.ts (lógica pura y probada).

function agregarDistrito(
  actual: DistritoSeleccionado[],
  nuevo: DistritoSeleccionado & { estado: string }
): DistritoSeleccionado[] {
  const yaExiste = actual.some((d) => d.cve === nuevo.cve && d.estado === nuevo.estado);
  if (yaExiste) return actual;
  return [...actual, nuevo];
}

// ==========================================
// PROPS
// ==========================================

interface Props {
  territorio: Territorio | null;
  onChange: (territorio: Territorio) => void;
  onNext: () => void;
  onBack: () => void;
  /** Texto de la pregunta principal. Varía por contexto. */
  label?: string;
  /** Texto del botón de avance. Default "Continuar →" (wizards de creación). */
  nextLabel?: string;
  /** Texto del botón de retroceso. Default "← Atrás". */
  backLabel?: string;
  // Fase 4 del rediseño de territorio (26-08-18) — "formulario
  // inteligente". Props OPCIONALES y aditivas: ausentes (ej.
  // F3TareasPIP.tsx, Canal 3 — declara el territorio de una fuente
  // externa, semántica distinta a la del proyecto) → cero cambio de
  // comportamiento. Presentes y `territorio` aún sin definir (creación
  // nueva) → dispara la sugerencia de nivel; nunca sobrescribe un
  // territorio ya persistido (edición de un proyecto existente).
  tipoProyecto?: string;
  nombreProyecto?: string;
  descripcionProyecto?: string;
}

// ==========================================
// COMPONENTE
// ==========================================

export default function TerritorySelector({
  territorio,
  onChange,
  onNext,
  onBack,
  label = "¿Cuál es el territorio de este análisis?",
  nextLabel = "Continuar →",
  backLabel = "← Atrás",
  tipoProyecto,
  nombreProyecto,
  descripcionProyecto,
}: Props) {
  const [pais, setPais] = useState(territorio?.pais ?? "");
  const [nivel, setNivel] = useState<NivelTerritorial>(territorio?.nivel ?? "estatal");

  // Fase 4 (26-08-18) — sugerencia de nivel territorial, solo para territorio NUEVO (nunca sobrescribe un proyecto ya
  // persistido). Piso determinista (detectarSenalesTexto, sin red, gratis) primero y automático, una sola vez al montar.
  // Ronda ABCD (26-12-15): el techo con modelo YA NO corre solo. Si el piso no dio señal aparece el botón «Sugerir con
  // IA»; solo «Autorizar y sugerir» del modal llama a /api/moddulo/sugerir-territorio (aplica a todos los países).
  const [nivelSugerido, setNivelSugerido] = useState(false);
  const [sugerenciaDisponible, setSugerenciaDisponible] = useState(false);
  const [modalSugerir, setModalSugerir] = useState(false);
  const [sugiriendo, setSugiriendo] = useState(false);
  const [vistaSugerencia, setVistaSugerencia] = useState<VistaSugerencia | null>(null);
  // Counts the manual changes of the level: the suggestion that arrives after the person touched it never overwrites it.
  const edicionesNivel = useRef(0);
  useEffect(() => {
    if (territorio) return; // territorio ya existente — nunca se sobreescribe
    if (!nombreProyecto?.trim() && !descripcionProyecto?.trim()) return;

    const senal = detectarSenalesTexto(nombreProyecto ?? "", descripcionProyecto ?? "");
    if (senal?.nivel) {
      setPais("México");
      setNivel(senal.nivel);
      setNivelSugerido(true);
      return;
    }
    setSugerenciaDisponible(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The authorization the request carries: the ONLY value literal is the one in the modal's «Autorizar y sugerir». */
  type Autorizacion = Record<"autorizarIA", true>;
  async function sugerirConIA(extra: Autorizacion) {
    const entrada = prepararEntradaSugerencia(nombreProyecto ?? "", descripcionProyecto ?? "");
    const edicionesAlPedir = edicionesNivel.current;
    setModalSugerir(false);
    setSugiriendo(true);
    setVistaSugerencia(null);
    const { resp, datos } = await leerRespuestaGuardado(() =>
      fetch("/api/moddulo/sugerir-territorio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: entrada.nombre, descripcion: entrada.descripcion, tipo: tipoProyecto, ...extra }),
      })
    );
    setSugiriendo(false);
    const vista = resolverAplicacionSugerencia(vistaTrasSugerencia(resp, datos), edicionesAlPedir, edicionesNivel.current);
    setVistaSugerencia(vista);
    if (vista.fase === "aplicar") {
      setPais((p) => p || "México"); // never overwrites a country the person already chose
      setNivel(vista.nivel);
      setNivelSugerido(true);
      setSugerenciaDisponible(false);
    } else if (vista.fase === "sin_senal" || vista.fase === "sin_aplicar") {
      setSugerenciaDisponible(false); // the model answered: another click would only charge again
    }
  }

  // Decisión 1 (Ronda 3, 26-08-16) — control de Estados UNIFICADO para los
  // 3 niveles no-nacionales (antes: Estatal tenía su propio multi-select y
  // Municipal/Distrito usaban un `estado` singular — "estado en edición"
  // para distrito, dropdown simple para municipal). Mismo campo, mismo
  // fallback ya validado contra proyectos reales (ZMG O2RBnCPiyGJ6u6kyk1rS,
  // Iztapalapa nZvpYu4nnZrsw5hoGcVP): si el proyecto legado solo tiene
  // `estado` singular, se resuelve a [estado] — sin cajas vacías.
  const [estadosSeleccionados, setEstadosSeleccionados] = useState<string[]>(
    territorio?.estadosSeleccionados ?? (territorio?.estado ? [territorio.estado] : [])
  );

  // Municipal (Decisión 2, 26-08-16) — MunicipioSeleccionado[] con estado
  // por entrada. Migración: si municipiosPorEstado está ausente pero
  // municipiosSeleccionados (legado, string[] plano) sí existe, reconstruye
  // una entrada por cada nombre, todas atadas a territorio.estado (el único
  // estado que un proyecto legado podía tener) — verificado contra
  // O2RBnCPiyGJ6u6kyk1rS (ZMG, 10 municipios, sin estado por entrada).
  const [municipiosPorEstado, setMunicipiosPorEstado] = useState<MunicipioSeleccionado[]>(() =>
    municipiosDeTerritorio(territorio)
  );
  // Texto libre en curso, uno por estado (una caja de texto por estado
  // seleccionado, cada una con su propia lista de chips debajo).
  const [municipioInputPorEstado, setMunicipioInputPorEstado] = useState<Record<string, string>>({});
  // Fase 5 (Ronda 8, 26-08-18) — validación asíncrona contra el catálogo
  // INEGI al agregar un municipio. Estado aislado POR ESTADO (cada bloque
  // es independiente, Decisión 2) — nunca bloquea el resto del formulario.
  const [resolviendoPorEstado, setResolviendoPorEstado] = useState<Record<string, boolean>>({});
  // Candidatos reales cuando el nombre escrito es ambiguo (2+ municipios
  // coinciden) — el usuario elige uno, nunca se adivina.
  // Incidente 2, Verificación 1 (2026-08-23) — candidatos ahora incluyen
  // `cve` (antes solo `nombre`), necesario para (a) una key de React que
  // no colisione cuando 2 candidatos comparten nombre literal (San Juan/
  // San Pedro Mixtepec, Oaxaca) y (b) mostrar la etiqueta de
  // desambiguación de esos casos.
  const [candidatosPorEstado, setCandidatosPorEstado] = useState<Record<string, CandidatoReferencia[]>>({});
  // Pieza 1b (26-09-26): sugerencias «¿quisiste decir…?» de un nombre tecleado que no se reconoció. NO se agrega
  // nada hasta que el usuario elija una o pida agregar el texto tal cual (nunca se elige por él).
  const [sugerenciasPorEstado, setSugerenciasPorEstado] = useState<
    Record<string, { candidatos: CandidatoReferencia[]; entradaTalCual: MunicipioSeleccionado } | null>
  >({});
  // Entradas GUARDADAS con nombre ambiguo (p. ej. "Ixtlahuacán" en Jalisco) detectadas por el
  // relleno perezoso de `clave`: nunca se resuelven solas, se le pide al usuario elegir.
  const [ambiguosGuardados, setAmbiguosGuardados] = useState<PropuestaRelleno[]>([]);
  // Aviso transitorio (no reconocido / error de red) — nunca bloquea,
  // solo informa (mismo criterio ya usado en todo el workstream).
  const [avisoMunicipioPorEstado, setAvisoMunicipioPorEstado] = useState<Record<string, string>>({});
  // Nota informativa (no es una advertencia): "«Pachuca» se interpretó como Pachuca de Soto."
  const [infoMunicipioPorEstado, setInfoMunicipioPorEstado] = useState<Record<string, string>>({});

  // Distrito: acumulador multi-estado (Fase 2, sin cambio de shape en esta
  // ronda) — solo cambia CÓMO se llena: antes "estado en edición" + agregar
  // uno a la vez; ahora selector fusionado con clave compuesta
  // "{estado}::{cve}" que cubre TODOS los estados seleccionados a la vez.
  // Entradas legadas de Fase 1 sin `estado` (el único caso real en
  // producción: nZvpYu4nnZrsw5hoGcVP) se completan aquí con el `estado`
  // legado singular del territorio — nunca se deja sin poblar en la UI.
  const [distritosAcumulados, setDistritosAcumulados] = useState<DistritoSeleccionado[]>(() => {
    if (territorio?.distritosSeleccionados) {
      return territorio.distritosSeleccionados.map((d) => ({
        ...d,
        estado: d.estado ?? territorio.estado ?? "",
      }));
    }
    return [];
  });
  const [distritoFallbackTexto, setDistritoFallbackTexto] = useState(""); // solo si TODOS los estados fallan

  // Países no-México: texto libre
  const [estadoTexto, setEstadoTexto] = useState(territorio?.estado ?? "");
  const [municipioTexto, setMunicipioTexto] = useState(territorio?.municipio ?? "");
  // Fase 5 (Ronda 8, 26-08-18) — Escenario A, verificación puntual con
  // fuentes reales para territorio fuera de México. Nunca sustituye
  // estadoTexto/municipioTexto — solo confirma o degrada explícito.
  const [verificandoAsistente, setVerificandoAsistente] = useState(false);
  const [modalVerificar, setModalVerificar] = useState(false);
  const [vistaVerificacion, setVistaVerificacion] = useState<VistaVerificacion | null>(null);

  /** Same type as above: the ONLY value literal of the authorization here is the one in «Autorizar y verificar». */
  async function handleVerificarAsistente(extra: Record<"autorizarIA", true>) {
    setModalVerificar(false);
    setVerificandoAsistente(true);
    setVistaVerificacion(null);
    const { resp, datos } = await leerRespuestaGuardado(() =>
      fetch("/api/moddulo/verificar-territorio-libre", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pais, estado: estadoTexto, municipio: municipioTexto, ...extra }),
      })
    );
    setVerificandoAsistente(false);
    setVistaVerificacion(vistaTrasVerificacion(resp, datos));
  }

  const esMexico = pais === "México";
  const requiresEstado = nivel !== "nacional";
  const esDistrito = nivel === "distrito_federal" || nivel === "distrito_local" || nivel === "distrito";
  const requiresMunicipio = nivel === "municipal" || esDistrito;

  // Estados con cve ya resuelto — para el catálogo multi-estado de
  // distritos. getCveEntidad puede devolver null si el nombre no matchea
  // (no debería pasar con ESTADOS_MEXICO, pero se filtra por seguridad,
  // nunca se pasa null al hook).
  const estadosConCve: EstadoConCve[] = esMexico
    ? estadosSeleccionados
        .map((nombre) => ({ nombre, cve: getCveEntidad(nombre) }))
        .filter((e): e is EstadoConCve => e.cve !== null)
    : [];

  const {
    options: distritoOptionsMultiEstado,
    isLoading: loadingDistritos,
    erroresPorEstado: erroresDistritos,
  } = useGeoOptionsMultiEstado<GeoOptionDistrito>({
    tipo: nivel === "distrito_federal" ? "distritos_fed" : "distritos_loc",
    estados: esDistrito ? estadosConCve : [],
  });

  // Catálogo de municipios de los estados elegidos (multiselección con búsqueda, Paso 4c): cada opción
  // trae la `clave` estable calculada en el servidor. La alta libre por nombre sigue como respaldo.
  const {
    options: catalogoMunicipios,
    isLoading: cargandoMunicipios,
    erroresPorEstado: erroresMunicipios,
  } = useGeoOptionsMultiEstado<GeoOptionMunicipio>({
    tipo: "municipios",
    estados: esMexico && nivel === "municipal" ? estadosConCve : [],
  });

  const todosLosEstadosFallaron =
    !loadingDistritos &&
    estadosConCve.length > 0 &&
    Object.keys(erroresDistritos).length === estadosConCve.length;

  // Relleno PEREZOSO de `clave` (26-09-24): al abrir un territorio guardado antes de que existiera
  // la clave, cada municipio sin ella se resuelve contra el núcleo de desambiguación. Las
  // resoluciones únicas (exactas, alias o parciales) completan la clave SIN renombrar la entrada;
  // las ambiguas no se adivinan (se piden en el picker); los sin catálogo (fuera de México) y los
  // fallos de red se dejan como están. El efecto que emite el cambio propaga el resultado al padre.
  useEffect(() => {
    const pendientes = municipiosPorEstado.filter(esResolubleEnCatalogo);
    if (pendientes.length === 0) return;
    let cancelado = false;
    (async () => {
      const resultados = await Promise.all(
        pendientes.map(async (m): Promise<ResultadoDesambiguacion | null> => {
          try {
            const res = await fetch("/api/geo/candidatos", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ texto: m.nombre, estado: m.estado, tipos: ["municipio"] }),
            });
            return res.ok ? ((await res.json()) as ResultadoDesambiguacion) : null;
          } catch {
            return null;
          }
        })
      );
      if (cancelado) return;
      const propuestas = pendientes.map((m, i) => proponerRelleno(m, resultados[i]));
      setMunicipiosPorEstado((prev) => aplicarRellenos(prev, propuestas));
      setAmbiguosGuardados(propuestas.filter((p) => p.clase === "ambiguo"));
    })();
    return () => {
      cancelado = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Construir nombre legible y emitir cambio
  useEffect(() => {
    if (!pais) return;

    let estadoVal: string | undefined;
    let municipioVal: string | undefined;
    let cveDistritoVal: string | undefined;
    let distritosSeleccionadosVal: DistritoSeleccionado[] | undefined;
    let estadosSeleccionadosVal: string[] | undefined;
    let municipiosSeleccionadosVal: string[] | undefined;
    let municipiosPorEstadoVal: MunicipioSeleccionado[] | undefined;

    if (esMexico) {
      if (nivel === "estatal") {
        estadoVal = resolverPrimerElemento(estadosSeleccionados, undefined).valor;
        estadosSeleccionadosVal = estadosSeleccionados.length > 0 ? estadosSeleccionados : undefined;
      } else if (nivel === "municipal") {
        const primero = municipiosPorEstado[0];
        estadoVal = primero?.estado;
        municipioVal = primero?.nombre;
        estadosSeleccionadosVal = estadosSeleccionados.length > 0 ? estadosSeleccionados : undefined;
        municipiosPorEstadoVal = municipiosPorEstado.length > 0 ? municipiosPorEstado : undefined;
        municipiosSeleccionadosVal =
          municipiosPorEstado.length > 0 ? municipiosPorEstado.map((m) => m.nombre) : undefined;
      } else if (esDistrito) {
        if (distritosAcumulados.length > 0) {
          const primero = distritosAcumulados[0];
          estadoVal = primero.estado;
          municipioVal = primero.nombre;
          cveDistritoVal = primero.cve;
          distritosSeleccionadosVal = distritosAcumulados;
        } else if (distritoFallbackTexto.trim()) {
          // Camino de error del catálogo (todos los estados fallaron) —
          // solo campos legados, sin entrada estructurada en el acumulador.
          estadoVal = resolverPrimerElemento(estadosSeleccionados, undefined).valor;
          municipioVal = distritoFallbackTexto;
        }
      }
    } else {
      estadoVal = estadoTexto || undefined;
      municipioVal = municipioTexto || undefined;
    }

    const parts: string[] = [];
    if (nivel === "nacional") {
      parts.push(pais);
    } else if (estadoVal) {
      parts.push(estadoVal);
      if (requiresMunicipio && municipioVal) parts.push(municipioVal);
    }

    const nombre = parts.join(" › ");
    if (!nombre) return;

    onChange({
      nivel,
      nombre,
      pais,
      estado: nivel !== "nacional" ? estadoVal : undefined,
      municipio: requiresMunicipio ? municipioVal : undefined,
      cve_distrito: cveDistritoVal,
      distritosSeleccionados: distritosSeleccionadosVal,
      estadosSeleccionados: estadosSeleccionadosVal,
      municipiosSeleccionados: municipiosSeleccionadosVal,
      municipiosPorEstado: municipiosPorEstadoVal,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pais, nivel, estadoTexto, municipioTexto,
    estadosSeleccionados, municipiosPorEstado, distritosAcumulados, distritoFallbackTexto,
  ]);

  const canContinue = (() => {
    if (!pais) return false;
    if (nivel === "nacional") return true;
    if (esMexico) {
      if (nivel === "estatal") return estadosSeleccionados.length > 0;
      if (nivel === "municipal") return estadosSeleccionados.length > 0 && municipiosPorEstado.length > 0;
      if (esDistrito) return distritosAcumulados.length > 0 || distritoFallbackTexto.trim().length > 0;
      return false;
    }
    const estadoVal = estadoTexto.trim();
    if (!estadoVal) return false;
    if (requiresMunicipio) return municipioTexto.trim().length > 0;
    return true;
  })();

  const inputClass =
    "px-3 py-2.5 border border-gray-eske-30 dark:border-white/10 rounded-lg text-sm " +
    "focus:outline-none focus-visible:ring-2 focus-visible:ring-bluegreen-eske " +
    "bg-white-eske dark:bg-[#112230] text-black-eske dark:text-[#EAF2F8] " +
    "placeholder:text-gray-eske-40 dark:placeholder:text-[#6D8294]";

  const selectClass =
    "px-3 py-2.5 border border-gray-eske-30 dark:border-white/10 rounded-lg text-sm " +
    "focus:outline-none focus-visible:ring-2 focus-visible:ring-bluegreen-eske " +
    "bg-white-eske dark:bg-[#112230] text-black-eske dark:text-[#EAF2F8]";

  const chipClass =
    "inline-flex items-center gap-1 px-2 py-1 rounded text-xs " +
    "bg-bluegreen-eske/10 text-bluegreen-eske border border-bluegreen-eske/30";

  function handleDistritosFusionadoChange(vals: string[]) {
    const claves = vals.filter((v) => v !== SENTINELA_LIMPIAR);
    let resultado: DistritoSeleccionado[] = [];
    for (const clave of claves) {
      const separadorIdx = clave.indexOf("::");
      const estadoNombre = clave.slice(0, separadorIdx);
      const cve = clave.slice(separadorIdx + 2);
      const opt = distritoOptionsMultiEstado.find((o) => o.estado === estadoNombre && o.cve === cve);
      const entrada: DistritoSeleccionado & { estado: string } = {
        cve,
        nombre: opt?.cabecera ?? opt?.nombre ?? cve,
        estado: estadoNombre,
      };
      resultado = agregarDistrito(resultado, entrada);
    }
    setDistritosAcumulados(resultado);
  }

  function quitarDistrito(cve: string, estadoDelDistrito: string) {
    setDistritosAcumulados((prev) => prev.filter((d) => !(d.cve === cve && d.estado === estadoDelDistrito)));
  }

  // Alta de un municipio tecleado. Desde 26-09-24 la resolución sale de POST /api/geo/candidatos
  // (lib/geo/desambiguar.ts): único → se agrega con su `clave` (si fue un alias o un nombre
  // incompleto se guarda el nombre oficial y se avisa: «Pachuca» se interpretó como Pachuca de
  // Soto); ambiguo → picker con las opciones reales (se guarda la clave elegida); demasiados →
  // pide más nombre; sin reconocer o error de red → se agrega tal cual, sin clave, con aviso
  // (nunca bloquea al usuario, mismo criterio de todo el workstream, ver P2).
  async function handleAgregarMunicipio(estado: string) {
    const texto = (municipioInputPorEstado[estado] ?? "").trim();
    if (!texto) return;

    // Dedup síncrona ANTES de cualquier fetch — un duplicado exacto nunca dispara red.
    if (municipiosPorEstado.some((m) => mismoMunicipio(m, { nombre: texto, estado }))) {
      setMunicipioInputPorEstado((prev) => ({ ...prev, [estado]: "" }));
      return;
    }

    setCandidatosPorEstado((prev) => ({ ...prev, [estado]: [] }));
    setSugerenciasPorEstado((prev) => ({ ...prev, [estado]: null }));
    setAvisoMunicipioPorEstado((prev) => ({ ...prev, [estado]: "" }));
    setInfoMunicipioPorEstado((prev) => ({ ...prev, [estado]: "" }));
    setResolviendoPorEstado((prev) => ({ ...prev, [estado]: true }));

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    try {
      const res = await fetch("/api/geo/candidatos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto, estado, tipos: ["municipio"], sugerir: true }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const resultado = (await res.json()) as ResultadoDesambiguacion;
      const alta = decidirAltaMunicipio(estado, texto, resultado);

      if (alta.tipo === "elegir") {
        setCandidatosPorEstado((prev) => ({ ...prev, [estado]: alta.candidatos }));
        setInfoMunicipioPorEstado((prev) => ({ ...prev, [estado]: alta.aviso }));
        return; // no agrega — espera a que el usuario elija
      }
      if (alta.tipo === "sugerir") {
        setSugerenciasPorEstado((prev) => ({ ...prev, [estado]: { candidatos: alta.candidatos, entradaTalCual: alta.entradaTalCual } }));
        setInfoMunicipioPorEstado((prev) => ({ ...prev, [estado]: alta.aviso }));
        return; // no agrega — espera a que el usuario elija una sugerencia o pida agregarlo tal cual
      }
      if (alta.tipo === "precisar") {
        setAvisoMunicipioPorEstado((prev) => ({ ...prev, [estado]: alta.aviso }));
        return; // no agrega — el usuario escribe más
      }
      if (alta.tipo === "sin_reconocer") {
        setAvisoMunicipioPorEstado((prev) => ({ ...prev, [estado]: alta.aviso }));
      } else if (alta.aviso) {
        setInfoMunicipioPorEstado((prev) => ({ ...prev, [estado]: alta.aviso! }));
      }
      setMunicipiosPorEstado((prev) => agregarMunicipioSeleccionado(prev, alta.entrada));
      setMunicipioInputPorEstado((prev) => ({ ...prev, [estado]: "" }));
    } catch {
      // Timeout/error de red — degrada, nunca bloquea.
      setAvisoMunicipioPorEstado((prev) => ({
        ...prev,
        [estado]: "No se pudo verificar contra el catálogo — agregado tal cual, confírmalo manualmente.",
      }));
      setMunicipiosPorEstado((prev) => agregarMunicipioSeleccionado(prev, { nombre: texto, estado }));
      setMunicipioInputPorEstado((prev) => ({ ...prev, [estado]: "" }));
    } finally {
      clearTimeout(timeoutId);
      setResolviendoPorEstado((prev) => ({ ...prev, [estado]: false }));
    }
  }

  // El usuario elige una opción real del picker: se guarda el nombre oficial y la CLAVE elegida
  // (antes se descartaba y dos municipios de nombre idéntico quedaban iguales). Si el picker
  // venía de una entrada GUARDADA ambigua, esa entrada se reemplaza por la elegida.
  function elegirCandidatoMunicipio(estado: string, candidato: CandidatoReferencia, reemplaza?: MunicipioSeleccionado) {
    const elegido = municipioDesdeCandidato(estado, candidato);
    setMunicipiosPorEstado((prev) =>
      reemplaza ? reemplazarMunicipioSeleccionado(prev, reemplaza, elegido) : agregarMunicipioSeleccionado(prev, elegido)
    );
    if (reemplaza) {
      setAmbiguosGuardados((prev) => prev.filter((p) => !(p.entrada.estado === reemplaza.estado && p.entrada.nombre === reemplaza.nombre)));
    }
    setCandidatosPorEstado((prev) => ({ ...prev, [estado]: [] }));
    setInfoMunicipioPorEstado((prev) => ({ ...prev, [estado]: "" }));
    setMunicipioInputPorEstado((prev) => ({ ...prev, [estado]: "" }));
  }

  // El usuario confirma una sugerencia de tecleo: entra por el mismo camino que un candidato elegido de la lista.
  function elegirSugerenciaMunicipio(estado: string, candidato: CandidatoReferencia) {
    elegirCandidatoMunicipio(estado, candidato);
    setSugerenciasPorEstado((prev) => ({ ...prev, [estado]: null }));
  }

  // «Agregar tal cual»: siempre disponible (Colombia, nombres fuera del catálogo). Sin clave, con aviso.
  function agregarTalCualMunicipio(estado: string, entrada: MunicipioSeleccionado) {
    setMunicipiosPorEstado((prev) => agregarMunicipioSeleccionado(prev, entrada));
    setAvisoMunicipioPorEstado((prev) => ({
      ...prev,
      [estado]: `"${entrada.nombre}" se agregó tal cual (sin verificar contra el catálogo) — confirma que el nombre es correcto.`,
    }));
    setSugerenciasPorEstado((prev) => ({ ...prev, [estado]: null }));
    setInfoMunicipioPorEstado((prev) => ({ ...prev, [estado]: "" }));
    setMunicipioInputPorEstado((prev) => ({ ...prev, [estado]: "" }));
  }

  function quitarMunicipio(entrada: MunicipioSeleccionado) {
    setMunicipiosPorEstado((prev) => prev.filter((m) => m !== entrada));
    setAmbiguosGuardados((prev) => prev.filter((p) => !(p.entrada.estado === entrada.estado && p.entrada.nombre === entrada.nombre)));
  }

  function resetCamposMexico() {
    setEstadosSeleccionados([]);
    setMunicipiosPorEstado([]);
    setAmbiguosGuardados([]);
    setMunicipioInputPorEstado({});
    setDistritosAcumulados([]);
    setDistritoFallbackTexto("");
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold text-black-eske dark:text-[#EAF2F8] mb-1">
          {label}
        </h2>
        <p className="text-sm text-gray-eske-70 dark:text-[#9AAEBE]">
          Define el alcance geográfico del proyecto.
        </p>
      </div>

      {/* Ronda ABCD — «Sugerir con IA»: solo si el método gratuito (piso determinista) no dio señal; abre el modal de
          autorización y nunca corre solo. Aplica a todos los países. */}
      {(sugerenciaDisponible || sugiriendo || (vistaSugerencia && vistaSugerencia.fase !== "aplicar")) && (
        <div className="flex flex-col gap-1.5">
          {(sugerenciaDisponible || sugiriendo) && (
            <button
              type="button"
              onClick={() => setModalSugerir(true)}
              disabled={sugiriendo}
              className="self-start min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium border border-bluegreen-eske
                text-bluegreen-eske dark:text-blue-eske-20 hover:bg-bluegreen-eske/10
                disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {sugiriendo ? "Consultando…" : "Sugerir con IA"}
            </button>
          )}
          {sugiriendo && <p role="status" className="text-xs text-red-eske-60 dark:text-red-eske-10">Consultando al modelo de inteligencia artificial…</p>}
          {vistaSugerencia?.fase === "error" && (
            <p role="alert" className="text-xs text-red-eske-60 dark:text-red-eske-10">{vistaSugerencia.mensaje}</p>
          )}
          {(vistaSugerencia?.fase === "sin_senal" || vistaSugerencia?.fase === "sin_aplicar") && (
            <p role="status" className="text-xs text-black-eske-20 dark:text-[#9AAEBE]">{vistaSugerencia.mensaje}</p>
          )}
        </div>
      )}

      {/* País */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="pais" className="text-sm font-medium text-black-eske dark:text-[#C7D6E0]">
          País
        </label>
        <select
          id="pais"
          value={pais}
          onChange={(e) => {
            setPais(e.target.value);
            setEstadoTexto("");
            setMunicipioTexto("");
            resetCamposMexico();
          }}
          className={selectClass}
        >
          <option value="">— Seleccionar —</option>
          {PAISES_IBEROAMERICA.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </div>

      {/* Nivel territorial — siempre visible cuando hay país */}
      {pais && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="nivel" className="text-sm font-medium text-black-eske dark:text-[#C7D6E0] flex items-center gap-1.5">
            Nivel territorial
            <InfoTooltip
              content="Define la escala geográfica del análisis. Afecta qué fuentes se consultan y la profundidad del análisis."
              example="Municipal si tu proyecto es una presidencia municipal"
            />
          </label>
          <select
            id="nivel"
            value={nivel}
            onChange={(e) => {
              edicionesNivel.current += 1;
              setNivel(e.target.value as NivelTerritorial);
              setNivelSugerido(false);
              resetCamposMexico();
            }}
            className={selectClass}
          >
            <option value="nacional">Nacional</option>
            <option value="estatal">Estatal</option>
            <option value="municipal">Municipal</option>
            <option value="distrito_federal">Distrito electoral federal</option>
            <option value="distrito_local">Distrito electoral local</option>
          </select>
          {nivelSugerido && (
            <p className="text-xs text-bluegreen-eske dark:text-blue-eske-20">
              Sugerido a partir del nombre/descripción del proyecto — confírmalo o
              cámbialo si no corresponde.
            </p>
          )}
        </div>
      )}

      {/* === RUTA MÉXICO: control de Estados UNIFICADO (Decisión 1) ===
          Mismo control para Estatal, Municipal y Distrito federal/local —
          lo que cambia por nivel es lo que se renderiza DEBAJO. */}
      {esMexico && requiresEstado && (
        <div className="relative">
          <PartidosMultiSelect
            id="estados-mx"
            label={
              <span className="flex items-center gap-1.5">
                Estados
                <InfoTooltip
                  content="Selecciona el estado donde tienes programado ejecutar tu proyecto. (Si lo amerita, puedes seleccionar más de un estado). Esto delimita el territorio para los procesos de la aplicación."
                  example="Nayarit"
                />
              </span>
            }
            options={ESTADOS_MEXICO_OPTIONS}
            selected={estadosSeleccionados}
            onChange={(vals) => setEstadosSeleccionados(vals.filter((v) => v !== SENTINELA_LIMPIAR))}
            placeholder="Buscar estado…"
            todosLabel={SENTINELA_LIMPIAR}
          />
        </div>
      )}

      {/* Municipios — un bloque por estado seleccionado (Decisión 2) */}
      {esMexico && nivel === "municipal" && (
        estadosSeleccionados.length === 0 ? (
          <p className="text-xs text-black-eske-20 dark:text-[#6D8294] italic">
            Selecciona primero uno o varios estados.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {estadosSeleccionados.map((estadoNombre) => (
              <div
                key={estadoNombre}
                className="flex flex-col gap-1.5 border border-gray-eske-20 dark:border-white/10 rounded-lg p-3"
              >
                <div className="text-xs font-semibold text-black-eske dark:text-[#EAF2F8] flex items-center gap-1.5">
                  {estadoNombre}
                  {estadoNombre === estadosSeleccionados[0] && (
                    <InfoTooltip
                      content="Busca el municipio donde tiene lugar tu proyecto y selecciónalo (si lo amerita, puedes elegir más de uno). Si no aparece en la lista, agrégalo escribiendo su nombre."
                      example="Jiutepec"
                    />
                  )}
                </div>
                {(() => {
                  const cve = estadosConCve.find((e) => e.nombre === estadoNombre)?.cve;
                  const catalogo = catalogoMunicipios.filter((o) => o.estado === estadoNombre);
                  if (erroresMunicipios[estadoNombre]) {
                    return (
                      <p className="text-xs text-yellow-eske-70 dark:text-yellow-eske">
                        No se pudo cargar la lista de municipios de {estadoNombre} — escríbelos por nombre.
                      </p>
                    );
                  }
                  if (!cve) return null;
                  return (
                    <div className="relative">
                      <PartidosMultiSelect
                        id={`municipios-${cve}`}
                        label="Municipios"
                        options={opcionesMunicipios(cve, catalogo, municipiosPorEstado.filter((m) => m.estado === estadoNombre))}
                        selected={clavesSeleccionadas(municipiosPorEstado, estadoNombre)}
                        onChange={(vals) =>
                          setMunicipiosPorEstado((prev) =>
                            aplicarSeleccionMunicipios(prev, estadoNombre, vals.filter((v) => v !== SENTINELA_LIMPIAR), catalogo)
                          )
                        }
                        placeholder={cargandoMunicipios && catalogo.length === 0 ? "Cargando municipios…" : "Buscar municipio…"}
                        todosLabel={SENTINELA_LIMPIAR}
                        disabled={cargandoMunicipios && catalogo.length === 0}
                      />
                    </div>
                  );
                })()}
                <p className="text-[11px] text-black-eske-20 dark:text-[#9AAEBE]">
                  ¿No aparece en la lista? Agrégalo escribiendo su nombre:
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={municipioInputPorEstado[estadoNombre] ?? ""}
                    onChange={(e) => {
                      setMunicipioInputPorEstado((prev) => ({ ...prev, [estadoNombre]: e.target.value }));
                      // Texto editado — cualquier picker/aviso de la
                      // consulta anterior queda obsoleto.
                      setCandidatosPorEstado((prev) => ({ ...prev, [estadoNombre]: [] }));
                      setSugerenciasPorEstado((prev) => ({ ...prev, [estadoNombre]: null }));
                      setAvisoMunicipioPorEstado((prev) => ({ ...prev, [estadoNombre]: "" }));
                      setInfoMunicipioPorEstado((prev) => ({ ...prev, [estadoNombre]: "" }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAgregarMunicipio(estadoNombre);
                      }
                    }}
                    placeholder="ej. Atizapán de Zaragoza"
                    disabled={resolviendoPorEstado[estadoNombre]}
                    className={`${inputClass} flex-1 disabled:opacity-50`}
                  />
                  <button
                    type="button"
                    onClick={() => handleAgregarMunicipio(estadoNombre)}
                    disabled={!(municipioInputPorEstado[estadoNombre] ?? "").trim() || resolviendoPorEstado[estadoNombre]}
                    className="px-4 py-2.5 bg-bluegreen-eske text-white rounded-lg text-sm font-medium
                      hover:bg-bluegreen-eske-60 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Agregar
                  </button>
                </div>
                {resolviendoPorEstado[estadoNombre] && (
                  <p className="text-xs text-red-eske">Resolviendo…</p>
                )}
                {avisoMunicipioPorEstado[estadoNombre] && (
                  <p className="text-xs text-yellow-eske-70 dark:text-yellow-eske">
                    {avisoMunicipioPorEstado[estadoNombre]}
                  </p>
                )}
                {infoMunicipioPorEstado[estadoNombre] && (
                  <p className="text-xs text-black-eske-20 dark:text-[#9AAEBE]">
                    {infoMunicipioPorEstado[estadoNombre]}
                  </p>
                )}
                {sugerenciasPorEstado[estadoNombre] && (
                  <div className="flex flex-col gap-1.5 p-2 rounded-lg bg-gray-eske-10/60 dark:bg-white/5">
                    <p className="text-xs text-black-eske-20 dark:text-[#9AAEBE]">¿Quisiste decir…?</p>
                    <div className="flex flex-wrap gap-1.5">
                      {sugerenciasPorEstado[estadoNombre]!.candidatos.map((c) => (
                        <button
                          key={c.clave}
                          type="button"
                          onClick={() => elegirSugerenciaMunicipio(estadoNombre, c)}
                          className="px-2.5 py-1 rounded-full text-xs font-medium border border-bluegreen-eske
                            text-bluegreen-eske dark:text-blue-eske-20 hover:bg-bluegreen-eske/10 transition-colors"
                        >
                          {c.etiqueta}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => agregarTalCualMunicipio(estadoNombre, sugerenciasPorEstado[estadoNombre]!.entradaTalCual)}
                        className="px-2.5 py-1 rounded-full text-xs font-medium border border-gray-eske-30 dark:border-white/20
                          text-black-eske-20 dark:text-[#C7D6E0] hover:bg-gray-eske-10 dark:hover:bg-white/10 transition-colors"
                      >
                        Agregar «{sugerenciasPorEstado[estadoNombre]!.entradaTalCual.nombre}» tal cual
                      </button>
                    </div>
                  </div>
                )}
                {(() => {
                  // Picker de opciones reales: el del texto que se está tecleando tiene prioridad;
                  // si no hay, el de una entrada GUARDADA ambigua de este estado.
                  const tecleado = candidatosPorEstado[estadoNombre] ?? [];
                  const guardado = ambiguosGuardados.find((p) => p.entrada.estado === estadoNombre);
                  const candidatos = tecleado.length > 0 ? tecleado : guardado?.candidatos ?? [];
                  if (candidatos.length === 0) return null;
                  const reemplaza = tecleado.length > 0 ? undefined : guardado?.entrada;
                  return (
                    <div className="flex flex-col gap-1.5 p-2 rounded-lg bg-gray-eske-10/60 dark:bg-white/5">
                      <p className="text-xs text-black-eske-20 dark:text-[#9AAEBE]">
                        {reemplaza
                          ? `«${reemplaza.nombre}» (ya guardado) puede ser más de un municipio — elige cuál para fijarlo:`
                          : "Nombre ambiguo — ¿cuál de estos quisiste decir?"}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {candidatos.map((candidato) => (
                          <button
                            key={candidato.clave}
                            type="button"
                            onClick={() => elegirCandidatoMunicipio(estadoNombre, candidato, reemplaza)}
                            className="px-2.5 py-1 rounded-full text-xs font-medium border border-bluegreen-eske
                              text-bluegreen-eske dark:text-blue-eske-20 hover:bg-bluegreen-eske/10 transition-colors"
                          >
                            {candidato.etiqueta}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                {/* Las entradas CON clave ya se ven como etiquetas del selector; aquí quedan las que no tienen
                    (alta libre sin catálogo, fuera de México) — o todas si la lista no cargó. */}
                {municipiosPorEstado.filter((m) => m.estado === estadoNombre && (!m.clave || erroresMunicipios[estadoNombre])).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {municipiosPorEstado
                      .filter((m) => m.estado === estadoNombre && (!m.clave || erroresMunicipios[estadoNombre]))
                      .map((m) => (
                        <span key={m.clave ?? m.nombre} className={chipClass}>
                          {m.nombre}
                          <button
                            type="button"
                            aria-label={`Quitar ${m.nombre}`}
                            onClick={() => quitarMunicipio(m)}
                            className="ml-0.5 hover:text-red-eske focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-bluegreen-eske rounded"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {/* Distrito electoral (federal/local) — selector fusionado con clave
          compuesta "{estado}::{cve}" (Decisión 1, 26-08-16) */}
      {esMexico && esDistrito && (
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-black-eske dark:text-[#C7D6E0] flex items-center gap-1.5">
            {nivel === "distrito_federal" ? "Distritos electorales federales" : "Distritos electorales locales"}
            <InfoTooltip
              content={
                nivel === "distrito_federal"
                  ? "Selecciona el Distrito Electoral Federal para tu proyecto. (Si lo amerita, puedes seleccionar más de un distrito). Esto delimita el territorio para los procesos de la aplicación."
                  : "Selecciona el Distrito Electoral Local para tu proyecto. (Si lo amerita, puedes seleccionar más de un distrito local). Esto delimita el territorio para los procesos de la aplicación."
              }
              example={nivel === "distrito_federal" ? "D.F. 1405 PUERTO VALLARTA" : "D.L. 0927 IZTAPALAPA"}
            />
          </label>
          {estadosSeleccionados.length === 0 ? (
            <p className="text-xs text-black-eske-20 dark:text-[#6D8294] italic">
              Selecciona primero uno o varios estados.
            </p>
          ) : todosLosEstadosFallaron ? (
            <>
              <input
                type="text"
                value={distritoFallbackTexto}
                onChange={(e) => setDistritoFallbackTexto(e.target.value)}
                placeholder="ej. Distrito 27 — Iztapalapa"
                className={inputClass}
              />
              <p className="text-xs text-yellow-eske-70 dark:text-yellow-eske">
                No se pudo cargar el catálogo estructurado de distritos. Escribe el distrito y su
                cabecera manualmente — podrás corregirlo después.
              </p>
            </>
          ) : (
            <>
              {loadingDistritos && (
                <p className="text-xs text-red-eske mb-1" role="status">
                  Cargando distritos…
                </p>
              )}
              {Object.entries(erroresDistritos).map(([estadoConError]) => (
                <p key={estadoConError} className="text-xs text-yellow-eske-70 dark:text-yellow-eske">
                  No se pudo cargar el catálogo de {estadoConError} — los demás estados siguen
                  disponibles.
                </p>
              ))}
              <div className="relative">
                <PartidosMultiSelect
                  label="Distritos"
                  options={distritoOptionsMultiEstado.map((o) => ({
                    value: `${o.estado}::${o.cve}`,
                    label: formatDistritoLabel(
                      nivel as "distrito_federal" | "distrito_local",
                      getCveEntidad(o.estado),
                      o.cve,
                      o.cabecera,
                      o.nombre
                    ),
                  }))}
                  selected={distritosAcumulados.map((d) => `${d.estado}::${d.cve}`)}
                  onChange={handleDistritosFusionadoChange}
                  disabled={loadingDistritos}
                  placeholder="Buscar distrito…"
                  todosLabel={SENTINELA_LIMPIAR}
                />
              </div>
            </>
          )}

          {/* Lista de chips siempre visible — abarca TODOS los estados
              acumulados, no solo los recién cargados. */}
          {distritosAcumulados.length > 0 && (
            <div className="flex flex-col gap-1 mt-2">
              <p className="text-xs font-medium text-black-eske dark:text-[#C7D6E0] uppercase tracking-wide">
                Distritos seleccionados
              </p>
              <div className="flex flex-wrap gap-1.5">
                {distritosAcumulados.map((d) => (
                  <span key={`${d.estado}-${d.cve}`} className={chipClass}>
                    {d.estado || "(estado no especificado)"} — {formatDistritoLabel(
                      nivel as "distrito_federal" | "distrito_local",
                      d.estado ? getCveEntidad(d.estado) : null,
                      d.cve,
                      d.nombre,
                      d.nombre
                    )}
                    <button
                      type="button"
                      aria-label={`Quitar ${d.estado} — ${d.nombre}`}
                      onClick={() => quitarDistrito(d.cve, d.estado ?? "")}
                      className="ml-0.5 hover:text-red-eske focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-bluegreen-eske rounded"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* === RUTA OTROS PAÍSES: campos de texto libre === */}
      {!esMexico && pais && requiresEstado && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="estado-texto" className="text-sm font-medium text-black-eske dark:text-[#C7D6E0]">
            {nivel === "estatal" ? "Estado / Provincia / Región" :
             esDistrito ? "Circunscripción / Distrito" :
             "Estado o región"}
          </label>
          <input
            id="estado-texto"
            type="text"
            value={estadoTexto}
            onChange={(e) => setEstadoTexto(e.target.value)}
            placeholder="ej. Buenos Aires"
            className={inputClass}
          />
        </div>
      )}

      {!esMexico && pais && requiresMunicipio && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="municipio-texto" className="text-sm font-medium text-black-eske dark:text-[#C7D6E0]">
            {esDistrito ? "Distrito / circunscripción" : "Municipio / localidad"}
          </label>
          <input
            id="municipio-texto"
            type="text"
            value={municipioTexto}
            onChange={(e) => { setMunicipioTexto(e.target.value); setVistaVerificacion(null); }}
            placeholder={esDistrito ? "ej. Circunscripción 3" : "ej. La Plata"}
            className={inputClass}
          />
        </div>
      )}

      {/* Fase 5 (Ronda 8, 26-08-18) — Escenario A (Clase B, fuera de
          México, sin catálogo estructurado). Acción explícita del
          usuario — nunca automático. Solo VERIFICA con fuentes reales
          citables, nunca sustituye el texto libre ya escrito. */}
      {!esMexico && pais && (estadoTexto.trim() || municipioTexto.trim()) && (
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setModalVerificar(true)}
            disabled={verificandoAsistente}
            className="self-start min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium border border-bluegreen-eske
              text-bluegreen-eske dark:text-blue-eske-20 hover:bg-bluegreen-eske/10
              disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {verificandoAsistente ? "Verificando…" : "Verificar con asistente"}
          </button>
          {verificandoAsistente && <p role="status" className="text-xs text-red-eske-60 dark:text-red-eske-10">Buscando fuentes reales…</p>}
          {vistaVerificacion?.fase === "datos" && (
            <div className="flex flex-col gap-1.5 p-2.5 rounded-lg bg-green-eske/5 border border-green-eske/20">
              <p className="text-xs font-medium text-green-eske">✓ Verificado con fuentes reales</p>
              {vistaVerificacion.resultado.indicadores.map((ind, i) => (
                <div key={i} className="text-xs text-black-eske-20 dark:text-[#9AAEBE]">
                  <p>{ind.valor}</p>
                  <a href={ind.url} target="_blank" rel="noopener noreferrer" className="text-bluegreen-eske dark:text-blue-eske-20 hover:underline">
                    {ind.fuente}{ind.fecha ? ` — ${ind.fecha}` : ""}
                  </a>
                </div>
              ))}
            </div>
          )}
          {vistaVerificacion?.fase === "sin_resultados" && (
            <p className="text-xs text-black-eske-20 dark:text-[#6D8294] italic">{vistaVerificacion.mensaje}</p>
          )}
          {vistaVerificacion?.fase === "error" && (
            <p role="alert" className="text-xs text-red-eske-60 dark:text-red-eske-10">{vistaVerificacion.mensaje}</p>
          )}
        </div>
      )}

      {/* Vista previa del territorio */}
      {territorio?.nombre && (
        <div className="bg-bluegreen-eske/5 border border-bluegreen-eske/20 rounded-lg px-4 py-3">
          <p className="text-xs text-bluegreen-eske font-medium uppercase tracking-wide mb-0.5">
            Territorio seleccionado
          </p>
          <p className="text-sm font-semibold text-black-eske dark:text-[#EAF2F8]">
            {territorio.nombre}
          </p>
          {territorio.pais && territorio.pais !== "México" && (
            <p className="text-xs text-black-eske-20 dark:text-[#9AAEBE] mt-0.5">{territorio.pais}</p>
          )}
        </div>
      )}

      {modalSugerir && (
        <ModalAutorizacionIA
          textos={textosModalAutorizacionIA("sugerir_territorio", {
            avisos: prepararEntradaSugerencia(nombreProyecto ?? "", descripcionProyecto ?? "").avisos,
          })}
          onConfirmar={() => void sugerirConIA({ autorizarIA: true })}
          onCancelar={() => setModalSugerir(false)}
        />
      )}
      {modalVerificar && (
        <ModalAutorizacionIA
          textos={textosModalAutorizacionIA("verificar_territorio_libre", {
            territorio: [municipioTexto.trim(), estadoTexto.trim(), pais].filter(Boolean).join(", "),
          })}
          onConfirmar={() => void handleVerificarAsistente({ autorizarIA: true })}
          onCancelar={() => setModalVerificar(false)}
        />
      )}

      <div className="flex justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 border border-gray-eske-30 dark:border-white/10 text-gray-eske-80 dark:text-[#C7D6E0]
            rounded-lg text-sm font-medium hover:bg-gray-eske-10 dark:hover:bg-white/5 transition-colors"
        >
          {backLabel}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!canContinue}
          className="px-6 py-2.5 bg-bluegreen-eske text-white rounded-lg text-sm
            font-medium transition-colors hover:bg-bluegreen-eske-60
            disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {nextLabel}
        </button>
      </div>
    </div>
  );
}
