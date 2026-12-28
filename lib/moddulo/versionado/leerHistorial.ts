// lib/moddulo/versionado/leerHistorial.ts
// SOLO SERVIDOR. C4a-1 — LECTOR del historial unificado de UNA fase de un proyecto Moddulo. Solo lectura: no escribe
// NADA (ni `lastAccessedAt`: lee el documento del proyecto en crudo, sin pasar por `getProject`, H-V23) y no llama a
// ningún modelo.
//
// Lecturas (contadas por los contadores del mock en las pruebas):
//   1. el documento del proyecto (acceso, rol, puntero de la fase, colaboradores, vivo para la deriva);
//   2. el manifiesto de la revisión vigente (solo si hay puntero);
//   3. UNA página de eventos: `where(fase ==).orderBy(revisionN desc).startAfter(cursor).limit(K)` → índice compuesto
//      `eventos (fase ASC, revisionN DESC)` (H-V45). Costo fijo: 2 + K lecturas por página, sin importar cuántas
//      acciones tenga la fase.
//   4. (solo F3 con `conDeriva`) la colección `f3Resultados`: N lecturas.
//
// CONSISTENCIA — límite declarado: el proyecto, el manifiesto y los eventos se leen en lecturas SEPARADAS (no hay
// transacción de lectura). Las revisiones y los eventos son INMUTABLES (nunca se actualizan ni se podan); solo el
// documento del proyecto cambia. Por eso el manifiesto de la revisión `puntero.n` leída es siempre consistente con ese
// puntero; lo único que puede ocurrir entre lecturas es que aparezca un evento NUEVO (revisionN > puntero.n): se
// muestra como fila `posteriorALaLectura`, nunca como vigente, y no rompe el orden (se omite de la comprobación de
// continuidad). Un cambio entre las lecturas nunca produce una vigente equivocada.

import type { Firestore } from "firebase-admin/firestore";
import { idRevision, idVersion } from "@/lib/versionado/registrar";
import {
  analizarContinuidad,
  clasificarEvento,
  recuperabilidadDeEvento,
  revisionDeEvento,
  versionesExistentes,
  vigenteDeManifiesto,
  type ArtefactoDeFila,
  type ArtefactoVigente,
  type CodigoAviso,
  type FaseConHistorial,
  type FilaHistorial,
  type RespuestaHistorial,
} from "@/lib/versionado/lectura";
import { enAIso } from "./artefactosF2";
import { detectarDeriva } from "./derivaVivo";
import { puedeVerDetalleHistorial, puedeVerPanelHistorial, puedeVolverAVersion } from "./visibilidadHistorial";
import { sanearNombreVisible } from "@/lib/usuario/nombreVisible";
import { TEXTO_AVISO, detalleEnTexto, etiquetaArtefacto, textoQuien, textoQuienSoy, tituloAccion } from "./textosHistorial";
import { leerRechazosOrigenF2 } from "./origenVersionesF2";
import { decidirPreviaF2, detalleF2, quienF2, tituloF2, versionDeFilaF2 } from "./textosHistorialF2";
import type { CollaboratorRole } from "@/types/moddulo.types";

type Doc = Record<string, unknown>;

/** El índice compuesto de `eventos` aún no existe o se está construyendo (código gRPC 9 / FAILED_PRECONDITION). */
export class IndiceNoListoError extends Error {
  constructor() {
    super("El índice de eventos (fase, revisionN) no está listo.");
    this.name = "IndiceNoListoError";
  }
}

/** El puntero y el manifiesto no coinciden (o el puntero es inválido): se dice, nunca se muestra «sin historial». */
export class HistorialIlegibleError extends Error {
  constructor(detalle: string) {
    super(`Historial ilegible: ${detalle}`);
    this.name = "HistorialIlegibleError";
  }
}

export type ResultadoLectura =
  | { tipo: "no_encontrado" }
  | { tipo: "sin_permiso" }
  | { tipo: "ok"; respuesta: RespuestaHistorial };

