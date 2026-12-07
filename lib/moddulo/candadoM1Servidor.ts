// lib/moddulo/candadoM1Servidor.ts
// SERVER-ONLY (fingerprint → node:crypto). The H15 confirmation lock of the routes that REPLACE or REMOVE
// the reviewed M1 (generate-m1-express «Nuevo análisis», import-pestel and link-moddulo «vincular»,
// unlink-pestel «desvincular»). It is the same lock m1-reopen applies: the lines and the fingerprint are
// computed from the REAL state of the project document; without `confirmar` + `huella`, or with a stale
// `huella`, the route answers 409 and writes nothing.
//
// The routes call it twice: once before the costly work (so the 409 costs nothing) and once INSIDE the
// final transaction, against the fingerprint the user confirmed (the state may have changed meanwhile).

import { NextResponse } from "next/server";
import { analizarM1, type ExploracionParaM1 } from "./m1Servidor";
import { huellaTexto } from "./m1Huella";
import { borradorCabeEnCopia } from "./borradorCopia";
import { hayAlgoQueVersionarAlDesvincular } from "./versionado/artefactosF2";
import {
  decidirCandadoM1,
  firmaImpactoM1,
  lineasImpactoM1,
  requiereConfirmacionM1,
  type AccionM1,
} from "./impactoM1";

export type DecisionCandadoM1Servidor =
  | { accion: "continuar" }
  | { accion: "requiere_confirmacion" | "huella_vencida"; lineas: string[]; huella: string; sinAnalisis?: true };

export function decidirCandadoM1Servidor(
  exp: ExploracionParaM1 | undefined,
  accion: Exclude<AccionM1, "reabrir">,
  c: {
    confirmar: unknown;
    huella: unknown;
    /** unlink-pestel: asks even on a clean project. */
    siempre?: boolean;
    /** C4c-0b: the calling route saves the current state in the history before replacing it (import-pestel, link-moddulo). */
    registraHistorial?: boolean;
    /** C4c-0b: link-moddulo found no analysis, so it only replaces `linkedSource` (motors and `m1` stay). */
    sinAnalisis?: boolean;
  }
): DecisionCandadoM1Servidor {
  const a = analizarM1(exp);
  const huellaActual = huellaTexto(firmaImpactoM1(c.sinAnalisis === true ? { ...a.impacto, sinAnalisis: true } : a.impacto, accion));
  const decision = decidirCandadoM1({
    requiere: c.siempre === true || requiereConfirmacionM1(a.impacto, accion),
    huellaActual,
    confirmar: c.confirmar === true,
    huellaRecibida: typeof c.huella === "string" ? c.huella : null,
  });
  if (decision === "continuar") return { accion: "continuar" };
  // C4c-2b: solo al desvincular y solo para las LÍNEAS (no entra a la huella ni corre en cada GET del proyecto): «Se guardará
  // una copia en el historial.» únicamente si el borrador que se destruye cabe en la copia (misma regla de bytes que la ruta).
  const borradorCabe = () =>
    borradorCabeEnCopia({
      draftDVS: exp?.draftDVS,
      motorAprobaciones: exp?.motorAprobaciones ?? {},
      m1Huella: typeof a.m1?.generacion?.huella === "string" ? a.m1.generacion.huella : null,
    });
  let impacto = accion === "desvincular" && a.impacto.hayBorrador ? { ...a.impacto, copiaSeGuardara: borradorCabe() } : a.impacto;
  // C4c-0b: the same condition that asks for the previous version; never promised if the motors draft would not fit.
  // Without an analysis nothing but the current map is removed (the draft is not destroyed): the sentence needs a map.
  const hayCopia = c.sinAnalisis === true
    ? a.impacto.hayPayload
    : hayAlgoQueVersionarAlDesvincular(exp as never) && (!a.impacto.hayBorrador || borradorCabe());
  if (c.registraHistorial === true && hayCopia) impacto = { ...impacto, copiaDelEstado: true };
  if (c.sinAnalisis === true) impacto = { ...impacto, sinAnalisis: true };
  return {
    accion: decision,
    lineas: lineasImpactoM1(impacto, accion),
    huella: huellaActual,
    ...(c.sinAnalisis === true ? { sinAnalisis: true as const } : {}),
  };
}

/** The 409 of the lock: same codes and shape as m1-reopen. Nothing was written. */
export function respuestaCandadoM1(d: Exclude<DecisionCandadoM1Servidor, { accion: "continuar" }>): NextResponse {
  return NextResponse.json(
    {
      error: d.accion === "huella_vencida" ? "reemplazo_huella_vencida" : "reemplazo_requiere_confirmacion",
      lineas: d.lineas,
      huella: d.huella,
      ...(d.sinAnalisis ? { sinAnalisis: true } : {}),
    },
    { status: 409 }
  );
}
