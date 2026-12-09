// lib/moddulo/versionado/m1Nuevo.ts
// C4c-0b — SERVER-ONLY. Registro en el historial del acto de poner un análisis NUEVO en la Fase 2. Lo usan `import-pestel`
// (0b-1b), `link-moddulo` (0b-2) y `generate-m1-express` (0b-3, con `autorizacionIA`). Mismo patrón que `unlink-pestel`: el llamador pasa el documento RELEÍDO dentro de su
// transacción y llama ANTES de su primera escritura.
//
// En el contenido de las versiones no entra ningún campo nuevo: `origen` y `generadoEn` salen de `estadoF2M1`.

import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { prepararVersion, type PlanVersion } from "@/lib/versionado/registrar";
import { analizarM1, type ExploracionParaM1 } from "@/lib/moddulo/m1Servidor";
import {
  AMBITO_F2,
  FASE_F2,
  NOMBRE_F2_M1,
  NOMBRE_F2_MOTORES,
  PUNTERO_F2,
  copiaMotoresRestaurable,
  detalleDesvinculacion,
  estadoF2M1,
  estadoF2Motores,
  hayAlgoQueVersionarAlDesvincular,
  vivoF2M1,
  type ExploracionCruda,
} from "./artefactosF2";

export const MOTIVO_IMPORTACION_PESTEL = "importacion_pestel";
export const MOTIVO_ACTUALIZACION_PESTEL = "actualizacion_pestel";
export const MOTIVO_VINCULO_SIN_ANALISIS = "vinculo_sin_analisis";
export const MOTIVO_ANALISIS_EXPRESS = "analisis_express";

/** El pedazo del vínculo que deciden las dos reglas de importación. */
export interface VinculoImportado {
  kind?: unknown;
  sourceId?: unknown;
  sourceAnalysisId?: unknown;
  huellaFuente?: { v?: unknown; h?: unknown } | null;
  payload?: unknown;
}

/**
 * ¿El vínculo vigente ya es EXACTAMENTE esta importación? Compara cuatro cosas: hay mapa, mismo proyecto de PESTEL,
 * mismo análisis y misma huella de contenido (versión de la regla y hash). Solo mira el vínculo VIGENTE, no el
 * historial: A → B → A son tres importaciones. Sin huella guardada no es «la misma» (la ruta decide ese caso antes).
 */
export function esMismaImportacion(
  vigente: VinculoImportado | null | undefined,
  nueva: { sourceId: string; sourceAnalysisId: string; huellaFuente: { v: number; h: string } }
): boolean {
  return (
    !!vigente?.payload &&
    vigente.sourceId === nueva.sourceId &&
    vigente.sourceAnalysisId === nueva.sourceAnalysisId &&
    vigente.huellaFuente?.v === nueva.huellaFuente.v &&
    vigente.huellaFuente?.h === nueva.huellaFuente.h
  );
}

/** «Actualización» solo si el vigente es un análisis (con mapa) del MISMO proyecto de PESTEL. */
export function motivoDeImportacion(vigente: VinculoImportado | null | undefined, pestelProjectId: string): string {
  const mismoPestel = vigente?.kind === "T22" && vigente.sourceId === pestelProjectId && !!vigente.payload;
  return mismoPestel ? MOTIVO_ACTUALIZACION_PESTEL : MOTIVO_IMPORTACION_PESTEL;
}

export interface EntradaM1Nuevo {
  raiz: DocumentReference;
  /** El documento del proyecto leído DENTRO de la transacción. */
  datosRaiz: Record<string, unknown> | undefined;
  /** El `linkedSource` que se va a escribir. */
  linkedSource: NonNullable<ExploracionCruda["linkedSource"]>;
  uid: string;
  /** El mismo instante que recibe `camposNuevoM1`. */
  instante: Date;
  motivo: string;
  /**
   * C4c-0b-3 — only `generate-m1-express`: the act called the model. With it the change is `regeneracion_ia`, from the
   * `ia` source and with `autorizadoPor` (the session's uid) / `autorizadoEn` (when the server received the authorized
   * request). Without it the version is exactly the one `import-pestel` and `link-moddulo` wrote before 0b-3.
   */
  autorizacionIA?: { por: string; en: string };
}

/**
 * The approval counts in the row only if there was an analysis on screen: linking without an analysis (and cancelling
 * that pending link) keeps `m1.aprobacion` stored with no map, and the next row would say it was approved.
 */
function aprobacionDelAnalisisVigente(exp: (ExploracionCruda & ExploracionParaM1) | undefined) {
  return analizarM1(exp).impacto.hayPayload ? (exp?.m1?.aprobacion ?? null) : null;
}

