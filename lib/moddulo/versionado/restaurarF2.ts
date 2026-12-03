// lib/moddulo/versionado/restaurarF2.ts
// C4c-1 — piezas de «volver a una versión anterior del análisis de la Fase 2» (artefacto `f2M1`). SOLO SERVIDOR (usa
// `huellaMapaPESTEL`, node:crypto). Sin Firestore: la ruta `POST /api/moddulo/f2/m1/volver` hace las lecturas y escrituras.
//
// Lo genérico (`leerVersionObjetivo`, `huellaRestauracion`, `armarCambioRestauracion`, `decidirConfirmacionVolver`) se
// IMPORTA de `restaurar.ts` y `restaurarF3.ts`; aquí vive solo lo propio de F2. No se unifica el cableado entre fases (regla
// de tres, H-V100).
//
// Qué se restaura: solo `f2M1` = `{kind, mapa, ediciones, origen}`. El M1 vuelve SIN aprobar (`m1.aprobacion`,
// `reabiertoEn`/`reabiertoPor` y `generacion` se quitan; `generacion` solo se repone con la casilla de copia), y NUNCA se
// toca `dvs` ni `m1.finalizacion` (el sello del Reporte F2: sigue diciendo de qué análisis salió). `fuentesConsultadas` y
// `xpctoSnapshotAtGeneration` tampoco se tocan (límite declarado).

import { huellaContenido } from "@/lib/versionado/huella";
import { huellaMapaPESTEL } from "@/lib/moddulo/m1Huella";
import { enAIso, type ExploracionCruda } from "@/lib/moddulo/versionado/artefactosF2";

type Doc = Record<string, unknown>;
const esObjeto = (v: unknown): v is Doc => v !== null && typeof v === "object" && !Array.isArray(v);

export const MOTIVO_RESTAURACION_F2 = "restauracion";

// ---- la versión elegida ----

export interface ContenidoVersionF2 {
  kind: "express" | "T22";
  mapa: Doc;
  ediciones: Doc;
  origen?: Doc;
  /** 2c-2c — ISO; ausente en las versiones anteriores a ese corte. */
  generadoEn?: string;
}

/**
 * Lee el `contenido` de una versión de `f2M1` y dice si se puede restaurar. NO se restaura: la versión «sin M1» (la que crea
 * desvincular: `kind: null`), un `kind` desconocido ni una sin mapa (T22 pendiente o restos). Todas → `null`
 * (el servidor responde `version_no_restaurable`).
 */
export function contenidoRestaurable(contenido: unknown): ContenidoVersionF2 | null {
  if (!esObjeto(contenido)) return null;
  const { kind, mapa, ediciones, origen, generadoEn } = contenido;
  const generado = enAIso(generadoEn);
  if (kind !== "express" && kind !== "T22") return null;
  if (!esObjeto(mapa) || Object.keys(mapa).length === 0) return null;
  return {
    kind,
    mapa,
    ediciones: esObjeto(ediciones) ? ediciones : {},
    ...(esObjeto(origen) ? { origen } : {}),
    ...(generado ? { generadoEn: generado } : {}),
  };
}

// ---- matriz de origen ----

export type CodigoOrigenF2 = "origen_distinto" | "sin_origen" | "pestel_vs_express" | "sin_vinculo" | "express_vs_pestel";

/**
 * Versión elegida V contra el vínculo ACTUAL del proyecto. `null` = permitido. La ruta NO lee `pestel_projects` ni
 * `pestel_analyses`: la decisión es solo entre `linkedSource` vigente y `origen` de la versión.
 *  · T22 sin `origen` → `sin_origen` (cualquier vínculo actual) · T22 → Express `pestel_vs_express` · T22 → sin vínculo
 *    `sin_vinculo` · T22 → T22 con otro `sourceId` `origen_distinto` · T22 → mismo `sourceId`: permitido.
 *  · Express → Express o sin vínculo: permitido · Express → T22 `express_vs_pestel`.
 */
export function decidirOrigenF2(v: ContenidoVersionF2, actual: ExploracionCruda["linkedSource"]): CodigoOrigenF2 | null {
  const kindActual = typeof actual?.kind === "string" ? actual.kind : null;
  if (v.kind === "express") return kindActual === null || kindActual === "express" ? null : "express_vs_pestel";
  // v.kind === "T22"
  const sourceIdV = typeof v.origen?.sourceId === "string" && v.origen.sourceId.length > 0 ? v.origen.sourceId : null;
  if (sourceIdV === null) return "sin_origen";
  if (kindActual === null) return "sin_vinculo";
  if (kindActual !== "T22") return "pestel_vs_express";
  return actual?.sourceId === sourceIdV ? null : "origen_distinto";
}

