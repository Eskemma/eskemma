// lib/moddulo/documentos/gestionDocumentos.ts
// 1a-2a — La capa de servidor que GESTIONA la lista de documentos de un proyecto: listar, usar/no usar, quitar, restaurar y poner como actual. SOLO SERVIDOR. Las rutas solo
// traducen {status, body}; todo lo externo (Firestore, reloj, registro) entra por `deps`, así que se prueba sin red.
//
// SOLO Firestore: ninguna operación lee archivos, lanza el lector de PDF, llama a un modelo ni toca Storage o el freno (una prueba estática lo vigila). Eliminar definitivamente es
// de 1a-2b y vive en `eliminarDocumento.ts` (aquí una acción desconocida es 400; esta capa solo reconoce las lápidas para negarse con 409 `se_esta_eliminando`).
//
// UNA transacción por operación: lee el documento destino, los del MISMO nombre-clave y el resumen; escribe los documentos que cambian y el resumen EN LA MISMA transacción.
// Firestore reintenta si algo de lo leído cambió, así que dos operaciones (o una y `registrar`) sobre el mismo nombre o el mismo resumen se serializan. Repetir una operación
// responde 200 con `ya: true` y no escribe. Un solo `vigente` por nombre: restaurar y poner como actual deciden mirando los documentos del nombre DENTRO de la transacción.
import type { Firestore } from "firebase-admin/firestore";
import { TOPES_PROYECTO } from "./constantes";
import { puedeGestionarDocumentos, puedeSubirDocumentos, puedeVerDocumentos, rolDeColaborador } from "./permisos";
import { RESUMEN_VACIO, type ResumenDocumentos } from "./resumen";
import { COLECCION_DOCUMENTOS, COLECCION_RESUMEN, DOC_RESUMEN, ESTADO_ELIMINANDO } from "./subidas";
import { ETIQUETAS_ESTADO, TEXTO_AVISO_NO_USAR, textoGestion } from "./textosGestion";
import { esCodigoAviso, textoAviso } from "./textos";
import type { EstadoDocumento } from "./versiones";

export type AccionGestion = "usar" | "quitar" | "restaurar" | "poner_vigente";
export const ACCIONES_GESTION: readonly AccionGestion[] = ["usar", "quitar", "restaurar", "poner_vigente"];
export const esDocIdValido = (x: unknown): x is string => typeof x === "string" && /^d_[0-9a-f]{24}$/.test(x);

/** Lo mínimo que esta capa lee de un documento guardado (la forma completa vive en `registrarDocumento.ts`). */
interface Doc {
  docId: string;
  nombre: string;
  nombreClave: string;
  version: number;
  estado: EstadoDocumento;
  paginas?: number;
  creadoEnMs: number;
  tieneTexto: boolean;
  usar?: boolean;
  /** Lo que la ingesta guardó de lo que NO se leyó (`codigo` y `cantidad`; el texto guardado NO se usa: se regenera desde la única fuente de textos). */
  avisos?: unknown;
  /** Solo en lápidas (1a-2b). */
  eliminandoEnMs?: number;
}

export interface DepsGestion {
  db: Firestore;
  /** Solo para pruebas: línea de registro (por omisión `console.info`). */
  registrar?: (linea: string) => void;
  /** Reloj (por omisión `Date.now`): solo la lista lo usa, para los segundos que lleva una eliminación en curso. */
  ahora?: () => number;
}
export interface Respuesta {
  status: number;
  body: Record<string, unknown>;
}

const NO_ENCONTRADO: Respuesta = { status: 404, body: { error: "Proyecto no encontrado" } };
const falla = (codigo: string, status: number): Respuesta => ({ status, body: { error: codigo, texto: textoGestion(codigo) } });
const claseDe = (e: unknown) => (e as { name?: string } | null)?.name ?? "desconocida";