/**
 * La versión PREVIA solo se pide cuando hay algo que conservar (la misma condición que la desvinculación) o ya hay
 * historial (para detectar cambios sin registro). Así un proyecto sin análisis no crea una «Versión 1» vacía.
 */
export async function prepararM1Nuevo(tx: Transaction, i: EntradaM1Nuevo): Promise<PlanVersion> {
  const phases = i.datosRaiz?.phases as Record<string, unknown> | undefined;
  const exp = phases?.exploracion as (ExploracionCruda & ExploracionParaM1 & { dvs?: unknown; revision?: unknown }) | undefined;
  const expDespues: ExploracionCruda = {
    ...(exp as ExploracionCruda | undefined),
    linkedSource: i.linkedSource,
    m1: { creadoEn: i.instante },
    draftDVS: undefined,
    motorAprobaciones: {},
  };
  const conPrevio = hayAlgoQueVersionarAlDesvincular(exp) || !!exp?.revision;
  // Point-in-time copy of the motors draft this act destroys (same rule as unlinking).
  const copia = estadoF2Motores(exp);
  return prepararVersion(tx, {
    raiz: i.raiz,
    datosRaiz: i.datosRaiz,
    punteroCampo: PUNTERO_F2,
    ambito: AMBITO_F2,
    fase: FASE_F2,
    tipoCambio: i.autorizacionIA ? "regeneracion_ia" : "ajuste_manual",
    por: i.uid,
    ...(i.autorizacionIA ? { autorizadoPor: i.autorizacionIA.por, autorizadoEn: i.autorizacionIA.en } : {}),
    fuente: i.autorizacionIA ? "ia" : "usuario",
    motivo: i.motivo,
    detalle: detalleDesvinculacion({
      aprobacion: aprobacionDelAnalisisVigente(exp),
      motoresAprobados: analizarM1(exp).impacto.motoresAprobados,
      hayBorrador: !!exp?.draftDVS,
      hayReporteF2: !!exp?.dvs,
      ...(copia ? { copiaMotores: copiaMotoresRestaurable(copia) } : {}),
    }),
    artefactos: [
      {
        artefacto: NOMBRE_F2_M1,
        ...estadoF2M1(expDespues, { aprobado: false, por: i.uid, en: i.instante.toISOString() }),
        vivo: vivoF2M1(expDespues),
        ...(conPrevio ? { estadoPrevio: estadoF2M1(exp), vivoPrevio: vivoF2M1(exp) } : {}),
      },
      ...(copia ? [{ artefacto: NOMBRE_F2_MOTORES, ...copia }] : []),
    ],
  });
}

/**
 * C4c-0b-2 — `link-moddulo` when no analysis was found in the PESTEL project: ONLY `linkedSource` is replaced. The `m1`
 * record, the motors draft and their approvals stay, so there is no motors copy and nothing is reported as discarded.
 * The previous version keeps the analysis map that disappears.
 */
export async function prepararVinculoSinAnalisis(tx: Transaction, i: Omit<EntradaM1Nuevo, "motivo">): Promise<PlanVersion> {
  const phases = i.datosRaiz?.phases as Record<string, unknown> | undefined;
  const exp = phases?.exploracion as (ExploracionCruda & ExploracionParaM1 & { dvs?: unknown; revision?: unknown }) | undefined;
  const expDespues: ExploracionCruda = { ...(exp as ExploracionCruda | undefined), linkedSource: i.linkedSource };
  const conPrevio = hayAlgoQueVersionarAlDesvincular(exp) || !!exp?.revision;
  return prepararVersion(tx, {
    raiz: i.raiz,
    datosRaiz: i.datosRaiz,
    punteroCampo: PUNTERO_F2,
    ambito: AMBITO_F2,
    fase: FASE_F2,
    tipoCambio: "ajuste_manual",
    por: i.uid,
    fuente: "usuario",
    motivo: MOTIVO_VINCULO_SIN_ANALISIS,
    detalle: detalleDesvinculacion({
      aprobacion: aprobacionDelAnalisisVigente(exp),
      motoresAprobados: [],
      hayBorrador: false,
      hayReporteF2: !!exp?.dvs,
    }),
    artefactos: [
      {
        artefacto: NOMBRE_F2_M1,
        ...estadoF2M1(expDespues, { aprobado: false, por: i.uid, en: i.instante.toISOString() }),
        vivo: vivoF2M1(expDespues),
        ...(conPrevio ? { estadoPrevio: estadoF2M1(exp), vivoPrevio: vivoF2M1(exp) } : {}),
      },
    ],
  });
}
