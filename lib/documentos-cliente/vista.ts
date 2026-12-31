// lib/documentos-cliente/vista.ts
// docs-1b-A — MODELO DE VISTA puro: del estado a lo que la pantalla muestra (textos, filas, avisos). Los componentes solo pintan esto: así se prueba por rol y por estado sin DOM (H-V58).
// Todo texto que ya redactó el servidor (`estadoTexto`, `aviso`, avisos de lectura) se muestra tal cual; aquí solo se agregan los textos propios de la pantalla.
import type { EstadoDocumentos, TipoErrorDocumentos } from "./estado";
import { FRACCION_AVISO_TOTAL, TEXTOS_PANTALLA as T, UMBRAL_ELIMINACION_A_MEDIAS_SEG } from "./textos";
import type { FilaQuitada, FilaVigente, RespuestaLista, VersionLista } from "./tipos";

export interface OpcionesVista {
  /** Formatea una fecha ISO para mostrar (por omisión, el navegador en es-MX). */
  formatearFecha?: (iso: string) => string;
  umbralEliminacionSeg?: number;
  /** Recorta el nombre para mensajes y nombres accesibles (C1; en Moddulo, `nombreParaMostrar`). Por omisión no recorta. */
  formatearNombre?: (nombre: string) => string;
}

export interface VersionVista {
  clave: string;
  docId: string;
  numero: number;
  /** Botón que lleva esta versión (solo si quien mira puede gestionar): «quitar» una anterior de un nombre con actual, «restaurar» una quitada. */
  accion: "quitar" | "restaurar" | null;
  /** «Poner como actual» (C2): en cada versión anterior y en cada quitada de un nombre con actual. */
  poner: boolean;
  meta: string;
  estadoTexto: string;
  estado: "anterior" | "quitado";
}
export interface VersionesVista {
  abierto: boolean;
  etiqueta: string;
  /** Nombre accesible del botón que despliega. */
  etiquetaAccesible: string;
  items: VersionVista[];
}
export interface FilaVista {
  clave: string;
  /** `docId` de la versión actual (lo que se manda al servidor). */
  docId: string;
  nombre: string;
  /** Nombre recortado para mensajes y nombres accesibles; el completo solo va en el `title`. */
  nombreCorto: string;
  /** Interruptor «Usar» y botón «Quitar»: solo si quien mira puede gestionar. `usar` = valor actual; `eliminar`: botón «Eliminar definitivamente» (solo la persona dueña). */
  gestion: { usar: boolean; eliminar: boolean } | null;
  /** Versiones del nombre (la actual + las anteriores + las quitadas): lo que dice el diálogo de eliminar. */
  totalVersiones: number;
  meta: string;
  estado: "listo" | "solo_imagen" | "no_usar";
  estadoTexto: string;
  notaEscaneo: string | null;
  avisos: string[];
  versiones: VersionesVista | null;
}
export interface QuitadoVista {
  clave: string;
  nombre: string;
  nombreCorto: string;
  versionesTexto: string;
  versiones: VersionVista[];
  /** «Eliminar definitivamente» (solo la persona dueña). */
  eliminar: boolean;
  totalVersiones: number;
}
export interface PendienteVista {
  clave: string;
  docId: string;
  nombreCorto: string;
  texto: string;
  enMarcha: boolean;
  /** «Terminar de eliminar»: solo la persona dueña y solo cuando ya no puede ser una eliminación en marcha de otra pestaña. */
  terminar: { nota: string } | null;
}
export interface AvisoCupoVista {
  clave: "lista_llena" | "total_cerca";
  texto: string;
}
export type VistaPantalla =
  | { tipo: "sin_acceso_rol"; titulo: string; mensaje: string }
  | { tipo: "cargando"; titulo: string; mensaje: string }
  | { tipo: "error"; titulo: string; mensaje: string; reintentar: boolean }
  | {
      tipo: "lista";
      titulo: string;
      subtitulo: string;
      recargando: boolean;
      errorRecarga: string | null;
      soloVer: string | null;
      contadores: { lista: string; total: string; infoAbierta: boolean; infoBoton: string; infoTexto: string };
      avisosCupo: AvisoCupoVista[];
      pendientes: PendienteVista[];
      avisoNoUsar: string | null;
      vacia: string | null;
      filas: FilaVista[];
      quitados: { titulo: string; abierto: boolean; cantidad: number; items: QuitadoVista[] } | null;
    };

const MENSAJE_ERROR: Record<TipoErrorDocumentos, string> = {
  sesion: T.errorSesion,
  sin_acceso: T.errorSinAcceso,
  no_cargo: T.errorCarga,
  red: T.errorCarga,
};

export const formatearFechaPorOmision = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "fecha desconocida" : new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric" }).format(d);
};

function metaDe(version: number, paginas: number | undefined, fecha: string, fmt: (iso: string) => string): string {
  return [T.version(version), ...(paginas !== undefined ? [T.pagina(paginas)] : []), fmt(fecha)].join(" · ");
}
function versionVista(v: VersionLista, fmt: (iso: string) => string, gestionar: boolean, conActual: boolean): VersionVista {
  // «Quitar» solo en una anterior de un nombre con actual; «Restaurar» en una quitada; «Poner como actual» (C2) en cada anterior y en cada quitada de un nombre con actual (en uno SIN actual, restaurar ya la deja como actual).
  const accion = !gestionar ? null : v.estado === "quitado" ? "restaurar" : conActual ? "quitar" : null;
  const poner = gestionar && (v.estado === "anterior" || (v.estado === "quitado" && conActual));
  return { clave: v.docId, docId: v.docId, numero: v.version, accion, poner, meta: metaDe(v.version, v.paginas, v.fecha, fmt), estadoTexto: v.estadoTexto, estado: v.estado };
}