async function leerProyecto(db: Firestore, proyectoId: string, uid: string) {
  const snap = await db.collection("moddulo_projects").doc(proyectoId).get();
  const proyecto = snap.exists ? (snap.data() as { deletedAt?: unknown; collaborators?: unknown }) : null;
  return proyecto && !proyecto.deletedAt ? rolDeColaborador(proyecto, uid) : undefined;
}

const ESTADOS_VISIBLES = new Set<string>(["vigente", "anterior", "quitado"]);
const fechaIso = (ms: number) => new Date(ms).toISOString();

// ───────────────────────────── listar ─────────────────────────────

interface VersionLista {
  docId: string;
  version: number;
  fecha: string;
  paginas?: number;
  estado: "anterior" | "quitado";
  estadoTexto: string;
}
interface FilaVigente {
  docId: string;
  /** C1: nombre-CLAVE (el que une las versiones de un documento: sin mayúsculas ni acentos, con extensión). Es solo una transformación del nombre que ya se muestra: ningún uid, proyecto ni hash. Estable aunque cambie la versión actual. */
  clave: string;
  nombre: string;
  version: number;
  fecha: string;
  paginas?: number;
  /** `listo` (se puede leer) o `solo_imagen` (escaneo guardado; todavía no se puede leer). */
  estado: "listo" | "solo_imagen";
  usar: boolean;
  /** Texto que ve la persona junto al documento: «No se usa» manda sobre el estado de lectura. */
  estadoTexto: string;
  /** 1a-2b/docs-1b-A (aditivo): lo que NO se leyó del documento, como `{ texto }` (nunca códigos ni contenido). Vacío si no hay avisos. */
  avisos: Array<{ texto: string }>;
  /** Las demás versiones del nombre (anteriores y quitadas), de la más nueva a la más vieja: así «restaurar» y «poner como actual» son alcanzables. */
  versiones: VersionLista[];
}
interface FilaQuitada {
  clave: string;
  nombre: string;
  /** Un nombre SIN versión vigente: sus versiones quitadas y anteriores, de la más nueva a la más vieja. */
  versiones: VersionLista[];
}

/** Avisos de lectura de un documento: solo códigos CONOCIDOS, con el texto de la única fuente (`textos.ts`); sin duplicados; nunca el texto guardado ni nada del documento. */
export function avisosParaLista(avisos: unknown): Array<{ texto: string }> {
  if (!Array.isArray(avisos)) return [];
  const vistos = new Set<string>();
  const salida: Array<{ texto: string }> = [];
  for (const a of avisos as Array<{ codigo?: unknown; cantidad?: unknown } | null>) {
    if (!a || !esCodigoAviso(a.codigo)) continue;
    const cantidad = typeof a.cantidad === "number" && Number.isFinite(a.cantidad) && a.cantidad >= 0 ? Math.floor(a.cantidad) : undefined;
    const texto = textoAviso(a.codigo, cantidad);
    if (vistos.has(texto)) continue;
    vistos.add(texto);
    salida.push({ texto });
  }
  return salida;
}

/**
 * AGRUPACIÓN (ajuste 1 de 1a-2a): por nombre-clave. Con una versión vigente el nombre sale en `documentos` (esa fila) y sus otras versiones cuelgan de ella en `versiones`.
 * Sin vigente (todas quitadas o anteriores) el nombre sale en `quitados` con TODAS sus versiones. Así ninguna versión queda invisible.
 */