// ---- lo que se escribe ----

/** El `linkedSource` que deja la restauración: T22 con los campos de `origen` + `mapa`; Express reconstruido del `projectId`. */
export function linkedSourceDesdeVersion(v: ContenidoVersionF2, projectId: string): Doc {
  if (v.kind === "express") return { kind: "express", componente: "moddulo", sourceId: projectId, payload: v.mapa };
  const o = v.origen ?? {};
  return {
    kind: "T22",
    componente: typeof o.componente === "string" ? o.componente : "centinela",
    sourceId: o.sourceId,
    ...(typeof o.sourceAnalysisId === "string" ? { sourceAnalysisId: o.sourceAnalysisId } : {}),
    payload: v.mapa,
    ...(esObjeto(o.huellaFuente) ? { huellaFuente: o.huellaFuente } : {}),
    ...(esObjeto(o.aprobacionOrigen) ? { aprobacionOrigen: o.aprobacionOrigen } : {}),
  };
}

/** Lo que se recupera de la copia con la casilla (`f2Motores`). */
export interface CopiaParaRestaurar {
  draftDVS: Doc;
  motorAprobaciones: Doc;
  m1Huella: string | null;
}

/** 2c-2c — de dónde viene el M1 restaurado. `versionN: null` = el id elegido no se pudo leer (la clave se omite). */
export interface Recuperacion {
  versionN: number | null;
}

/** `m1.recuperadoDe`: sin claves `undefined`. */
export function marcaRecuperado(v: ContenidoVersionF2, r: Recuperacion, en: unknown): Doc {
  return {
    ...(r.versionN !== null && Number.isInteger(r.versionN) && r.versionN >= 1 ? { versionN: r.versionN } : {}),
    en,
    ...(v.generadoEn ? { generadoEn: v.generadoEn } : {}),
  };
}

/** `phases.exploracion` DESPUÉS de volver (para armar `estadoF2M1` y el `vivo` con las MISMAS funciones que lo leen). */
export function exploracionDespuesDeVolver(
  exp: ExploracionCruda & Doc,
  v: ContenidoVersionF2,
  projectId: string,
  instante: unknown,
  copia: CopiaParaRestaurar | null,
  recuperacion?: Recuperacion
): ExploracionCruda & Doc {
  const m1Previo = (esObjeto(exp.m1) ? exp.m1 : {}) as Doc;
  const m1: Doc = { ...(m1Previo.finalizacion !== undefined ? { finalizacion: m1Previo.finalizacion } : {}), creadoEn: instante, ediciones: v.ediciones };
  if (recuperacion) m1.recuperadoDe = marcaRecuperado(v, recuperacion, instante);
  if (copia && copia.m1Huella) m1.generacion = { huella: copia.m1Huella, en: instante };
  const { draftDVS: _d, motorAprobaciones: _m, ...resto } = exp;
  void _d; void _m;
  return {
    ...resto,
    linkedSource: linkedSourceDesdeVersion(v, projectId),
    m1,
    ...(copia ? { draftDVS: copia.draftDVS, motorAprobaciones: copia.motorAprobaciones } : {}),
  } as ExploracionCruda & Doc;
}

export interface ValoresCampoF2 {
  /** `FieldValue.delete()` */
  borrar: unknown;
  /** `Timestamp.fromDate(instante)` (un solo instante por operación) */
  ahora: unknown;
}

/**
 * Las claves con puntos de UN `tx.update`. `m1` se escribe campo a campo para CONSERVAR `m1.finalizacion` (el sello del
 * Reporte F2); `dvs` no aparece. Con copia: borrador, aprobaciones y `m1.generacion` salen de ella; sin copia: se borran.
 */
export function camposDeVolver(
  v: ContenidoVersionF2,
  projectId: string,
  fv: ValoresCampoF2,
  copia: CopiaParaRestaurar | null,
  recuperacion?: Recuperacion
): Record<string, unknown> {
  const e = "phases.exploracion";
  return {
    [`${e}.linkedSource`]: linkedSourceDesdeVersion(v, projectId),
    [`${e}.m1.creadoEn`]: fv.ahora,
    ...(recuperacion ? { [`${e}.m1.recuperadoDe`]: marcaRecuperado(v, recuperacion, fv.ahora) } : {}),
    [`${e}.m1.ediciones`]: v.ediciones,
    [`${e}.m1.aprobacion`]: fv.borrar,
    [`${e}.m1.reabiertoEn`]: fv.borrar,
    [`${e}.m1.reabiertoPor`]: fv.borrar,
    [`${e}.m1.generacion`]: copia && copia.m1Huella ? { huella: copia.m1Huella, en: fv.ahora } : fv.borrar,
    [`${e}.draftDVS`]: copia ? copia.draftDVS : fv.borrar,
    [`${e}.motorAprobaciones`]: copia ? copia.motorAprobaciones : {},
  };
}

