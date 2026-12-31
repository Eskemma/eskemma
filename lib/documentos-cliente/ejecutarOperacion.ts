// lib/documentos-cliente/ejecutarOperacion.ts
// docs-1b-C1 — Ejecuta UNA operación sobre un documento (genérico: el adaptador, la recarga y los textos del servidor se INYECTAN; sin React ni Firebase). Orden: pedir al servidor con un tiempo máximo de espera
// (AbortController: aborta SOLO la espera del cliente, no cancela nada en el servidor; al vencer, la operación es AMBIGUA) → clasificar → recargar la lista (a lo más UNA vez por operación, nunca en bucle) →
// armar el texto con lo que el servidor confirmó o, si fue ambigua, SOLO con lo que la lista muestra («según la lista…»; nunca un negativo). C2 (diálogo de eliminar) hereda esto.
import { clasificarRespuesta, dondeVaElFoco, estadoDeDocId, nombreEnLista, TIEMPO_MAX_OPERACION_MS, totalCerca, type AdaptadorOperaciones, type Clasificada, type OrigenOperacion, type PeticionOperacion, type ResultadoOperacion, type RespuestaOperacion } from "./operaciones";
import { FRACCION_AVISO_TOTAL } from "./textos";
import { TEXTOS_OPERACIONES as T } from "./textosOperaciones";
import type { RespuestaLista } from "./tipos";

export interface ArgsOperacion {
  adaptador: AdaptadorOperaciones;
  /** Recarga la lista y devuelve lo que contestó el servidor (`null` si no se pudo cargar). */
  recargar: () => Promise<RespuestaLista | null>;
  /** Texto del servidor por código (p. ej. `lista_llena`), o `null`. */
  textoServidor: (codigo: string) => string | null;
  docId: string;
  clave: string;
  /** Nombre YA recortado para mostrar (`nombreParaMostrar`). */
  nombre: string;
  /** Número de la versión sobre la que se opera (solo «Poner como actual»: para decir «la versión 3 de…»). */
  version?: number;
  peticion: PeticionOperacion;
  origen: OrigenOperacion;
  /** Para decir «Revisando cómo quedó…» mientras se resuelve un caso ambiguo. */
  alRevisar?: (texto: string) => void;
  tiempoMaxMs?: number;
  /** Inyectables para probar el tiempo sin esperar. */
  programar?: (f: () => void, ms: number) => unknown;
  cancelar?: (h: unknown) => void;
  crearControlador?: () => AbortController;
}

function textoDeExito(a: ArgsOperacion, c: Extract<Clasificada, { t: "exito" }>, lista: RespuestaLista | null): string {
  const n = a.nombre;
  const { accion, usar } = a.peticion;
  if (accion === "usar") return c.ya ? (usar ? T.yaUsarSi(n) : T.yaUsarNo(n)) : usar ? T.usarSi(n) : T.usarNo(n);
  if (accion === "quitar") return c.ya ? T.yaQuitado(n) : T.quitado(n) + (lista && totalCerca(lista, FRACCION_AVISO_TOTAL) ? T.quitadoNoLibera : "");
  if (accion === "poner_vigente") return c.ya ? T.yaActual(n, a.version) : T.ahoraActual(n, a.version);
  // «eliminar»: sobre un documento de la lista dice «Eliminamos…»; sobre una eliminación a medias, «Terminamos…».
  if (accion === "eliminar") return a.origen === "pendiente" ? T.terminadoEliminar(n) : T.eliminado(n);
  if (c.ya) return T.yaEnLista(n);
  // Con el nombre del archivo (el texto del servidor no lo trae y queda solo como respaldo de un servidor más nuevo que cambie el código: aquí siempre manda el propio).
  return c.estado === "anterior" ? T.restauradoAnterior(n) : T.restaurado(n);
}

