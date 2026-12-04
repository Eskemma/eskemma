// app/api/moddulo/f2/import-pestel/route.ts
// POST { projectId, pestAnalysisId }
// Importa un análisis de Centinela PESTEL al proyecto Moddulo F2.
// Transforma las señales tripartitas al formato MapaPESTEL de F2.

import { type NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { exploracionCerrada, respuestaFaseCerrada } from "@/lib/moddulo/faseCerrada";
import { adminDb } from "@/lib/firebase-admin";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import type { MapaPESTEL, LinkedSourceRef } from "@/types/moddulo.types";
import { camposNuevoM1 } from "@/lib/moddulo/m1Escritura";
import { aplicarVersion } from "@/lib/versionado/registrar";
import { esMismaImportacion, motivoDeImportacion, prepararM1Nuevo } from "@/lib/moddulo/versionado/m1Nuevo";
import { respuestaDeErrorHistorial } from "@/lib/moddulo/versionado/respuestaHistorial";
import { FASE_F2 } from "@/lib/moddulo/versionado/artefactosF2";
import { decidirCandadoM1Servidor, respuestaCandadoM1, type DecisionCandadoM1Servidor } from "@/lib/moddulo/candadoM1Servidor";
import { transformToMapaPESTEL, type RawDimension, type RawAdjustment } from "@/lib/centinela/pestel/transformToMapaPESTEL";
import { aplicarVinculoUnico, prepararVinculoUnico } from "@/lib/centinela/pestel/vinculoUnico";
import { MENSAJE_CONFLICTO_IMPORT, MENSAJE_MODDULO_CON_PENDIENTE } from "@/lib/moddulo/textosVinculo";
import { huellaComparable, huellaDeOrigen } from "@/lib/centinela/pestel/huellaOrigen";
import { notaDeAprobacion } from "@/lib/centinela/pestel/notaAprobacion";
import { ajustesDelMapaImportado, ajustesSinReflejarEnF2 } from "@/lib/centinela/pestel/ajustesSinReflejar";
import { decidirCandadoOrigen, leerVigenteParaGate, respuestaCandadoOrigen, type DecisionCandadoOrigen } from "@/lib/centinela/pestel/candadoOrigen";

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  let body: { projectId?: string; pestAnalysisId?: string; confirmReplace?: boolean; confirmar?: unknown; huella?: unknown; confirmarOrigen?: unknown; huellaOrigen?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const { projectId, pestAnalysisId, confirmReplace } = body;
  if (!projectId || !pestAnalysisId) {
    return NextResponse.json(
      { error: "projectId y pestAnalysisId son requeridos" },
      { status: 400 }
    );
  }

  // Verify Moddulo project ownership
  const project = await getProject(projectId, session.uid);
  if (!project) {
    return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  }

  // F2 closed = read-only: nothing is read or written.
  if (exploracionCerrada(project.phases?.exploracion)) return respuestaFaseCerrada();

  // Load PESTEL analysis
  const analysisSnap = await adminDb
    .collection("pestel_analyses")
    .doc(pestAnalysisId)
    .get();

  if (!analysisSnap.exists) {
    return NextResponse.json({ error: "Análisis PESTEL no encontrado" }, { status: 404 });
  }

  const analysis = analysisSnap.data()!;

  // Verify PESTEL analysis ownership via its parent project
  const pestelProjectSnap = await adminDb
    .collection("pestel_projects")
    .doc(analysis.projectId as string)
    .get();

  if (!pestelProjectSnap.exists || pestelProjectSnap.data()?.userId !== session.uid) {
    return NextResponse.json({ error: "Sin permisos para este análisis PESTEL" }, { status: 403 });
  }

  // T7 C2 — gate de origen (H-P1): CONFIRMA, no bloquea. Se evalúa con la misma función fuera de la transacción
  // (para que el 409 no cueste nada) y dentro (contra el estado releído). Orden de rechazos: fase cerrada →
  // candado H15 → gate de origen. Costo por llamada: 0 lecturas extra con un análisis vigente; con uno no vigente,
  // +1 consulta aquí y, dentro de la transacción, +1 lectura del análisis y +1 consulta.
  const vigenteFuera = await leerVigenteParaGate((q) => q.get(), adminDb, analysis, { tolerarFallo: true });
  const origenFuera = decidirCandadoOrigen({ ...analysis, id: pestAnalysisId }, vigenteFuera, { confirmarOrigen: body.confirmarOrigen, huellaOrigen: body.huellaOrigen });
  const conOrigen = async (r: NextResponse, og: DecisionCandadoOrigen | undefined, motivo?: string): Promise<NextResponse> => {
    if (!og && !motivo) return r;
    const cuerpo = (await r.json()) as Record<string, unknown>;
    return NextResponse.json(
      { ...cuerpo, ...(og && og.accion !== "continuar" ? { razonesOrigen: og.razones, huellaOrigen: og.huella } : {}), ...(motivo ? { motivo } : {}) },
      { status: r.status }
    );
  };

  // Guard: protect against overwriting mapaPESTEL from a genuinely different
  // source (express, or a different Centinela PESTEL project). Compares
  // pestProjectId — not pestAnalysisId — because Centinela can renew the
  // analysis (new pestAnalysisId) for the SAME linked project; that case must
  // re-sync, not be blocked as a conflict.
  //
  // confirmReplace lets an explicit user action (relink or "Analizar con
  // PESTEL" upgrade) bypass this — it's the same forceLink pattern used in
  // link-moddulo/route.ts for territory mismatches. Without it, a different
  // source always 409s: this guard exists specifically to stop SILENT
  // overwrites, not deliberate ones the user confirmed.
  const existingLinkedSource = project.phases?.exploracion?.linkedSource as LinkedSourceRef<MapaPESTEL> | undefined;
  const existingAnalysisId = existingLinkedSource?.sourceAnalysisId;
  const existingPestProjectId = existingLinkedSource?.sourceId;
  const existingMapa = existingLinkedSource?.payload;
  const incomingPestProjectId = analysis.projectId as string;

  // ONE confirmation (paso 4): a different source and the H15 lock are asked together. The 409 `conflict`
  // keeps its code and message but now carries the real `lineas` and the `huella` to confirm against; a
  // request with `confirmar` + `huella` is the explicit confirmation (it also satisfies `confirmReplace`).
  const confirmaConHuella = body.confirmar === true && typeof body.huella === "string";
  // T4: huella del CONTENIDO del análisis de origen tal como está ahora (se guarda al importar).
  // T7 C3: la importación NUEVA siempre es v2 (contenido + nota de aprobación); para COMPARAR una importación existente se
  // usa la regla de la versión en que se hizo (una v1 se compara sin la nota y nunca adquiere la nota por reimportar).
  const nota = notaDeAprobacion(analysis);
  const huellaActual = huellaDeOrigen(analysis.dimensions, analysis.adjustments, { nota });
  // El MISMO análisis ya importado pero con contenido distinto (p. ej. el analista lo ajustó en Centinela) NO es
  // idempotente: se re-sincroniza por el mismo camino y con el mismo candado H15 que cualquier reemplazo.
  let mismoAnalisisCambiado = false;
  if (existingMapa) {
    const sameLinkedProject = existingPestProjectId && existingPestProjectId === incomingPestProjectId;

    if (!sameLinkedProject) {
      if (!confirmReplace && !confirmaConHuella) {
        const d = decidirCandadoM1Servidor(project.phases?.exploracion, "vincular", { confirmar: false, huella: null, registraHistorial: true });
        return conOrigen(
          NextResponse.json(
            {
              error: "conflict",
              message: MENSAJE_CONFLICTO_IMPORT,
              lineas: d.accion === "continuar" ? [] : d.lineas,
              huella: d.accion === "continuar" ? null : d.huella,
            },
            { status: 409 }
          ),
          origenFuera
        );
      }
      // Usuario confirmó el reemplazo explícitamente — la confirmación con huella se valida abajo.
    } else if (existingAnalysisId === pestAnalysisId) {
      // Same analysis already imported. Con huella comparable (v igual) se compara el contenido; una importación
      // anterior a T4 (sin huella) solo se re-sincroniza si hay ajustes del analista que su mapa no trae (el mismo
      // criterio de la nota de T3 en Centinela). Si nada cambió: idempotente, como siempre.
      const guardada = existingLinkedSource?.huellaFuente;
      mismoAnalisisCambiado = huellaComparable(guardada)
        ? guardada.h !== huellaDeOrigen(analysis.dimensions, analysis.adjustments, { version: guardada.v, nota: guardada.v === 2 ? nota : null }).h
        : ajustesSinReflejarEnF2(analysis.adjustments, ajustesDelMapaImportado(existingMapa)).length > 0;
      if (!mismoAnalisisCambiado) {
        // `idempotente`: nada se escribió ni cambió; la pantalla no debe reiniciar su estado (T4).
        return NextResponse.json({ linkedSource: existingLinkedSource, idempotente: true }, { status: 200 });
      }
    }
    // Same linked PESTEL project (renewed analysis), o confirmReplace — fall through to re-sync/overwrite.
  }

  // Gate de origen, fuera de la transacción. Si el candado H15 también pide confirmación, gana (va primero) y su
  // 409 lleva además las razones de origen: UNA sola confirmación para las dos cosas.
  if (origenFuera.accion !== "continuar") {
    const h15Fuera = decidirCandadoM1Servidor(project.phases?.exploracion, "vincular", { confirmar: body.confirmar, huella: body.huella, registraHistorial: true });
    const motivo = mismoAnalisisCambiado ? "analisis_cambio" : undefined;
    if (h15Fuera.accion !== "continuar") return conOrigen(respuestaCandadoM1(h15Fuera), origenFuera, motivo);
    return conOrigen(respuestaCandadoOrigen(origenFuera), undefined, motivo);
  }

  const mapaPESTEL: MapaPESTEL = transformToMapaPESTEL(
    (analysis.dimensions ?? []) as RawDimension[],
    (analysis.adjustments ?? []) as RawAdjustment[]
  );

  const pestProjectId = analysis.projectId as string;
  const linkedSource: LinkedSourceRef<MapaPESTEL> = {
    kind: "T22",
    componente: "centinela",
    sourceId: pestProjectId,
    sourceAnalysisId: pestAnalysisId,
    payload: mapaPESTEL,
    huellaFuente: huellaActual,
    ...(nota ? { aprobacionOrigen: nota } : {}),
  };

  // Save to Moddulo project. The imported M1 is a NEW M1 in draft (m1Escritura.ts): the user reviews and
  // approves it, M2–M5 are generated from that approval. The motors draft and the motor approvals made
  // against the previous M1 are discarded (since 3b nothing regenerates them automatically, so keeping
  // the old draft only left motors that no longer belong to the M1 on screen). The finalized Reporte F2
  // (`dvs`) is not touched.
  // H15 lock (paso 4) INSIDE the transaction that writes, against the state read there: replacing an M1
  // that has an approval, edits or motors needs the confirmation tied to the fingerprint the user saw.
  const ref = adminDb.collection("moddulo_projects").doc(projectId);
  type Resultado =
    | "ok"
    | "no_encontrado"
    | "fase_cerrada"
    | "pestel_no_encontrado"
    | "pestel_ya_vinculado"
    | "moddulo_con_pendiente"
    | "analisis_no_encontrado"
    | { yaImportado: LinkedSourceRef<MapaPESTEL> }
    | { candado: Exclude<DecisionCandadoM1Servidor, { accion: "continuar" }>; origen?: Exclude<DecisionCandadoOrigen, { accion: "continuar" }> }
    | { origen: Exclude<DecisionCandadoOrigen, { accion: "continuar" }> };
  const analysisRef = adminDb.collection("pestel_analyses").doc(pestAnalysisId);
  const transaccion = async (tx: Transaction): Promise<Resultado> => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data()?.deletedAt) return "no_encontrado";
    const exp = snap.data()?.phases?.exploracion;
    if (exploracionCerrada(exp)) return "fase_cerrada";

    const linkedAhora = exp?.linkedSource as LinkedSourceRef<MapaPESTEL> | undefined;
    // C4c-0b: a double send. Both requests passed the check above; the second one finds here exactly what it was going
    // to write, so it writes nothing and registers no second version.
    if (linkedAhora && esMismaImportacion(linkedAhora, { sourceId: pestProjectId, sourceAnalysisId: pestAnalysisId, huellaFuente: huellaActual })) {
      return { yaImportado: linkedAhora };
    }

    // Unicidad del vínculo: el PESTEL es del usuario y no apunta a OTRO Moddulo; el PESTEL (T22) que este
    // Moddulo tenía antes se desliga si todavía lo reclamaba. Lecturas antes de escrituras.
    const pestelAnteriorId = linkedAhora?.kind === "T22" && linkedAhora.sourceId ? linkedAhora.sourceId : null;
    const plan = await prepararVinculoUnico(tx, adminDb, {
      uid: session.uid,
      pestelProjectId: pestProjectId,
      modduloProjectId: projectId,
      pestelAnteriorId,
    });
    if (!plan.ok) {
      return plan.codigo === "pestel_no_encontrado" ? "pestel_no_encontrado" : plan.codigo === "moddulo_con_pendiente" ? "moddulo_con_pendiente" : "pestel_ya_vinculado";
    }

    // Gate de origen: se relee el análisis (y, si no es vigente, el vigente) DENTRO de la transacción, antes de
    // cualquier escritura, y se evalúa con la misma función que fuera.
    const analisisTx = await tx.get(analysisRef);
    if (!analisisTx.exists) return "analisis_no_encontrado";
    const datosTx = analisisTx.data() as Record<string, unknown>;
    const vigenteTx = await leerVigenteParaGate((q) => tx.get(q), adminDb, datosTx, { tolerarFallo: false });
    const og = decidirCandadoOrigen({ ...datosTx, id: pestAnalysisId }, vigenteTx, { confirmarOrigen: body.confirmarOrigen, huellaOrigen: body.huellaOrigen });

    const d = decidirCandadoM1Servidor(exp, "vincular", { confirmar: body.confirmar, huella: body.huella, registraHistorial: true });
    if (d.accion !== "continuar") return { candado: d, ...(og.accion !== "continuar" ? { origen: og } : {}) };
    if (og.accion !== "continuar") return { origen: og };
    // History (C4c-0b). Its read goes before the first write. ONE instant for the document and the version.
    const instante = new Date();
    const versionado = aplicarVersion(tx, await prepararM1Nuevo(tx, {
      raiz: ref,
      datosRaiz: snap.data() as Record<string, unknown> | undefined,
      linkedSource,
      uid: session.uid,
      instante,
      motivo: motivoDeImportacion(linkedAhora, pestProjectId),
    }));
    tx.update(ref, {
      ...versionado.updatesRaiz,
      "phases.exploracion.linkedSource": linkedSource,
      "phases.exploracion.xpctoSnapshotAtGeneration": JSON.stringify(project.xpcto ?? {}),
      ...camposNuevoM1(FieldValue, instante),
      // Ya no hace falta el puntero de "deshacer desvinculación" — este
      // import (primero, re-sync, o restauración manual) ya es el vínculo vigente.
      "phases.exploracion.lastUnlinkedLinkedSource": FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    // El back-link del PESTEL en la MISMA transacción (antes no se escribía: tras «Vincular de nuevo» el
    // Moddulo apuntaba a un PESTEL que no lo reconocía).
    aplicarVinculoUnico(tx, adminDb, FieldValue, { pestelProjectId: pestProjectId, modduloProjectId: projectId }, plan);
    return "ok";
  };
  let resultado: Resultado;
  try {
    resultado = await adminDb.runTransaction(transaccion);
  } catch (err) {
    const respuesta = respuestaDeErrorHistorial(err, { projectId, fase: FASE_F2, ruta: "import-pestel" });
    if (respuesta) return respuesta;
    throw err;
  }
  if (resultado === "pestel_no_encontrado") {
    return NextResponse.json({ error: "Sin permisos para este análisis PESTEL" }, { status: 403 });
  }
  if (resultado === "moddulo_con_pendiente") {
    return NextResponse.json({ error: "moddulo_con_pendiente", message: MENSAJE_MODDULO_CON_PENDIENTE }, { status: 409 });
  }
  if (resultado === "pestel_ya_vinculado") {
    return NextResponse.json(
      { error: "pestel_already_linked", message: "Este proyecto PESTEL ya está vinculado a otro proyecto de Moddulo." },
      { status: 409 }
    );
  }
  if (resultado === "no_encontrado") return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  if (resultado === "fase_cerrada") return respuestaFaseCerrada();
  if (resultado === "analisis_no_encontrado") {
    return NextResponse.json({ error: "Análisis PESTEL no encontrado" }, { status: 404 });
  }
  if (typeof resultado === "object" && "yaImportado" in resultado) {
    return NextResponse.json({ linkedSource: resultado.yaImportado, idempotente: true }, { status: 200 });
  }
  if (typeof resultado === "object") {
    // Mismo análisis, contenido distinto: la pantalla lo dice con su propio texto («cambió», no «otro análisis»).
    const motivo = mismoAnalisisCambiado ? "analisis_cambio" : undefined;
    if ("candado" in resultado) return conOrigen(respuestaCandadoM1(resultado.candado), resultado.origen, motivo);
    return conOrigen(respuestaCandadoOrigen(resultado.origen), undefined, motivo);
  }

  return NextResponse.json({ linkedSource }, { status: 200 });
}
