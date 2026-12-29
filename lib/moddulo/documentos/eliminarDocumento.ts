// lib/moddulo/documentos/eliminarDocumento.ts
// 1a-2b — ELIMINAR DEFINITIVAMENTE un documento del proyecto (con todas las versiones de su nombre). SOLO SERVIDOR. Firestore y el almacén entran por `deps`; las rutas solo traducen {status, body}.
//
// Ninguna parte de esto lee archivos, lanza el lector de PDF, llama a un modelo ni toca el freno: lo único que hace con Storage es BORRAR (`almacen.borrar`).
// Orden (reintento seguro: nunca un documento visible sin archivos ni archivos sin documento; la lápida ES el documento):
//   A) transacción: todos los documentos del nombre pasan a «eliminando» (lápida), el resumen baja y se escribe la constancia;
//   B) Storage: se borran `original` y `texto.txt` de cada versión (idempotente);
//   C) transacción: se borran las lápidas y los registros de subida CONSUMIDOS con ese docId.
// Si algo falla a la mitad queda la lápida (invisible en la lista y fuera de `documentosUsables`); repetir «eliminar» sobre el mismo nombre la encuentra, salta A y completa B y C (200).
// El barrido que corre tras `registrar` usa `terminarEliminacion` para acabar las lápidas de más de 1 h.
import type { Firestore } from "firebase-admin/firestore";
import type { AlmacenDocumentos } from "./almacen";
import { duenoDeProyecto, rolDeColaborador } from "./permisos";
import { RESUMEN_VACIO, type ResumenDocumentos } from "./resumen";
import { COLECCION_DOCUMENTOS, COLECCION_ELIMINADOS, COLECCION_RESUMEN, COLECCION_SUBIDAS, DOC_RESUMEN, ESTADO_ELIMINANDO, rutaDefinitiva } from "./subidas";
import { textoGestion } from "./textosGestion";
import { esDocIdValido } from "./gestionDocumentos";

export interface DepsEliminar {
  db: Firestore;
  almacen: AlmacenDocumentos;
  ahora?: () => number;
  /** Solo para pruebas: línea de registro (por omisión `console.info`). */
  registrar?: (linea: string) => void;
}
export interface RespuestaEliminar {
  status: number;
  body: Record<string, unknown>;
}

const NO_ENCONTRADO: RespuestaEliminar = { status: 404, body: { error: "Proyecto no encontrado" } };
const falla = (codigo: string, status: number): RespuestaEliminar => ({ status, body: { error: codigo, texto: textoGestion(codigo) } });
const claseDe = (e: unknown) => (e as { name?: string } | null)?.name ?? "desconocida";
const VIVOS = new Set<string>(["vigente", "anterior", "quitado"]);

interface DocEliminable {
  docId: string;
  nombre: string;
  nombreClave: string;
  version: number;
  estado: string;
}

/**
 * Pasos B y C sobre una lista de docIds que YA son lápidas: borra sus archivos y luego, en una transacción, las lápidas y las subidas consumidas con ese docId (consulta de
 * UN solo campo). Solo toca lo que sigue siendo lápida (o ya no existe): un documento que dejó de ser lápida no se borra. Lanza si algo falla (la lápida queda para reintentar).
 */
export async function terminarEliminacion(p: { db: Firestore; almacen: AlmacenDocumentos; proyectoId: string; dueno: string; docIds: string[] }): Promise<void> {
  const ids = [...new Set(p.docIds)];
  for (const id of ids) {
    await p.almacen.borrar(rutaDefinitiva(p.dueno, p.proyectoId, id, "original"));
    await p.almacen.borrar(rutaDefinitiva(p.dueno, p.proyectoId, id, "texto.txt"));
  }
  const proyRef = p.db.collection("moddulo_projects").doc(p.proyectoId);
  const docs = proyRef.collection(COLECCION_DOCUMENTOS);
  const subidas = proyRef.collection(COLECCION_SUBIDAS);
  await p.db.runTransaction(async (tx) => {
    // Todas las lecturas primero.
    const snaps = await Promise.all(ids.map((id) => tx.get(docs.doc(id))));
    const consultas = await Promise.all(ids.map((id) => tx.get(subidas.where("docId", "==", id) as never)));
    ids.forEach((id, i) => {
      const s = snaps[i];
      if (s.exists && (s.data() as { estado?: string }).estado !== ESTADO_ELIMINANDO) return; // ya no es lápida: no se toca ni él ni sus subidas
      if (s.exists) tx.delete(docs.doc(id));
      for (const sub of (consultas[i] as unknown as { docs: { id: string; data: () => unknown }[] }).docs) {
        if ((sub.data() as { estado?: string }).estado === "consumida") tx.delete(subidas.doc(sub.id));
      }
    });
  });
}

