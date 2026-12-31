// lib/documentos-cliente/operaciones.ts
// docs-1b-C1 — Base GENÉRICA de las operaciones sobre un documento de la lista (sin React, Firebase ni Moddulo): bloqueo por nombre (síncrono), reductor del estado de las operaciones, clasificación de lo que contesta el
// servidor, búsqueda del estado de una versión en la lista (para el caso ambiguo) y a dónde va el foco. Puro: se prueba sin DOM (H-V58). C2 reutiliza todo esto para «Poner como actual» y «Eliminar».
import type { RespuestaLista } from "./tipos";

/** Las operaciones sobre un documento. C2 agrega «poner_vigente» y «eliminar» (esta última siempre sobre TODAS las versiones del nombre; solo la persona dueña). */
export type AccionDocumento = "usar" | "quitar" | "restaurar" | "poner_vigente" | "eliminar";
export interface PeticionOperacion {
  accion: AccionDocumento;
  /** Solo para «usar»: el valor que se pide. */
  usar?: boolean;
}
export interface RespuestaOperacion {
  status: number;
  cuerpo: unknown;
}
export interface AdaptadorOperaciones {
  /** `senal` se aborta si la espera del cliente vence: aborta SOLO la espera, el servidor puede seguir guardando. */
  operar(docId: string, peticion: PeticionOperacion, senal: AbortSignal): Promise<RespuestaOperacion>;
}

/** Desde dónde se pidió (decide el foco). */
export type OrigenOperacion = "fila" | "version" | "quitados" | "aviso" | "pendiente";
export type DestinoFoco = { tipo: "mismo_boton" } | { tipo: "deshacer" } | { tipo: "nombre"; clave: string } | { tipo: "encabezado" };

/** Tiempo máximo que el cliente espera la respuesta de UNA operación. El servidor corta a los 20 s (`maxDuration`), así que casi siempre llega antes su respuesta o su corte; esto protege de una red colgada. */
export const TIEMPO_MAX_OPERACION_MS = 30_000;

// ───────────────────────────── bloqueo por nombre (SÍNCRONO) ─────────────────────────────

/**
 * Bloqueo por nombre que se enciende EN EL MISMO CLIC (antes de cualquier `await` o actualización de estado de React): un doble clic muy rápido no puede mandar dos peticiones. `tomar` devuelve `true` solo si el nombre
 * estaba libre y lo toma; `soltar` lo libera. Es una segunda capa: el estado de React solo pinta (`aria-disabled`), esto decide.
 */
export function crearBloqueo() {
  const tomados = new Set<string>();
  return {
    tomar(clave: string): boolean {
      if (tomados.has(clave)) return false;
      tomados.add(clave);
      return true;
    },
    soltar(clave: string): void {
      tomados.delete(clave);
    },
    tiene: (clave: string): boolean => tomados.has(clave),
  };
}

// ───────────────────────────── estado de las operaciones ─────────────────────────────

export interface Deshacer {
  docId: string;
  clave: string;
  nombre: string;
}
export interface AvisoOperacion {
  texto: string;
  deshacer: Deshacer | null;
}
export interface ResultadoOperacion {
  /** `ok`: va a la región de estado; `error`: va dentro de la fila afectada. */
  nivel: "ok" | "error";
  texto: string;
  deshacer: Deshacer | null;
  foco: DestinoFoco;
}
/** El diálogo «Eliminar definitivamente» abierto: lo que se va a eliminar (el nombre completo, con todas sus versiones) y el error de la última vez (el error de una acción con diálogo va DENTRO del diálogo, que no se cierra). */
export interface PedidoEliminar {
  docId: string;
  clave: string;
  /** Nombre YA recortado para mostrar. */
  nombre: string;
  /** Cuántas versiones tiene el nombre (la actual, las anteriores y las quitadas). */
  versiones: number;
  error: string | null;
}
export interface EstadoOperaciones {
  /** Operaciones en curso, por nombre-clave. */
  enCurso: Record<string, { accion: AccionDocumento; docId: string }>;
  /** La ÚNICA región viva: el último resultado (y su «Deshacer»). */
  aviso: AvisoOperacion | null;
  /** Errores por fila. */
  errores: Record<string, string>;
  /** Diálogo de «Eliminar definitivamente» abierto (o `null`). */
  confirmando: PedidoEliminar | null;
  /** Cada cambio de foco lleva un número para que el mismo destino dos veces seguidas vuelva a enfocar. */
  foco: { destino: DestinoFoco; n: number } | null;
}
export const ESTADO_OPERACIONES_INICIAL: EstadoOperaciones = { enCurso: {}, aviso: null, errores: {}, confirmando: null, foco: null };

