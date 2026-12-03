// app/api/moddulo/f2/m1/volver/route.ts
// POST { projectId, versionId, confirmarReemplazo?, huella?, recuperarMotores?, copiaId? }
// C4c-1 — «Volver a una versión anterior» del ANÁLISIS de la Fase 2 (artefacto `f2M1` del historial unificado). SOLO
// servidor (la pantalla es C4c-2). Se restauran `kind`, la identidad del vínculo, el mapa y `m1.ediciones`; el M1 queda SIN
// aprobar (se quitan aprobación, reapertura y `generacion`; esta solo se repone con la casilla de copia) y NUNCA se toca
// `dvs` ni `m1.finalizacion`. La ruta NO lee `pestel_projects` ni `pestel_analyses` (la matriz de origen compara solo el
// `linkedSource` vigente con el `origen` de la versión) y NO llama a ningún modelo.
//
// Orden de decisiones (404/400/403 ANTES de cualquier 409; lo demás releído DENTRO de la transacción):
//   401 → 400 parametro_invalido → 404 Proyecto no encontrado → 403 sin_permiso (analyst/client)
//   → [transacción] 404 proyecto/Versión → 409 version_no_restaurable → 409 fase_cerrada → 409 bloqueos de origen
//   (origen_distinto | sin_origen | pestel_vs_express | sin_vinculo | express_vs_pestel) → 409 sin_cambios
//   → 409 copia_no_disponible (casilla sin candidata) → 409 reemplazo_requiere_confirmacion | reemplazo_huella_vencida → escribe.
// Escritura en UNA transacción: UN `tx.update` con claves con puntos + versiones (f2M1, y f2Motores con la copia del borrador
// que se reemplaza) + revisión + evento + puntero. Un fallo del historial aborta TODO (`historial_no_confirmado`).
//
// Casilla «Recuperar también los motores»: la copia candidata es la `f2Motores` MÁS RECIENTE con `m1Huella ===
// huellaMapaPESTEL(V.mapa)`. Se busca consultando solo `artefacto == "f2Motores"` (≤ 20 por la retención) y se filtra en
// memoria: no se depende de un índice sobre `contenido.m1Huella`. La huella de la pregunta incluye `copiaId`.
// La fecha NO se formatea aquí: el servidor devuelve ISO y el cliente la formatea (misma regla que F3).