export async function listarDocumentos(p: { proyectoId: string; uid: string }, d: DepsGestion): Promise<Respuesta> {
  const rol = await leerProyecto(d.db, p.proyectoId, p.uid);
  if (!puedeVerDocumentos(rol)) return NO_ENCONTRADO;
  const proyRef = d.db.collection("moddulo_projects").doc(p.proyectoId);
  const [resSnap, docsSnap] = await Promise.all([proyRef.collection(COLECCION_RESUMEN).doc(DOC_RESUMEN).get(), proyRef.collection(COLECCION_DOCUMENTOS).get()]);
  const resumen: ResumenDocumentos = resSnap.exists ? (resSnap.data() as ResumenDocumentos) : RESUMEN_VACIO;
  const todos = docsSnap.docs.map((s) => ({ ...(s.data() as Doc), docId: s.id }));
  const docs = todos.filter((x) => ESTADOS_VISIBLES.has(x.estado));
  // docs-1b-A (aditivos): qué puede hacer quien mira (el servidor decide; la pantalla solo oculta) y, solo para la persona dueña, las eliminaciones que están en marcha o quedaron a medias
  // (las lápidas YA vienen en esta misma consulta: ninguna lectura ni índice nuevo).
  const permisos = { subir: puedeSubirDocumentos(rol), gestionar: puedeGestionarDocumentos(rol), eliminar: rol === "owner" };
  const ahora = (d.ahora ?? (() => Date.now()))();
  const eliminacionesPendientes = permisos.eliminar ? pendientesDeEliminar(todos, ahora) : [];

  const porNombre = new Map<string, Doc[]>();
  for (const x of docs) porNombre.set(x.nombreClave, [...(porNombre.get(x.nombreClave) ?? []), x]);
  const version = (x: Doc): VersionLista => ({
    docId: x.docId,
    version: x.version,
    fecha: fechaIso(x.creadoEnMs),
    ...(x.paginas !== undefined ? { paginas: x.paginas } : {}),
    estado: x.estado === "quitado" ? "quitado" : "anterior",
    estadoTexto: x.estado === "quitado" ? ETIQUETAS_ESTADO.quitado : ETIQUETAS_ESTADO.anterior,
  });
  const documentos: FilaVigente[] = [];
  const quitados: FilaQuitada[] = [];
  for (const grupo of porNombre.values()) {
    const ordenado = [...grupo].sort((a, b) => b.version - a.version);
    const vigente = ordenado.find((x) => x.estado === "vigente");
    if (vigente) {
      const usar = vigente.usar !== false;
      const estado = vigente.tieneTexto ? "listo" : "solo_imagen";
      documentos.push({
        docId: vigente.docId,
        clave: vigente.nombreClave,
        nombre: vigente.nombre,
        version: vigente.version,
        fecha: fechaIso(vigente.creadoEnMs),
        ...(vigente.paginas !== undefined ? { paginas: vigente.paginas } : {}),
        estado,
        usar,
        estadoTexto: !usar ? ETIQUETAS_ESTADO.no_usar : ETIQUETAS_ESTADO[estado],
        avisos: avisosParaLista(vigente.avisos),
        versiones: ordenado.filter((x) => x !== vigente).map(version),
      });
    } else {
      quitados.push({ clave: ordenado[0].nombreClave, nombre: ordenado[0].nombre, versiones: ordenado.map(version) });
    }
  }
  documentos.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  quitados.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return {
    status: 200,
    body: {
      documentos,
      quitados,
      resumen: { visibles: resumen.visibles, total: resumen.total },
      topes: { visibles: TOPES_PROYECTO.visibles, total: TOPES_PROYECTO.total, versionesPorNombre: TOPES_PROYECTO.versionesPorNombre },
      aviso: TEXTO_AVISO_NO_USAR,
      permisos,
      eliminacionesPendientes,
    },
  };
}

/**
 * Una entrada por NOMBRE con lápidas: `clave` (el nombre-clave, C2: la pantalla bloquea y busca por ella), `docId` de una de ellas (basta para repetir «eliminar»; el servidor actúa sobre todas las versiones del nombre), el nombre para mostrar y los SEGUNDOS que lleva la más
 * antigua (una lápida reciente puede ser una eliminación EN MARCHA de otra pestaña o persona, no una caída). `segundos: null` = la lápida no trae fecha (dato incompleto): la pantalla la trata como vieja.
 */