export async function eliminarDocumento(p: { proyectoId: string; uid: string; docId: unknown; confirmar: unknown }, d: DepsEliminar): Promise<RespuestaEliminar> {
  const registrar = d.registrar ?? ((l: string) => console.info(l));
  const ahora = d.ahora ?? (() => Date.now());
  const linea = (resultado: string) => registrar(`[documentos] eliminar resultado=${resultado}`);
  if (!esDocIdValido(p.docId)) return falla("solicitud_invalida", 400);

  // Rol: solo la persona dueña. El co-consultor sabe que existe el proyecto y recibe 403 con texto; analista, cliente y ajeno reciben el MISMO 404 que un proyecto inexistente.
  const proyRef = d.db.collection("moddulo_projects").doc(p.proyectoId);
  const proySnap = await proyRef.get();
  const proyecto = proySnap.exists ? (proySnap.data() as { deletedAt?: unknown; collaborators?: unknown; userId?: unknown }) : null;
  const rol = proyecto && !proyecto.deletedAt ? rolDeColaborador(proyecto, p.uid) : undefined;
  if (rol === "co-consultant") return falla("solo_duenio", 403);
  if (rol !== "owner") return NO_ENCONTRADO;
  const dueno = duenoDeProyecto(proyecto);
  if (!dueno) return falla("error_interno", 500);
  if (p.confirmar !== true) return falla("falta_confirmar", 400);

  const docId = p.docId;
  const docs = proyRef.collection(COLECCION_DOCUMENTOS);
  const resumenRef = proyRef.collection(COLECCION_RESUMEN).doc(DOC_RESUMEN);
  const constancias = proyRef.collection(COLECCION_ELIMINADOS);

  // A) lápida + resumen + constancia, en UNA transacción.
  let pendientes: string[];
  let hizoLapida: boolean;
  try {
    const a = await d.db.runTransaction(async (tx) => {
      const destinoSnap = await tx.get(docs.doc(docId));
      if (!destinoSnap.exists) return null;
      const destino = destinoSnap.data() as DocEliminable;
      const mismosSnap = await tx.get(docs.where("nombreClave", "==", destino.nombreClave) as never);
      const todos = (mismosSnap as unknown as { docs: { id: string; data: () => unknown }[] }).docs.map((s) => ({ ...(s.data() as DocEliminable), docId: s.id }));
      const resSnap = await tx.get(resumenRef);
      const resumen: ResumenDocumentos = resSnap.exists ? (resSnap.data() as ResumenDocumentos) : RESUMEN_VACIO;
      const vivos = todos.filter((x) => VIVOS.has(x.estado));
      const lapidas = todos.filter((x) => x.estado === ESTADO_ELIMINANDO);
      if (vivos.length === 0 && lapidas.length === 0) return null;
      if (vivos.length > 0) {
        const vigentes = vivos.filter((x) => x.estado === "vigente").length;
        const fecha = ahora();
        for (const x of vivos) {
          tx.update(docs.doc(x.docId), { estado: ESTADO_ELIMINANDO, eliminandoEnMs: fecha });
          tx.set(constancias.doc(x.docId), { docId: x.docId, nombre: x.nombre, version: x.version, eliminadoEnMs: fecha });
        }
        tx.set(resumenRef, { visibles: Math.max(0, resumen.visibles - vigentes), total: Math.max(0, resumen.total - vivos.length) });
      }
      return { ids: [...vivos, ...lapidas].map((x) => x.docId), hizoLapida: vivos.length > 0 };
    });
    if (!a) {
      linea("documento_no_encontrado");
      return falla("documento_no_encontrado", 404);
    }
    pendientes = a.ids;
    hizoLapida = a.hizoLapida;
  } catch (e) {
    // El commit de A pudo aplicarse: el resultado es AMBIGUO y el texto lo dice. Repetir es seguro (si hay lápida, se completa).
    linea(`error:${claseDe(e)}`);
    return falla("error_interno", 500);
  }

  // B y C: archivos y limpieza final. Un fallo deja la lápida (invisible) y pide repetir.
  try {
    await terminarEliminacion({ db: d.db, almacen: d.almacen, proyectoId: p.proyectoId, dueno, docIds: pendientes });
  } catch (e) {
    linea(`error:${claseDe(e)}`);
    return falla("eliminacion_incompleta", 500);
  }
  linea(hizoLapida ? "ok" : "terminado");
  return { status: 200, body: { ok: true, versiones: pendientes.length, texto: textoGestion(hizoLapida ? "eliminado" : "eliminado_terminado") } };
}