/** Lo que la lista permite decir cuando no se sabe si el servidor escribió: positivo si el estado pedido aparece; si no, «sigue igual…» (nunca «no se aplicó»). */
function resolverAmbiguo(a: ArgsOperacion, lista: RespuestaLista | null): { positivo: boolean; texto: string } {
  const n = a.nombre;
  if (!lista) return { positivo: false, texto: T.noPudimosConfirmar };
  const { accion, usar } = a.peticion;
  if (accion === "eliminar") {
    const donde = nombreEnLista(lista, a.clave);
    if (donde === "ausente") return { positivo: true, texto: T.segunListaEliminado(n) };
    if (donde === "a_medias") return { positivo: true, texto: T.segunListaAMedias(n) };
    return { positivo: false, texto: T.segunListaIgual(n) };
  }
  const e = estadoDeDocId(lista, a.docId);
  if (!e) return { positivo: false, texto: T.segunListaNoAparece(n) };
  if (accion === "usar") {
    if (e.estado === "vigente" && e.usar === usar) return { positivo: true, texto: usar ? T.segunListaUsarSi(n) : T.segunListaUsarNo(n) };
  } else if (accion === "quitar") {
    if (e.estado === "quitado") return { positivo: true, texto: T.segunListaQuitado(n) };
  } else if (accion === "poner_vigente") {
    if (e.estado === "vigente") return { positivo: true, texto: T.segunListaPonerActual(n, a.version) };
  } else if (e.estado !== "quitado") return { positivo: true, texto: T.segunListaRestaurado(n) };
  return { positivo: false, texto: T.segunListaIgual(n) };
}

export async function ejecutarOperacion(a: ArgsOperacion): Promise<ResultadoOperacion> {
  const programar = a.programar ?? ((f, ms) => setTimeout(f, ms));
  const cancelar = a.cancelar ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const control = (a.crearControlador ?? (() => new AbortController()))();
  const reloj = programar(() => control.abort(), a.tiempoMaxMs ?? TIEMPO_MAX_OPERACION_MS);
  let respuesta: RespuestaOperacion | null = null;
  try {
    respuesta = await a.adaptador.operar(a.docId, a.peticion, control.signal);
  } catch {
    respuesta = null; // red caída, tiempo vencido o error inesperado: no se sabe si el servidor escribió.
  } finally {
    cancelar(reloj);
  }
  const c: Clasificada = respuesta ? clasificarRespuesta(respuesta) : { t: "ambiguo" };
  const deshacerDe = { docId: a.docId, clave: a.clave, nombre: a.nombre };

  if (c.t === "exito") {
    const lista = await a.recargar();
    return {
      nivel: "ok",
      texto: textoDeExito(a, c, lista),
      deshacer: a.peticion.accion === "quitar" && !c.ya ? deshacerDe : null,
      foco: dondeVaElFoco({ accion: a.peticion.accion, exito: true, origen: a.origen, clave: a.clave }),
    };
  }
  if (c.t === "fallo") {
    if (c.recargar) await a.recargar();
    // «Eliminar» y el documento ya no existe: la persona quería que no estuviera y no está (no es un fallo). Se dice sin afirmar quién lo hizo.
    if (a.peticion.accion === "eliminar" && c.codigo === "documento_no_encontrado") return { nivel: "ok", texto: T.yaNoEsta(a.nombre), deshacer: null, foco: dondeVaElFoco({ accion: "eliminar", exito: true, origen: a.origen, clave: a.clave }) };
    const base = c.codigo === "sesion" ? T.sesion : c.codigo === "permiso" ? T.sinPermiso : c.codigo === "acceso" ? T.sinAcceso : (a.textoServidor(c.codigo) ?? T.noPudimosConfirmar);
    return { nivel: "error", texto: c.codigo === "documento_no_encontrado" ? base + T.listaActualizada : base, deshacer: null, foco: dondeVaElFoco({ accion: a.peticion.accion, exito: false, origen: a.origen, clave: a.clave }) };
  }
  a.alRevisar?.(T.revisando(a.nombre));
  const r = resolverAmbiguo(a, await a.recargar());
  return {
    nivel: r.positivo ? "ok" : "error",
    texto: r.texto,
    deshacer: r.positivo && a.peticion.accion === "quitar" ? deshacerDe : null,
    foco: dondeVaElFoco({ accion: a.peticion.accion, exito: r.positivo, origen: a.origen, clave: a.clave }),
  };
}