export function pendientesDeEliminar(todos: ReadonlyArray<Doc>, ahoraMs: number): Array<{ docId: string; clave: string; nombre: string; segundos: number | null }> {
  const porNombre = new Map<string, Doc[]>();
  for (const x of todos) if ((x.estado as string) === ESTADO_ELIMINANDO) porNombre.set(x.nombreClave, [...(porNombre.get(x.nombreClave) ?? []), x]);
  const salida: Array<{ docId: string; clave: string; nombre: string; segundos: number | null }> = [];
  for (const [clave, grupo] of porNombre) {
    const ordenado = [...grupo].sort((a, b) => a.docId.localeCompare(b.docId));
    const fechas = grupo.map((x) => x.eliminandoEnMs).filter((m): m is number => typeof m === "number" && Number.isFinite(m));
    salida.push({ docId: ordenado[0].docId, clave, nombre: ordenado[0].nombre, segundos: fechas.length === grupo.length ? Math.max(0, Math.floor((ahoraMs - Math.min(...fechas)) / 1000)) : null });
  }
  return salida.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

// ───────────────────────────── operaciones ─────────────────────────────

export interface PeticionGestion {
  proyectoId: string;
  uid: string;
  docId: unknown;
  accion: unknown;
  usar?: unknown;
}

type Resultado = { cambio: boolean; codigo: string; doc: Doc; estado: EstadoDocumento } | Respuesta;
const esRespuesta = (r: Resultado): r is Respuesta => "status" in r;

export async function gestionarDocumento(p: PeticionGestion, d: DepsGestion): Promise<Respuesta> {
  const registrar = d.registrar ?? ((l: string) => console.info(l));
  const accion = p.accion;
  if (!esDocIdValido(p.docId) || typeof accion !== "string" || !(ACCIONES_GESTION as readonly string[]).includes(accion)) return falla("solicitud_invalida", 400);
  if (accion === "usar" && typeof p.usar !== "boolean") return falla("solicitud_invalida", 400);
  const rol = await leerProyecto(d.db, p.proyectoId, p.uid);
  if (!puedeGestionarDocumentos(rol)) return NO_ENCONTRADO;

  const docId = p.docId;
  const proyRef = d.db.collection("moddulo_projects").doc(p.proyectoId);
  const docs = proyRef.collection(COLECCION_DOCUMENTOS);
  const resumenRef = proyRef.collection(COLECCION_RESUMEN).doc(DOC_RESUMEN);
  const linea = (resultado: string) => registrar(`[documentos] gestion accion=${accion} resultado=${resultado}`);

  try {
    const r: Resultado = await d.db.runTransaction(async (tx): Promise<Resultado> => {
      const destinoSnap = await tx.get(docs.doc(docId));
      if (!destinoSnap.exists) return falla("documento_no_encontrado", 404);
      const destino = { ...(destinoSnap.data() as Doc), docId };
      // Una lápida (eliminación en curso, 1a-2b) no admite ninguna de estas operaciones; otro estado que esta capa no maneja se trata como inexistente.
      if ((destino.estado as string) === ESTADO_ELIMINANDO) return falla("se_esta_eliminando", 409);
      if (!ESTADOS_VISIBLES.has(destino.estado)) return falla("documento_no_encontrado", 404);
      const mismosSnap = await tx.get(docs.where("nombreClave", "==", destino.nombreClave) as never);
      const mismos = (mismosSnap as unknown as { docs: { id: string; data: () => unknown }[] }).docs
        .map((s) => ({ ...(s.data() as Doc), docId: s.id }))
        .filter((x) => ESTADOS_VISIBLES.has(x.estado));
      const resSnap = await tx.get(resumenRef);
      const resumen: ResumenDocumentos = resSnap.exists ? (resSnap.data() as ResumenDocumentos) : RESUMEN_VACIO;
      const otrosVigentes = mismos.filter((x) => x.estado === "vigente" && x.docId !== docId);
      const escribirResumen = (visibles: number) => tx.set(resumenRef, { visibles, total: resumen.total });

      if (accion === "usar") {
        if (destino.estado !== "vigente") return falla("solo_vigente", 409);
        const nuevo = p.usar as boolean;
        if ((destino.usar !== false) === nuevo) return { cambio: false, codigo: nuevo ? "usar_si" : "usar_no", doc: destino, estado: destino.estado };
        tx.update(docs.doc(docId), { usar: nuevo });
        return { cambio: true, codigo: nuevo ? "usar_si" : "usar_no", doc: { ...destino, usar: nuevo }, estado: destino.estado };
      }
      if (accion === "quitar") {
        if (destino.estado === "quitado") return { cambio: false, codigo: "ya_quitado", doc: destino, estado: "quitado" };
        tx.update(docs.doc(docId), { estado: "quitado" });
        if (destino.estado === "vigente") escribirResumen(resumen.visibles - 1);
        return { cambio: true, codigo: "quitado", doc: destino, estado: "quitado" };
      }
      if (accion === "restaurar") {
        if (destino.estado !== "quitado") return { cambio: false, codigo: "ya_en_lista", doc: destino, estado: destino.estado };
        if (otrosVigentes.length > 0) {
          // Ya hay una versión actual: la restaurada NO la pisa; vuelve como anterior (sin cambio de visibles).
          tx.update(docs.doc(docId), { estado: "anterior" });
          return { cambio: true, codigo: "restaurado_anterior", doc: destino, estado: "anterior" };
        }
        if (resumen.visibles >= TOPES_PROYECTO.visibles) return falla("lista_llena", 409);
        tx.update(docs.doc(docId), { estado: "vigente" });
        escribirResumen(resumen.visibles + 1);
        return { cambio: true, codigo: "restaurado_actual", doc: destino, estado: "vigente" };
      }
      // poner_vigente
      if (destino.estado === "vigente" && otrosVigentes.length === 0) return { cambio: false, codigo: "ya_actual", doc: destino, estado: "vigente" };
      const habiaVigente = destino.estado === "vigente" || otrosVigentes.length > 0;
      if (!habiaVigente && resumen.visibles >= TOPES_PROYECTO.visibles) return falla("lista_llena", 409);
      for (const x of otrosVigentes) tx.update(docs.doc(x.docId), { estado: "anterior" });
      if (destino.estado !== "vigente") tx.update(docs.doc(docId), { estado: "vigente" });
      // El resumen cuenta nombres con vigente: con vigente previa no cambia; sin ella suma uno. (Si había más de una, por datos dañados, se corrige a una.)
      const visibles = resumen.visibles + (habiaVigente ? 0 : 1) - Math.max(0, otrosVigentes.length - (destino.estado === "vigente" ? 0 : 1));
      if (visibles !== resumen.visibles) escribirResumen(visibles);
      return { cambio: true, codigo: "ahora_actual", doc: destino, estado: "vigente" };
    });
    if (esRespuesta(r)) {
      linea(r.status === 404 ? "documento_no_encontrado" : String(r.body.error));
      return r;
    }
    linea(r.cambio ? "ok" : "sin_cambios");
    return {
      status: 200,
      body: {
        ok: true,
        ...(r.cambio ? {} : { ya: true }),
        docId,
        estado: r.estado,
        usar: (accion === "usar" ? p.usar : r.doc.usar) !== false,
        texto: textoGestion(r.codigo),
      },
    };
  } catch (e) {
    // Solo la clase: nada de ids, nombres ni rutas. El resultado es AMBIGUO (el commit pudo aplicarse): el texto lo dice.
    registrar(`[documentos] gestion accion=${accion} resultado=error:${claseDe(e)}`);
    return falla("error_interno", 500);
  }
}