function filaVista(f: FilaVigente, abiertas: string[], fmt: (iso: string) => string, nom: (n: string) => string, gestionar: boolean, eliminar: boolean): FilaVista {
  const n = f.versiones.length;
  return {
    clave: f.clave,
    docId: f.docId,
    nombre: f.nombre,
    nombreCorto: nom(f.nombre),
    gestion: gestionar ? { usar: f.usar, eliminar } : null,
    totalVersiones: 1 + n,
    meta: metaDe(f.version, f.paginas, f.fecha, fmt),
    estado: !f.usar ? "no_usar" : f.estado,
    estadoTexto: f.estadoTexto,
    notaEscaneo: f.estado === "solo_imagen" ? T.notaEscaneo : null,
    avisos: f.avisos.map((a) => a.texto),
    versiones:
      n === 0
        ? null
        : { abierto: abiertas.includes(f.clave), etiqueta: n === 1 ? T.versionesUna : T.versionesVarias(n), etiquetaAccesible: T.versionesDe(nom(f.nombre)), items: f.versiones.map((v) => versionVista(v, fmt, gestionar, true)) },
  };
}
const quitadoVista = (q: FilaQuitada, fmt: (iso: string) => string, nom: (n: string) => string, gestionar: boolean, eliminar: boolean): QuitadoVista => ({ clave: q.clave, nombre: q.nombre, nombreCorto: nom(q.nombre), versionesTexto: T.quitadosVersiones(q.versiones.length), versiones: q.versiones.map((v) => versionVista(v, fmt, gestionar, false)), eliminar: gestionar && eliminar, totalVersiones: q.versiones.length });

function avisosDeCupo(r: RespuestaLista): AvisoCupoVista[] {
  const salida: AvisoCupoVista[] = [];
  // «Quita alguno» solo para quien puede quitar; quien no puede (analista) ve solo que la lista está llena.
  if (r.resumen.visibles >= r.topes.visibles) salida.push({ clave: "lista_llena", texto: r.permisos.gestionar ? T.listaLlena(r.topes.visibles) : T.listaLlenaNeutra(r.topes.visibles) });
  if (r.resumen.total >= Math.ceil(r.topes.total * FRACCION_AVISO_TOTAL)) salida.push({ clave: "total_cerca", texto: T.totalCerca(r.resumen.total, r.topes.total) });
  return salida;
}

export function vistaDeLista(s: EstadoDocumentos, o: OpcionesVista = {}): VistaPantalla {
  const fmt = o.formatearFecha ?? formatearFechaPorOmision;
  const umbral = o.umbralEliminacionSeg ?? UMBRAL_ELIMINACION_A_MEDIAS_SEG;
  const nom = o.formatearNombre ?? ((n: string) => n);
  if (s.fase === "sin_acceso_rol") return { tipo: "sin_acceso_rol", titulo: T.titulo, mensaje: T.sinAccesoRol };
  if (s.fase === "error" || (s.fase !== "listo" && s.error)) {
    const tipo = s.error ?? "no_cargo";
    return { tipo: "error", titulo: T.titulo, mensaje: MENSAJE_ERROR[tipo], reintentar: tipo !== "sin_acceso" };
  }
  const r = s.datos;
  if (s.fase !== "listo" || !r) return { tipo: "cargando", titulo: T.titulo, mensaje: T.cargando };
  const permisos = r.permisos;
  return {
    tipo: "lista",
    titulo: T.titulo,
    subtitulo: T.subtitulo,
    recargando: s.recargando,
    errorRecarga: s.errorRecarga ? T.errorRecarga : null,
    soloVer: !permisos.subir && !permisos.gestionar ? T.soloVer : null,
    contadores: {
      lista: T.contadorLista(r.resumen.visibles, r.topes.visibles),
      total: T.contadorTotal(r.resumen.total, r.topes.total),
      infoAbierta: s.infoTotalAbierta,
      infoBoton: T.infoBoton,
      infoTexto: T.infoTotal,
    },
    avisosCupo: avisosDeCupo(r),
    pendientes: r.eliminacionesPendientes.map((p) => {
      const enMarcha = p.segundos !== null && p.segundos < umbral;
      const nombreCorto = nom(p.nombre);
      return { clave: p.clave, docId: p.docId, nombreCorto, texto: enMarcha ? T.seEstaEliminando(nombreCorto) : T.quedoAMedias(nombreCorto), enMarcha, terminar: !enMarcha && permisos.eliminar ? { nota: T.terminarNota } : null };
    }),
    avisoNoUsar: r.aviso && r.documentos.some((d) => !d.usar) ? r.aviso : null,
    vacia: r.documentos.length === 0 && r.quitados.length === 0 ? T.vacia : null,
    filas: r.documentos.map((d) => filaVista(d, s.versionesAbiertas, fmt, nom, permisos.gestionar, permisos.eliminar)),
    quitados: r.quitados.length === 0 ? null : { titulo: T.quitadosTitulo(r.quitados.length), abierto: s.quitadosAbiertos, cantidad: r.quitados.length, items: r.quitados.map((q) => quitadoVista(q, fmt, nom, permisos.gestionar, permisos.eliminar)) },
  };
}
