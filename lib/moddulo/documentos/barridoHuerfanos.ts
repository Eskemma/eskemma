// lib/moddulo/documentos/barridoHuerfanos.ts
// docs-1a-1b — Barrido OPORTUNISTA de objetos huérfanos (sin cron; lo dispara `registrar` con `after()`). SOLO SERVIDOR. Cierra H-V163.
//  A) objetos en `documentos/subidas/` SIN registro de subida y de más de 1 h (alguien subió y nunca llamó a `registrar`);
//  A2) lápidas de una eliminación a medias (1a-2b) de más de 1 h: se terminan;
//  B) carpetas `documentos/{docId}/` SIN documento en Firestore, de más de 1 h (un `registrar` que cayó entre escribir archivos y la transacción 2).
// AJUSTE B: nunca toca una carpeta `{docId}/` REFERENCIADA por una subida activa (pendiente/registrando vigente) y vuelve a comprobar Firestore JUSTO antes de
// borrar. Acotado: el TOPE cuenta solo lo BORRADO (lo que se revisa y se deja no gasta tope) y el tiempo (~2 s) acota todo; NUNCA lanza y solo registra la CLASE del error
// (nunca rutas, nombres ni ids). Lecturas de Firestore: UNA lista de ids de `documentos` (máx. 120) y, solo por carpeta CANDIDATA (vieja y sin documento), dos comprobaciones.
// LÍMITE: cada listado es UNA página de `BARRIDO_LISTADO_MAX` objetos; si vuelve lleno se declara (`listadoCortado`) y lo que quede se barre en una pasada posterior.
import type { Firestore } from "firebase-admin/firestore";
import type { AlmacenDocumentos } from "./almacen";
import { BARRIDO_LISTADO_MAX, BARRIDO_MAX_ELEMENTOS, BARRIDO_PRESUPUESTO_MS, HUERFANO_ANTIGUEDAD_MS } from "./constantes";
import { terminarEliminacion } from "./eliminarDocumento";
import { COLECCION_DOCUMENTOS, COLECCION_SUBIDAS, ESTADO_ELIMINANDO, esSubidaIdValido, subidaVigente, type SubidaPendiente } from "./subidas";

export interface DepsHuerfanos {
  db: Firestore;
  almacen: AlmacenDocumentos;
  proyectoId: string;
  /** Uids de los que pudieron subir (colaboradores y dueño). */
  uids: string[];
  dueno: string;
  ahora?: () => number;
  maxElementos?: number;
  presupuestoMs?: number;
  registrar?: (linea: string) => void;
}
export interface ResultadoHuerfanos {
  borrados: number;
  omitidos: number;
  errores: number;
  /** Algún listado volvió lleno: pudo haber objetos más allá de la página (se barrerán en otra pasada). */
  listadoCortado: boolean;
}
const DOC_ID = /^d_[0-9a-f]{24}$/;