/** Hay una operación en marcha (cuenta para el diálogo de salida: salir no la cancela, pero la persona no vería el resultado). */
export const hayOperacionesEnCurso = (s: EstadoOperaciones): boolean => Object.keys(s.enCurso).length > 0;

export type EventoOperaciones =
  | { t: "iniciar"; clave: string; docId: string; accion: AccionDocumento }
  | { t: "revisando"; texto: string }
  | { t: "terminar"; clave: string; resultado: ResultadoOperacion }
  | { t: "cerrar_aviso" }
  | { t: "limpiar_error"; clave: string }
  | { t: "pedir_eliminar"; docId: string; clave: string; nombre: string; versiones: number }
  | { t: "cancelar_eliminar" };

export function reducirOperaciones(s: EstadoOperaciones, e: EventoOperaciones): EstadoOperaciones {
  switch (e.t) {
    case "iniciar": {
      // Un nombre ya en curso NO se pisa (segunda capa del bloqueo).
      if (s.enCurso[e.clave]) return s;
      const { [e.clave]: _viejo, ...errores } = s.errores;
      void _viejo;
      const confirmando = s.confirmando && s.confirmando.clave === e.clave ? { ...s.confirmando, error: null } : s.confirmando;
      return { ...s, enCurso: { ...s.enCurso, [e.clave]: { accion: e.accion, docId: e.docId } }, errores, confirmando, aviso: null };
    }
    case "revisando":
      return { ...s, aviso: { texto: e.texto, deshacer: null } };
    case "terminar": {
      const { [e.clave]: _hecho, ...enCurso } = s.enCurso;
      void _hecho;
      const r = e.resultado;
      // Con el diálogo de eliminar abierto para ESTE nombre: un éxito lo cierra; un error se queda DENTRO del diálogo (no en la fila, que puede haber desaparecido).
      const enDialogo = s.confirmando !== null && s.confirmando.clave === e.clave && s.enCurso[e.clave]?.accion === "eliminar";
      return {
        enCurso,
        aviso: r.nivel === "ok" ? { texto: r.texto, deshacer: r.deshacer } : null,
        errores: r.nivel === "error" && !enDialogo ? { ...s.errores, [e.clave]: r.texto } : s.errores,
        confirmando: enDialogo ? (r.nivel === "ok" ? null : { ...s.confirmando!, error: r.texto }) : s.confirmando,
        foco: { destino: r.foco, n: (s.foco?.n ?? 0) + 1 },
      };
    }
    case "cerrar_aviso":
      return { ...s, aviso: null };
    case "pedir_eliminar":
      // Un nombre con una operación en curso no abre el diálogo (segunda capa del bloqueo).
      if (s.enCurso[e.clave]) return s;
      return { ...s, confirmando: { docId: e.docId, clave: e.clave, nombre: e.nombre, versiones: e.versiones, error: null } };
    case "cancelar_eliminar":
      // Con la petición en vuelo el diálogo no se cierra (ni con Cancelar, ni con Escape).
      if (s.confirmando && s.enCurso[s.confirmando.clave]) return s;
      return { ...s, confirmando: null };
    case "limpiar_error": {
      const { [e.clave]: _quitado, ...errores } = s.errores;
      void _quitado;
      return { ...s, errores };
    }
  }
}

// ───────────────────────────── clasificar lo que contesta el servidor ─────────────────────────────

export type Clasificada =
  | { t: "exito"; ya: boolean; estado: string | null }
  /** Un «no se hizo» que el servidor declara con un código conocido. `recargar`: la lista pudo quedar vieja (se recarga UNA vez; nunca en bucle). */
  | { t: "fallo"; codigo: "sesion" | "permiso" | "acceso" | "documento_no_encontrado" | "solicitud_invalida" | "solo_vigente" | "lista_llena" | "se_esta_eliminando" | "solo_duenio" | "eliminacion_incompleta"; recargar: boolean }
  /** No se sabe si el servidor escribió: 500, 502/503/504, corte de red o de tiempo, o una respuesta que no se entiende. */
  | { t: "ambiguo" };

const obj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