// ---- copias de los motores (f2Motores) ----

export interface CopiaCandidata {
  versionId: string;
  n: number;
  contenido: CopiaParaRestaurar;
  /** ISO (o null si la marca de tiempo no es legible). El servidor no formatea fechas. */
  en: string | null;
}

/**
 * La copia que se OFRECE: la `f2Motores` MÁS RECIENTE (mayor `n`) cuyo `m1Huella` es igual a `huellaMapaPESTEL(V.mapa)`
 * (recalculada aquí, no se confía en un campo guardado). Una copia `contenidoOmitido` no trae `contenido` y nunca se
 * ofrece. Recibe los documentos de la colección `versiones` YA filtrados por `artefacto == "f2Motores"` (consulta sin
 * índice compuesto: ≤ 20 por la retención) y elige en memoria.
 */
export function elegirCopiaCandidata(
  versiones: ReadonlyArray<{ id: string; data: Doc }>,
  mapaV: Doc
): CopiaCandidata | null {
  const huellaV = huellaMapaPESTEL(mapaV);
  let mejor: CopiaCandidata | null = null;
  for (const { id, data } of versiones) {
    if (data.artefacto !== "f2Motores" || data.contenidoOmitido === true) continue;
    const c = data.contenido;
    if (!esObjeto(c) || c.m1Huella !== huellaV || !esObjeto(c.draftDVS)) continue;
    const n = typeof data.n === "number" ? data.n : -1;
    if (mejor && mejor.n >= n) continue;
    mejor = {
      versionId: id,
      n,
      contenido: { draftDVS: c.draftDVS, motorAprobaciones: esObjeto(c.motorAprobaciones) ? c.motorAprobaciones : {}, m1Huella: c.m1Huella as string },
      en: enAIso(data.en),
    };
  }
  return mejor;
}

/**
 * La fecha del éxito («elige la versión del análisis del {fecha}»): la `en` de la versión VIGENTE de `f2M1` (antes de
 * volver) SOLO si su mapa es el del que se generó el borrador que se reemplaza (`m1Huella`). Con deriva, sin historial o
 * sin fecha legible → `null` (el texto sale sin fecha).
 */
export function fechaDeLaCopia(vigente: { contenido?: unknown; en?: unknown } | null, m1Huella: string | null): string | null {
  if (!vigente || !m1Huella || !esObjeto(vigente.contenido) || !esObjeto(vigente.contenido.mapa)) return null;
  return huellaMapaPESTEL(vigente.contenido.mapa) === m1Huella ? enAIso(vigente.en) : null;
}

// ---- huella, sin_cambios, textos ----

export interface EntradaExtrasF2 {
  huellaPayload: string | null;
  hayAprobacion: boolean;
  borrador: unknown;
  motoresAprobados: readonly string[];
  hayDvs: boolean;
  kindActual: string | null;
  sourceIdActual: string | null;
  ediciones: unknown;
  copiaId: string | null;
}

/** Lo propio de F2 que entra a la huella de la pregunta (sin uid ni contenido: solo hashes, banderas e ids de versión). */
export function extrasHuellaVolverF2(e: EntradaExtrasF2) {
  return {
    huellaPayload: e.huellaPayload,
    hayAprobacion: e.hayAprobacion,
    hashBorrador: e.borrador ? huellaContenido(e.borrador) : null,
    motoresAprobados: [...e.motoresAprobados].sort(),
    hayDvs: e.hayDvs,
    kindActual: e.kindActual,
    sourceIdActual: e.sourceIdActual,
    hashEdiciones: huellaContenido(e.ediciones ?? {}),
    copiaId: e.copiaId,
  };
}

export interface EntradaSinCambiosF2 {
  objetivo: string;
  vigente: string | null;
  /** El vivo cambió sin registro: true / false / null = no se puede saber (ante la duda se deja volver). */
  deriva: boolean | null;
  hayAprobacion: boolean;
  hayBorrador: boolean;
  motoresAprobados: readonly string[];
  recuperarMotores: boolean;
}