export async function barrerHuerfanos(d: DepsHuerfanos): Promise<ResultadoHuerfanos> {
  const ahora = d.ahora ?? (() => Date.now());
  const registrar = d.registrar ?? ((l: string) => console.warn(l));
  const r: ResultadoHuerfanos = { borrados: 0, omitidos: 0, errores: 0, listadoCortado: false };
  const inicio = ahora();
  const presupuesto = d.presupuestoMs ?? BARRIDO_PRESUPUESTO_MS;
  const tope = d.maxElementos ?? BARRIDO_MAX_ELEMENTOS;
  // El tope cuenta solo lo BORRADO: revisar y dejar carpetas legítimas no gasta tope (el tiempo acota todo).
  const sinPresupuesto = () => ahora() - inicio > presupuesto || r.borrados >= tope;
  const proy = d.db.collection("moddulo_projects").doc(d.proyectoId);
  const falla = (e: unknown) => {
    r.errores++;
    registrar(`[documentos] barrido huerfanos error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
  };
  const vieja = (creadoMs: number) => ahora() - creadoMs > HUERFANO_ANTIGUEDAD_MS;
  const docExiste = async (docId: string) => (await proy.collection(COLECCION_DOCUMENTOS).doc(docId).get()).exists;
  // ¿alguna subida ACTIVA referencia esta carpeta? (pendiente/registrando y vigente)
  const referenciada = async (docId: string) => {
    const q = await proy.collection(COLECCION_SUBIDAS).where("docId", "==", docId).get();
    return q.docs.some((s) => {
      const x = s.data() as SubidaPendiente;
      return (x.estado === "pendiente" || x.estado === "registrando") && subidaVigente(x, ahora());
    });
  };

  // A) objetos provisionales sin registro.
  for (const uid of [...new Set(d.uids)]) {
    try {
      const objs = await d.almacen.listar(`moddulo/${uid}/${d.proyectoId}/documentos/subidas/`, BARRIDO_LISTADO_MAX);
      if (objs.length >= BARRIDO_LISTADO_MAX) r.listadoCortado = true;
      for (const o of objs) {
        if (sinPresupuesto()) return r;
        const id = o.ruta.split("/").pop() ?? "";
        if (!esSubidaIdValido(id) || !vieja(o.creadoMs)) {
          r.omitidos++;
          continue;
        }
        // Se comprueba el registro JUSTO antes de borrar.
        if ((await proy.collection(COLECCION_SUBIDAS).doc(id).get()).exists) {
          r.omitidos++;
          continue;
        }
        await d.almacen.borrar(o.ruta);
        r.borrados++;
      }
    } catch (e) {
      falla(e);
    }
  }

  // A2) LÁPIDAS viejas (1a-2b): una eliminación que quedó a medias hace más de 1 h se termina aquí. Consulta de UN solo campo (`estado`); la antigüedad se filtra en memoria (sin índice
  //     compuesto). Cuenta contra el mismo tope de elementos. Una lápida más joven no se toca (puede haber una eliminación en curso).
  try {
    if (!sinPresupuesto()) {
      const q = await proy.collection(COLECCION_DOCUMENTOS).where("estado", "==", ESTADO_ELIMINANDO).get();
      const viejas = q.docs.filter((s) => vieja((s.data() as { eliminandoEnMs?: number }).eliminandoEnMs ?? 0)).map((s) => s.id).slice(0, Math.max(0, tope - r.borrados));
      const jovenes = q.docs.length - viejas.length;
      if (viejas.length > 0) {
        await terminarEliminacion({ db: d.db, almacen: d.almacen, proyectoId: d.proyectoId, dueno: d.dueno, docIds: viejas });
        r.borrados += viejas.length;
      }
      r.omitidos += jovenes;
    }
  } catch (e) {
    falla(e);
  }

  // B) carpetas `{docId}/` sin documento. (La carpeta de un documento con LÁPIDA nunca se borra aquí: la lápida es un documento y aparece en `listDocuments`.)
  try {
    const objs = await d.almacen.listar(`moddulo/${d.dueno}/${d.proyectoId}/documentos/`, BARRIDO_LISTADO_MAX);
    if (objs.length >= BARRIDO_LISTADO_MAX) r.listadoCortado = true;
    const carpetas = new Map<string, Array<{ ruta: string; creadoMs: number }>>();
    for (const o of objs) {
      const id = o.ruta.split("/")[4] ?? "";
      if (!DOC_ID.test(id)) continue; // `subidas/` y cualquier cosa ajena
      carpetas.set(id, [...(carpetas.get(id) ?? []), o]);
    }
    // Candidatas: VIEJAS (todas sus piezas, sin lectura alguna). Solo si hay, UNA lectura con los ids de documentos existentes (máx. 120).
    const candidatas = [...carpetas].filter(([, archivos]) => vieja(Math.max(...archivos.map((a) => a.creadoMs))));
    if (candidatas.length > 0) {
      const existentes = new Set((await proy.collection(COLECCION_DOCUMENTOS).listDocuments()).map((x) => x.id));
      for (const [docId, archivos] of candidatas) {
        if (sinPresupuesto()) return r;
        if (existentes.has(docId)) {
          r.omitidos++;
          continue;
        }
        // Comprobación JUSTO antes de borrar: el documento (pudo crearse tras la lista) y las subidas activas que lo referencian.
        if ((await docExiste(docId)) || (await referenciada(docId))) {
          r.omitidos++;
          continue;
        }
        for (const a of archivos) await d.almacen.borrar(a.ruta);
        r.borrados++;
      }
    }
  } catch (e) {
    falla(e);
  }
  return r;
}