export function clasificarRespuesta(r: RespuestaOperacion): Clasificada {
  const cuerpo = obj(r.cuerpo) ? r.cuerpo : {};
  const error = typeof cuerpo.error === "string" ? cuerpo.error : "";
  if (r.status === 200) return cuerpo.ok === true ? { t: "exito", ya: cuerpo.ya === true, estado: typeof cuerpo.estado === "string" ? cuerpo.estado : null } : { t: "ambiguo" };
  if (r.status === 401) return { t: "fallo", codigo: "sesion", recargar: false };
  // 403 `solo_duenio`: la persona co-consultora no elimina (H-V221, decisión de producto abierta): el servidor lo dice con su texto.
  if (r.status === 403) return error === "solo_duenio" ? { t: "fallo", codigo: "solo_duenio", recargar: true } : { t: "fallo", codigo: "permiso", recargar: true };
  if (r.status === 404) {
    if (error === "Proyecto no encontrado") return { t: "fallo", codigo: "acceso", recargar: true };
    if (error === "documento_no_encontrado") return { t: "fallo", codigo: "documento_no_encontrado", recargar: true };
    return { t: "ambiguo" };
  }
  if (r.status === 400 && error === "solicitud_invalida") return { t: "fallo", codigo: "solicitud_invalida", recargar: false };
  // 500 `eliminacion_incompleta`: el servidor SÍ empezó (la lápida existe) y no pudo terminar; repetir «eliminar» lo completa. Es un «no terminó» declarado, no un caso ambiguo.
  if (r.status === 500 && error === "eliminacion_incompleta") return { t: "fallo", codigo: "eliminacion_incompleta", recargar: true };
  if (r.status === 409 && (error === "solo_vigente" || error === "lista_llena" || error === "se_esta_eliminando")) return { t: "fallo", codigo: error, recargar: true };
  return { t: "ambiguo" };
}

// ───────────────────────────── el estado de una versión según la lista ─────────────────────────────

export interface EstadoEnLista {
  estado: "vigente" | "anterior" | "quitado";
  usar: boolean;
}
/** Busca el `docId` en la lista (filas, sus versiones y los quitados). `null` si ya no aparece. */
export function estadoDeDocId(lista: RespuestaLista, docId: string): EstadoEnLista | null {
  for (const d of lista.documentos) {
    if (d.docId === docId) return { estado: "vigente", usar: d.usar };
    const v = d.versiones.find((x) => x.docId === docId);
    if (v) return { estado: v.estado, usar: true };
  }
  for (const q of lista.quitados) {
    const v = q.versiones.find((x) => x.docId === docId);
    if (v) return { estado: v.estado, usar: true };
  }
  return null;
}

/** Dónde está un NOMBRE según la lista (para el caso ambiguo de «eliminar»): vivo (fila o quitados), a medias (eliminaciones pendientes) o ausente. */
export function nombreEnLista(lista: RespuestaLista, clave: string): "vivo" | "a_medias" | "ausente" {
  if (lista.documentos.some((d) => d.clave === clave) || lista.quitados.some((q) => q.clave === clave)) return "vivo";
  if (lista.eliminacionesPendientes.some((p) => p.clave === clave)) return "a_medias";
  return "ausente";
}

/** Con el total guardado en el 90 % del tope o más (H-V191). */
export const totalCerca = (l: RespuestaLista, fraccion: number): boolean => l.resumen.total >= Math.ceil(l.topes.total * fraccion);

// ───────────────────────────── a dónde va el foco ─────────────────────────────

/** Función pura (probada); el efecto real del foco solo se verifica en el navegador. */
export function dondeVaElFoco(p: { accion: AccionDocumento; exito: boolean; origen: OrigenOperacion; clave: string }): DestinoFoco {
  if (!p.exito) return { tipo: "mismo_boton" };
  if (p.accion === "usar") return { tipo: "mismo_boton" };
  if (p.accion === "quitar") return p.origen === "fila" ? { tipo: "deshacer" } : { tipo: "mismo_boton" };
  // eliminar (también «terminar de eliminar»): la fila desaparece y el diálogo se cierra; el botón que lo abrió ya no existe: el foco va al encabezado de la lista (el resultado lo anuncia la región viva, una sola vez).
  if (p.accion === "eliminar") return { tipo: "encabezado" };
  // restaurar y poner como actual: la fila vuelve (o cambia de sitio): el foco va a su nombre.
  return { tipo: "nombre", clave: p.clave };
}