import { type NextRequest, NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { aplicarVersion, idRevision, prepararVersion } from "@/lib/versionado/registrar";
import { huellaContenido } from "@/lib/versionado/huella";
import { analizarM1 } from "@/lib/moddulo/m1Servidor";
import { exploracionCerrada, respuestaFaseCerrada } from "@/lib/moddulo/faseCerrada";
import { respuestaCandado } from "@/lib/moddulo/respuestaCandado";
import {
  AMBITO_F2, FASE_F2, NOMBRE_F2_M1, NOMBRE_F2_MOTORES, PUNTERO_F2, copiaMotoresRestaurable, estadoF2M1, estadoF2Motores, vivoF2M1,
  type ExploracionCruda,
} from "@/lib/moddulo/versionado/artefactosF2";
import { respuestaDeErrorHistorial } from "@/lib/moddulo/versionado/respuestaHistorial";
import { armarCambioRestauracion, huellaRestauracion, leerVersionObjetivo, versionIdValido } from "@/lib/moddulo/versionado/restaurar";
import { decidirConfirmacionVolver } from "@/lib/moddulo/versionado/restaurarF3";
import {
  MOTIVO_RESTAURACION_F2, camposDeVolver, contenidoRestaurable, decidirOrigenF2, detalleDeVolverF2, elegirCopiaCandidata,
  esSinCambiosF2, exploracionDespuesDeVolver, extrasHuellaVolverF2, fechaDeLaCopia, lineasDeVolverF2, type CodigoOrigenF2,
  type CopiaCandidata,
} from "@/lib/moddulo/versionado/restaurarF2";
import { versionDeIdF2 } from "@/lib/moddulo/versionado/textosVolverF2";
import { puedeVolverAVersion } from "@/lib/moddulo/versionado/visibilidadHistorial";

type Doc = Record<string, unknown>;

type Resultado =
  | { tipo: "proyecto_no_encontrado" }
  | { tipo: "version_no_encontrada" }
  | { tipo: "version_no_restaurable" }
  | { tipo: "fase_cerrada" }
  | { tipo: "origen"; codigo: CodigoOrigenF2 }
  | { tipo: "sin_cambios" }
  | { tipo: "copia_no_disponible" }
  | {
      tipo: "pregunta";
      accion: "requiere_confirmacion" | "huella_vencida";
      huella: string;
      lineas: string[];
      copia: { versionId: string; en: string | null } | null;
    }
  | { tipo: "ok"; versionNueva: number | null; motoresRecuperados: boolean; copiaGuardada: boolean; paraFecha: string | null };


export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: Doc;
  try {
    body = (await request.json()) as Doc;
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const { projectId, versionId } = body;
  // ids que llegan del cliente y se usan con el Admin SDK: texto no vacío, sin «/».
  if (!versionIdValido(projectId) || !versionIdValido(versionId)) {
    return NextResponse.json({ error: "parametro_invalido" }, { status: 400 });
  }
  if (body.copiaId !== undefined && body.copiaId !== null && !versionIdValido(body.copiaId)) {
    return NextResponse.json({ error: "parametro_invalido" }, { status: 400 });
  }
  const recuperarMotores = body.recuperarMotores === true;
  const copiaIdRecibido = typeof body.copiaId === "string" ? body.copiaId : null;

  // Acceso (inexistente, papelera o no colaborador → el mismo 404) y rol (owner y co-consultant).
  const project = await getProject(projectId, session.uid);
  if (!project) return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  const rol = project.collaborators?.find((c) => c.uid === session.uid)?.role;
  if (!rol || !puedeVolverAVersion(rol)) return NextResponse.json({ error: "sin_permiso" }, { status: 403 });

  const proyectoRef = adminDb.collection("moddulo_projects").doc(projectId);

  let resultado: Resultado;
  try {
    resultado = await adminDb.runTransaction(async (tx): Promise<Resultado> => {
      // ---- LECTURAS (todas antes de la primera escritura; el callback puede reintentarse) ----
      const proyectoSnap = await tx.get(proyectoRef);
      if (!proyectoSnap.exists || proyectoSnap.data()?.deletedAt) return { tipo: "proyecto_no_encontrado" };
      const datos = proyectoSnap.data() as Doc;
      const exp = (((datos.phases as Doc | undefined)?.exploracion ?? {}) as ExploracionCruda & Doc);
      const puntero = (exp as Doc).revision as { n?: unknown } | undefined;

      let entrada: { versionId?: string; vivo?: string } | undefined;
      if (typeof puntero?.n === "number") {
        const m = await tx.get(proyectoRef.collection("revisiones").doc(idRevision(FASE_F2, puntero.n)));
        entrada = (m.data() as { artefactos?: Record<string, { versionId?: string; vivo?: string }> } | undefined)?.artefactos?.[NOMBRE_F2_M1];
      }
      const objetivo = await leerVersionObjetivo(tx, proyectoRef, NOMBRE_F2_M1, versionId);
      if (!objetivo.ok) return { tipo: objetivo.codigo === "version_no_restaurable" ? "version_no_restaurable" : "version_no_encontrada" };
      const v = contenidoRestaurable(objetivo.contenido);
      if (!v) return { tipo: "version_no_restaurable" };

      // Copias de los motores: consulta por artefacto (sin índice sobre contenido) y elección en memoria.
      const copiasSnap = await tx.get(proyectoRef.collection("versiones").where("artefacto", "==", NOMBRE_F2_MOTORES));
      const candidata: CopiaCandidata | null = elegirCopiaCandidata(
        copiasSnap.docs.map((d) => ({ id: d.id, data: d.data() as Doc })),
        v.mapa
      );

      const vigenteId = typeof entrada?.versionId === "string" ? entrada.versionId : null;
      const analisis = analizarM1(exp as never);
      const hayBorrador = !!exp.draftDVS;
      const copiaActual = hayBorrador ? estadoF2Motores(exp) : null;

      // ---- DECISIONES (puras) ----
      if (exploracionCerrada(exp as Doc)) return { tipo: "fase_cerrada" };
      const origen = decidirOrigenF2(v, exp.linkedSource);
      if (origen) return { tipo: "origen", codigo: origen };

      const deriva = typeof entrada?.vivo === "string" ? huellaContenido(vivoF2M1(exp)) !== entrada.vivo : null;
      const hayAprobacion = !!analisis.m1?.aprobacion;
      if (esSinCambiosF2({
        objetivo: versionId, vigente: vigenteId, deriva, hayAprobacion, hayBorrador,
        motoresAprobados: analisis.impacto.motoresAprobados, recuperarMotores,
      })) return { tipo: "sin_cambios" };

      // Casilla marcada sin candidata: si la persona NO vio ninguna copia → copia_no_disponible; si vio una (copiaId) y ya no
      // existe (podada), la huella ya no coincide → reemplazo_huella_vencida, nunca se restaura otra.
      if (recuperarMotores && !candidata && copiaIdRecibido === null) return { tipo: "copia_no_disponible" };

      const huellaActual = huellaRestauracion({
        puntero,
        objetivo: versionId,
        vigente: vigenteId,
        extras: extrasHuellaVolverF2({
          huellaPayload: analisis.huellaPayload,
          hayAprobacion,
          borrador: exp.draftDVS,
          motoresAprobados: analisis.impacto.motoresAprobados,
          hayDvs: !!exp.dvs,
          kindActual: typeof exp.linkedSource?.kind === "string" ? exp.linkedSource.kind : null,
          sourceIdActual: typeof exp.linkedSource?.sourceId === "string" ? exp.linkedSource.sourceId : null,
          ediciones: analisis.m1?.ediciones,
          copiaId: candidata?.versionId ?? null,
        }),
      });
      let decision = decidirConfirmacionVolver({ confirmar: body.confirmarReemplazo, huellaRecibida: body.huella, huellaActual });
      // La casilla vale SOLO para la copia que la persona vio: otra candidata (podada, más nueva) → huella vencida.
      if (decision === "continuar" && recuperarMotores && copiaIdRecibido !== candidata?.versionId) decision = "huella_vencida";
      if (decision !== "continuar") {
        const ediciones = (analisis.m1?.ediciones ?? {}) as Doc;
        return {
          tipo: "pregunta",
          accion: decision,
          huella: huellaActual,
          lineas: lineasDeVolverF2({
            estabaAprobado: hayAprobacion,
            edicionesCambian: huellaContenido(ediciones) !== huellaContenido(v.ediciones) && Object.keys(ediciones).length > 0,
            hayBorrador,
            motoresAprobadosSinBorrador: hayBorrador ? [] : analisis.impacto.motoresAprobados,
            hayDvs: !!exp.dvs,
          }),
          copia: candidata ? { versionId: candidata.versionId, en: candidata.en } : null,
        };
      }

      // ---- ESCRITURA (una sola transacción) ----
      const instante = new Date(); // UN instante por operación
      const ahora = Timestamp.fromDate(instante);
      const elegida = recuperarMotores ? candidata : null;
      const recuperacion = { versionN: versionDeIdF2(versionId) };
      const expDespues = exploracionDespuesDeVolver(exp, v, projectId, ahora, elegida?.contenido ?? null, recuperacion);
      const copiaGuardada = copiaActual ? copiaMotoresRestaurable(copiaActual) : false;
      // La versión vigente de f2M1 se lee SOLO al confirmar y SOLO para la fecha del éxito (hay borrador que se copia y hay
      // versión vigente): la pregunta no paga esa lectura. Sigue siendo ANTES de la primera escritura.
      let vigenteDoc: Doc | null = null;
      if (copiaGuardada && vigenteId) {
        const vs = await tx.get(proyectoRef.collection("versiones").doc(vigenteId));
        vigenteDoc = vs.exists ? (vs.data() as Doc) : null;
      }
      const plan = await prepararVersion(tx, {
        raiz: proyectoRef,
        datosRaiz: datos,
        punteroCampo: PUNTERO_F2,
        ambito: AMBITO_F2,
        fase: FASE_F2,
        tipoCambio: "restauracion",
        motivo: MOTIVO_RESTAURACION_F2,
        por: session.uid,
        fuente: "usuario",
        detalle: detalleDeVolverF2({
          teniaAprobacion: hayAprobacion,
          borradorDescartado: hayBorrador,
          motoresAprobadosDescartados: analisis.impacto.motoresAprobados,
          ...(copiaActual ? { copiaMotores: copiaGuardada } : {}),
          motoresRecuperados: !!elegida,
          reporteF2Conservado: !!exp.dvs,
          // 2c-2b: el número de la versión ELEGIDA (del `versionId` pedido; el dedupe del registrador no lo afecta).
          volvioAVersion: versionDeIdF2(versionId),
        }),
        artefactos: [
          armarCambioRestauracion({
            artefacto: NOMBRE_F2_M1,
            contenido: estadoF2M1(expDespues).contenido,
            vivo: vivoF2M1(expDespues),
            estadoPrevio: estadoF2M1(exp),
            vivoPrevio: vivoF2M1(exp),
            aprobacion: { en: instante.toISOString() },
            por: session.uid,
          }),
          // La copia del borrador que se REEMPLAZA (leído de la transacción): sin `vivo` ni `estadoPrevio`.
          ...(copiaActual ? [{ artefacto: NOMBRE_F2_MOTORES, ...copiaActual }] : []),
        ],
      });
      const versionado = aplicarVersion(tx, plan);
      tx.update(proyectoRef, {
        ...camposDeVolver(v, projectId, { borrar: FieldValue.delete(), ahora }, elegida?.contenido ?? null, recuperacion),
        updatedAt: FieldValue.serverTimestamp(),
        ...versionado.updatesRaiz,
      });
      const idNuevo = versionado.versionIds[NOMBRE_F2_M1];
      const n = typeof idNuevo === "string" ? Number(idNuevo.split("__").pop()) : NaN;
      return {
        tipo: "ok",
        versionNueva: Number.isFinite(n) ? n : null,
        motoresRecuperados: !!elegida,
        copiaGuardada,
        paraFecha: copiaGuardada ? fechaDeLaCopia(vigenteDoc, typeof exp.m1?.generacion?.huella === "string" ? exp.m1.generacion.huella : null) : null,
      };
    });
  } catch (err) {
    const respuesta = respuestaDeErrorHistorial(err, { projectId, fase: FASE_F2, ruta: "m1/volver" });
    if (respuesta) return respuesta;
    // El commit pudo haberse aplicado o no: no se afirma que no se hizo.
    console.error("[f2/m1/volver] no se pudo confirmar la escritura:", { projectId, clase: (err as Error)?.name });
    return NextResponse.json(
      { error: "reemplazo_escritura_incierta", mensaje: "No se pudo confirmar que se haya vuelto a la versión anterior. Abre el historial para verificar el estado." },
      { status: 500 }
    );
  }

  switch (resultado.tipo) {
    case "proyecto_no_encontrado":
      return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
    case "version_no_encontrada":
      return NextResponse.json({ error: "Versión no encontrada" }, { status: 404 });
    case "version_no_restaurable":
      return NextResponse.json({ error: "version_no_restaurable" }, { status: 409 });
    case "fase_cerrada":
      return respuestaFaseCerrada();
    case "origen":
      return NextResponse.json({ error: resultado.codigo }, { status: 409 });
    case "sin_cambios":
      return NextResponse.json({ error: "sin_cambios" }, { status: 409 });
    case "copia_no_disponible":
      return NextResponse.json({ error: "copia_no_disponible" }, { status: 409 });
    case "pregunta":
      return respuestaCandado(
        resultado.accion,
        { motivoBloqueo: null, hayImpactoF3: false, huella: resultado.huella },
        { lineas: resultado.lineas, extra: { copiaMotores: resultado.copia } }
      );
    case "ok":
      return NextResponse.json({
        ok: true,
        versionNueva: { n: resultado.versionNueva },
        motoresRecuperados: resultado.motoresRecuperados,
        copiaMotores: resultado.copiaGuardada ? { paraFecha: resultado.paraFecha } : null,
      });
  }
}