/** Misma versión vigente, sin deriva, M1 sin aprobar y sin borrador ni motores aprobados que quitar, y sin casilla. */
export function esSinCambiosF2(e: EntradaSinCambiosF2): boolean {
  return (
    e.vigente !== null &&
    e.objetivo === e.vigente &&
    e.deriva === false &&
    !e.hayAprobacion &&
    !e.hayBorrador &&
    e.motoresAprobados.length === 0 &&
    !e.recuperarMotores
  );
}

export interface EntradaLineasF2 {
  estabaAprobado: boolean;
  edicionesCambian: boolean;
  hayBorrador: boolean;
  motoresAprobadosSinBorrador: readonly string[];
  hayDvs: boolean;
}

/**
 * Líneas CONDICIONALES de la pregunta, en español cotidiano (sin siglas nuevas). Sin fecha ni frase de apertura: las
 * compone la interfaz con la fila del panel.
 */
export function lineasDeVolverF2(e: EntradaLineasF2): string[] {
  const l: string[] = [];
  if (e.estabaAprobado) l.push("El análisis está aprobado. Al volver quedará sin aprobar y tendrás que aprobarlo otra vez.");
  if (e.edicionesCambian) l.push("Las ediciones que hiciste a las categorías se reemplazan por las de esa versión.");
  if (e.hayBorrador) l.push(`${TEXTO_MOTORES_SE_QUITAN} ${TEXTO_PREGUNTA_COPIA}`);
  else if (e.motoresAprobadosSinBorrador.length > 0) l.push(TEXTO_APROBACIONES_SIN_BORRADOR);
  if (e.hayDvs) l.push(TEXTO_REPORTE_F2);
  return l;
}

export const TEXTO_MOTORES_SE_QUITAN = "Los motores M2 a M5 que ya generaste, y sus aprobaciones, se quitan de la pantalla.";
export const TEXTO_PREGUNTA_COPIA = "Se guardará una copia en el historial.";
/** H-V104: aprobaciones de motores SIN borrador: se quitan y no se copian (no hay nada que copiar). */
export const TEXTO_APROBACIONES_SIN_BORRADOR = "Las aprobaciones de los motores se quitan y no se pueden recuperar.";
/** Cierto por el código: `motoresSinGenerar` (`m1Aprobacion.ts`) y `motivoNoCerrarF2` (`pantallaM1.ts`) → `reporte_f2_de_otro_analisis`. */
export const TEXTO_REPORTE_F2 =
  "El Reporte F2 que ya finalizaste no cambia y puede quedar desfasado del análisis: no podrás cerrar la fase hasta que el reporte corresponda al análisis aprobado.";

// Plantillas del éxito con copia: viven en `textosVolverF2.ts` (sin dependencias del servidor, las usa la pantalla).
export { TEXTO_EXITO_COPIA_CON_FECHA, TEXTO_EXITO_COPIA_SIN_FECHA } from "@/lib/moddulo/versionado/textosVolverF2";

export interface EntradaDetalleF2 {
  teniaAprobacion: boolean;
  borradorDescartado: boolean;
  motoresAprobadosDescartados: readonly string[];
  /** `undefined` = no había borrador (la clave se omite). */
  copiaMotores?: boolean;
  motoresRecuperados: boolean;
  reporteF2Conservado: boolean;
  /** 2c-2b — número de la versión a la que se volvió; `null` (id ilegible) omite la clave: el registrador solo admite números. */
  volvioAVersion?: number | null;
}

const MOTORES = ["M2", "M3", "M4", "M5"] as const;

/** `detalle` del evento: solo banderas, nombres de motor (M2..M5) y el número de versión; nunca contenido, ids ni textos del usuario. */
export function detalleDeVolverF2(e: EntradaDetalleF2): Record<string, string | number | boolean | string[]> {
  return {
    teniaAprobacion: e.teniaAprobacion,
    borradorDescartado: e.borradorDescartado,
    motoresAprobadosDescartados: MOTORES.filter((m) => e.motoresAprobadosDescartados.includes(m)),
    reporteF2Conservado: e.reporteF2Conservado,
    ...(e.copiaMotores !== undefined ? { copiaMotores: e.copiaMotores } : {}),
    ...(e.motoresRecuperados ? { motoresRecuperados: true } : {}),
    ...(typeof e.volvioAVersion === "number" && Number.isInteger(e.volvioAVersion) && e.volvioAVersion >= 1
      ? { volvioAVersion: e.volvioAVersion }
      : {}),
  };
}