export interface OpcionesLectura {
  proyectoId: string;
  uid: string;
  fase: FaseConHistorial;
  limite: number;
  /** `revisionN` de la última fila ya vista: devuelve las revisiones MENORES. */
  cursor?: number;
  /** F3: leer los resultados vivos para comprobar la deriva (cuesta N lecturas). F1 y F2 la comprueban siempre (gratis). */
  conDeriva?: boolean;
  /** h-v120: nombre de usuario de QUIEN MIRA (de su sesión; se vuelve a sanear aquí). Solo se usa en las filas cuyo autor es quien mira; nunca se registra. */
  nombreQuienMira?: string;
}

function esErrorDeIndice(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  if (!e) return false;
  if (e.code === 9) return true;
  return typeof e.message === "string" && /FAILED_PRECONDITION|requires an index/i.test(e.message);
}

function punteroValido(p: unknown): number | null {
  if (p === undefined || p === null) return null;
  const n = (p as { n?: unknown }).n;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1) {
    throw new HistorialIlegibleError("el puntero de revisión de la fase no es válido.");
  }
  return n;
}

export async function leerHistorialFase(db: Firestore, o: OpcionesLectura): Promise<ResultadoLectura> {
  const { proyectoId, uid, fase, limite, cursor } = o;
  const refProyecto = db.collection("moddulo_projects").doc(proyectoId);

  // 1) Proyecto, EN CRUDO (sin `getProject`: no escribe `lastAccessedAt`). Mismo criterio de acceso que
  //    `getProjectParaPrellenado`: colaborador y sin `deletedAt`; el mismo resultado para inexistente, papelera y ajeno.
  const snap = await refProyecto.get();
  if (!snap.exists) return { tipo: "no_encontrado" };
  const proyecto = snap.data() as Doc;
  if (proyecto.deletedAt) return { tipo: "no_encontrado" };
  const colaboradores = (Array.isArray(proyecto.collaborators) ? proyecto.collaborators : []) as Array<{
    uid?: unknown; role?: unknown; displayName?: unknown;
  }>;
  const yo = colaboradores.find((c) => c.uid === uid);
  if (!yo) return { tipo: "no_encontrado" };
  const rol = yo.role as CollaboratorRole;
  if (!puedeVerPanelHistorial(rol)) return { tipo: "sin_permiso" };
  const verDetalle = puedeVerDetalleHistorial(rol);
  const nombreQuienMira = sanearNombreVisible(o.nombreQuienMira);

  const phases = proyecto.phases as Doc | undefined;
  const punteroN = punteroValido((phases?.[fase] as Doc | undefined)?.revision);

  // 2) Manifiesto de la revisión vigente.
  type Manifiesto = { n?: unknown; fase?: unknown; artefactos?: Record<string, { versionId: string; n: number; tupla?: string; vivo?: string; retenidas: { id: string; n: number; aprobada: boolean; protegida: boolean }[] }> };
  let manifiesto: Manifiesto | undefined;
  if (punteroN !== null) {
    const m = await refProyecto.collection("revisiones").doc(idRevision(fase, punteroN)).get();
    if (!m.exists) throw new HistorialIlegibleError(`el puntero apunta a la revisión ${punteroN}, que no existe.`);
    manifiesto = m.data() as Manifiesto;
    if (manifiesto?.n !== punteroN || manifiesto?.fase !== fase) {
      throw new HistorialIlegibleError(`el manifiesto de la fase no coincide con el puntero (n=${punteroN}).`);
    }
  }
  const existentes = versionesExistentes(manifiesto);
  // 2c-2a: del documento ya leído (0 lecturas extra).
  const linkedSourceActual = (phases?.exploracion as Doc | undefined)?.linkedSource as Doc | undefined;
  const vinculoPestel = linkedSourceActual?.kind === "T22";

  // 3) Una página de eventos (índice compuesto fase ASC + revisionN DESC; el cursor es revisionN).
  let consulta = refProyecto.collection("eventos").where("fase", "==", fase).orderBy("revisionN", "desc");
  if (cursor !== undefined) consulta = consulta.startAfter(cursor);
  let docs: { id: string; data: () => unknown }[];
  const omitirConsultaVacia = punteroN === null && cursor !== undefined; // sin puntero no hay páginas siguientes
  try {
    docs = omitirConsultaVacia ? [] : (await consulta.limit(limite).get()).docs;
  } catch (err) {
    if (esErrorDeIndice(err)) throw new IndiceNoListoError();
    throw err;
  }

  // 4) Filas.
  const filas: FilaHistorial[] = [];
  const validas: number[] = [];
  let invalidos = 0;
  let hayPosterior = false;
  // H-V55: un evento sin artefactos o sin `versionId` es un registro INCOMPLETO, no retención; solo una versión citada
  // que ya no está entre las existentes cuenta como retención parcial.
  let eventosSinVersiones = 0;
  let hayRetencion = false;
  for (const d of docs) {
    const data = (d.data() ?? {}) as Doc;
    const n = revisionDeEvento({ id: d.id, data }, fase);
    if (n === null) {
      invalidos++;
      continue;
    }
    const posterior = punteroN !== null && n > punteroN;
    if (posterior) hayPosterior = true;
    else validas.push(n);

    const nombres = (Array.isArray(data.artefactos) ? data.artefactos : []).filter((x): x is string => typeof x === "string");
    const versionIds = (data.versionIds ?? {}) as Record<string, unknown>;
    const idsDelEvento = nombres.map((nom) => (typeof versionIds[nom] === "string" ? (versionIds[nom] as string) : null));
    if (!posterior) {
      const c = clasificarEvento(idsDelEvento, existentes);
      if (c.incompleto) eventosSinVersiones++;
      if (c.retencionParcial) hayRetencion = true;
    }
    const artefactos: ArtefactoDeFila[] = nombres.map((nom, i) => {
      const id = idsDelEvento[i];
      return {
        nombre: nom,
        etiqueta: etiquetaArtefacto(nom),
        versionId: id,
        vigente: id !== null && vigenteDeManifiesto(manifiesto, nom) === id,
        recuperable: recuperabilidadDeEvento([id], existentes),
      };
    });
    const por = typeof data.por === "string" && data.por.length > 0 ? data.por : null;
    // 2c-1: la Fase 2 tiene textos propios; F1 y F3 usan los de siempre.
    const esF2 = fase === "exploracion";
    const nombreColaborador = colaboradores.find((x) => x.uid === por)?.displayName;
    // h-v120: la fila de quien mira lleva SU nombre de usuario (de su sesión), en las tres fases; el de otra persona no cambia.
    const quien =
      por !== null && por === uid
        ? textoQuienSoy(nombreQuienMira)
        : esF2
          ? quienF2({ por, nombreColaborador, verDetalle })
          : textoQuien({ por, nombreColaborador, verDetalle });

    const motivo = typeof data.motivo === "string" && data.motivo.length > 0 ? data.motivo : null;
    const derivaAntes = Array.isArray(data.artefactosConDeriva) && data.artefactosConDeriva.length > 0;
    // Sin puntero o en una fila posterior a la lectura no hay manifiesto que diga qué se conserva: no se afirma nada.
    const previa = esF2 && punteroN !== null && !posterior
      ? decidirPreviaF2({
          versionFila: versionDeFilaF2({ artefactos }), derivaAntes, motivo, vinculoPestel,
          previaId: idVersion("f2M1", 1), existentes,
        })
      : null;

    // 2c-2b: del evento ya leído. Solo un entero >= 1; las restauraciones anteriores no lo traen.
    const volvio = esF2 && motivo === "restauracion" ? (data.detalle as Doc | undefined)?.volvioAVersion : undefined;

    filas.push({
      ...(previa ? { previa } : {}),
      ...(typeof volvio === "number" && Number.isInteger(volvio) && volvio >= 1 ? { volvioAVersion: volvio } : {}),
      revisionN: n,
      eventoId: d.id,
      en: enAIso(data.en),
      quien,
      tipo: typeof data.tipo === "string" ? data.tipo : "desconocido",
      titulo: esF2 ? tituloF2({ tipo: data.tipo, motivo: data.motivo }) : tituloAccion({ tipo: data.tipo, motivo: data.motivo, artefactos: nombres }),
      detalleTexto: !verDetalle ? null : esF2 ? detalleF2(data.detalle, nombres) : detalleEnTexto(data.detalle),
      motivo,
      artefactos,
      esVigente: punteroN !== null && n === punteroN,
      derivaAntes,
      posteriorALaLectura: posterior,
      recuperable: recuperabilidadDeEvento(idsDelEvento, existentes),
    });
  }

  // H-V121 (0b-4b): en la Fase 2 y solo si la persona puede volver, se comprueba el ORIGEN de las versiones que mostrarían el
  // botón (una `getAll` con máscara de campos, sin el mapa; hasta una lectura por versión de la página). Ante la duda no se
  // marca nada: el servidor decide al pulsar.
  if (fase === "exploracion" && puedeVolverAVersion(rol)) {
    const candidatas: string[] = [];
    for (const f of filas) {
      if (f.posteriorALaLectura) continue;
      if (f.motivo !== "desvinculacion" && f.motivo !== "vinculo_sin_analisis") {
        for (const a of f.artefactos) {
          if (a.nombre === "f2M1" && !a.vigente && a.recuperable === "completo" && a.versionId) candidatas.push(a.versionId);
        }
      }
      if (f.previa?.estado === "disponible") candidatas.push(f.previa.versionId);
    }
    if (candidatas.length > 0) {
      const rechazos = await leerRechazosOrigenF2(
        db,
        (id) => refProyecto.collection("versiones").doc(id),
        candidatas,
        linkedSourceActual as never,
      );
      for (const f of filas) {
        for (const a of f.artefactos) {
          const r = a.versionId ? rechazos.get(a.versionId) : undefined;
          if (a.nombre === "f2M1" && !a.vigente && r) a.origenRechazo = r;
        }
        if (f.previa?.estado === "disponible") {
          const r = rechazos.get(f.previa.versionId);
          if (r) f.previa = { ...f.previa, origenRechazo: r };
        }
      }
    }
  }

  // 5) Continuidad: contador del puntero vs eventos obtenidos.
  const techo = cursor !== undefined ? cursor - 1 : punteroN ?? 0;
  const cont = analizarContinuidad(validas, { techo, pedidos: docs.length, limite });

  // 6) Artefactos vigentes y deriva (F1/F2 siempre —gratis—; F3 solo con `conDeriva`).
  let vigente: RespuestaHistorial["vigente"] = null;
  if (punteroN !== null && manifiesto) {
    let resultadosF3: Map<string, Doc> | null = null;
    const hayF3 = Object.keys(manifiesto.artefactos ?? {}).some((k) => k.startsWith("f3Resultado:") || k.startsWith("f3Asignacion:"));
    if (fase === "investigacion" && o.conDeriva === true && hayF3) {
      const res = await refProyecto.collection("f3Resultados").get();
      resultadosF3 = new Map(res.docs.map((x) => [x.id, (x.data() ?? {}) as Doc]));
    }
    const artefactos: ArtefactoVigente[] = Object.entries(manifiesto.artefactos ?? {})
      .map(([nombre, e]) => ({
        nombre,
        etiqueta: etiquetaArtefacto(nombre),
        versionVigenteId: e.versionId,
        n: e.n,
        derivaDetectada: detectarDeriva(nombre, e, { phases, resultadosF3 }),
      }))
      .sort((a, b) => (a.nombre < b.nombre ? -1 : 1));
    vigente = { revisionN: punteroN, artefactos };
  }

  // 7) Avisos (nunca «sin historial» ni omisión silenciosa).
  const codigos: CodigoAviso[] = [];
  if (punteroN === null && docs.length > 0) codigos.push("historial_sin_puntero");
  if (cont.faltantesTotal > 0 || invalidos > 0 || eventosSinVersiones > 0) codigos.push("eventos_incompletos");
  if (hayRetencion) codigos.push("retencion_parcial");
  if (hayPosterior) codigos.push("cambio_durante_lectura");

  return {
    tipo: "ok",
    respuesta: {
      fase,
      puedeVolver: puedeVolverAVersion(rol),
      ...(fase === "exploracion" ? { vinculoPestel } : {}),
      totalCambios: punteroN ?? 0,
      vigente,
      filas,
      siguienteCursor: cont.siguienteCursor,
      avisos: codigos.map((c) => ({ codigo: c, texto: TEXTO_AVISO[c] })),
      faltantes: cont.faltantes,
      faltantesTotal: cont.faltantesTotal,
    },
  };
}
