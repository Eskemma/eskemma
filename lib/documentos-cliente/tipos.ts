// lib/documentos-cliente/tipos.ts
// docs-1b-A — Capa GENÉRICA de la pantalla de documentos (sin React, sin Firebase, sin rutas de Moddulo): la forma de la respuesta de la lista y su validación. Otra app de Eskemma solo tiene
// que escribir su adaptador (listar → `{status, cuerpo}`). Puro: importable desde el cliente.
export interface VersionLista {
  docId: string;
  version: number;
  fecha: string;
  paginas?: number;
  estado: "anterior" | "quitado";
  estadoTexto: string;
}
export interface FilaVigente {
  docId: string;
  /** Nombre-clave estable (C1). Un servidor anterior no lo trae: se usa el nombre en minúsculas. */
  clave: string;
  nombre: string;
  version: number;
  fecha: string;
  paginas?: number;
  estado: "listo" | "solo_imagen";
  usar: boolean;
  estadoTexto: string;
  /** Lo que NO se leyó del documento (ya redactado por el servidor). */
  avisos: Array<{ texto: string }>;
  versiones: VersionLista[];
}
export interface FilaQuitada {
  clave: string;
  nombre: string;
  versiones: VersionLista[];
}
export interface Permisos {
  subir: boolean;
  gestionar: boolean;
  eliminar: boolean;
}
export interface EliminacionPendiente {
  docId: string;
  /** Nombre-clave estable (C2). Un servidor anterior no lo trae: se usa el nombre en minúsculas. */
  clave: string;
  nombre: string;
  /** Segundos que lleva la lápida más antigua; `null` = sin fecha (se trata como vieja). */
  segundos: number | null;
}
export interface RespuestaLista {
  documentos: FilaVigente[];
  quitados: FilaQuitada[];
  resumen: { visibles: number; total: number };
  topes: { visibles: number; total: number; versionesPorNombre: number };
  aviso: string;
  permisos: Permisos;
  eliminacionesPendientes: EliminacionPendiente[];
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const esNumero = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const esTexto = (x: unknown): x is string => typeof x === "string";

function version(x: unknown): VersionLista | null {
  if (!esObjeto(x) || !esTexto(x.docId) || !esNumero(x.version) || !esTexto(x.fecha) || !esTexto(x.estadoTexto)) return null;
  if (x.estado !== "anterior" && x.estado !== "quitado") return null;
  if (x.paginas !== undefined && !esNumero(x.paginas)) return null;
  return { docId: x.docId, version: x.version, fecha: x.fecha, estado: x.estado, estadoTexto: x.estadoTexto, ...(x.paginas !== undefined ? { paginas: x.paginas } : {}) };
}
function versiones(x: unknown): VersionLista[] | null {
  if (!Array.isArray(x)) return null;
  const salida: VersionLista[] = [];
  for (const v of x) {
    const n = version(v);
    if (!n) return null;
    salida.push(n);
  }
  return salida;
}

/**
 * Valida y NORMALIZA la respuesta de la lista. Devuelve `null` si la forma esencial no es la esperada (la pantalla lo trata como «no se pudo cargar», nunca como lista vacía).
 * Los campos aditivos (`permisos`, `avisos`, `eliminacionesPendientes`) pueden faltar (servidor anterior): se asume LO MÁS RESTRICTIVO (sin permisos, sin avisos, sin pendientes).
 */
export function normalizarRespuestaLista(x: unknown): RespuestaLista | null {
  if (!esObjeto(x) || !Array.isArray(x.documentos) || !Array.isArray(x.quitados) || !esObjeto(x.resumen) || !esObjeto(x.topes)) return null;
  if (!esNumero(x.resumen.visibles) || !esNumero(x.resumen.total) || !esNumero(x.topes.visibles) || !esNumero(x.topes.total) || !esNumero(x.topes.versionesPorNombre)) return null;
  const documentos: FilaVigente[] = [];
  for (const d of x.documentos) {
    if (!esObjeto(d) || !esTexto(d.docId) || !esTexto(d.nombre) || !esNumero(d.version) || !esTexto(d.fecha) || !esTexto(d.estadoTexto) || typeof d.usar !== "boolean") return null;
    if (d.estado !== "listo" && d.estado !== "solo_imagen") return null;
    if (d.paginas !== undefined && !esNumero(d.paginas)) return null;
    const vs = versiones(d.versiones);
    if (!vs) return null;
    const avisos = Array.isArray(d.avisos) ? d.avisos.filter((a): a is { texto: string } => esObjeto(a) && esTexto(a.texto)).map((a) => ({ texto: a.texto })) : [];
    documentos.push({ docId: d.docId, clave: esTexto(d.clave) && d.clave !== "" ? d.clave : d.nombre.toLowerCase(), nombre: d.nombre, version: d.version, fecha: d.fecha, estado: d.estado, usar: d.usar, estadoTexto: d.estadoTexto, avisos, versiones: vs, ...(d.paginas !== undefined ? { paginas: d.paginas } : {}) });
  }
  const quitados: FilaQuitada[] = [];
  for (const q of x.quitados) {
    if (!esObjeto(q) || !esTexto(q.nombre)) return null;
    const vs = versiones(q.versiones);
    if (!vs) return null;
    quitados.push({ clave: esTexto(q.clave) && q.clave !== "" ? q.clave : q.nombre.toLowerCase(), nombre: q.nombre, versiones: vs });
  }
  const p = esObjeto(x.permisos) ? x.permisos : {};
  const pendientes = Array.isArray(x.eliminacionesPendientes)
    ? x.eliminacionesPendientes
        .filter((e): e is Record<string, unknown> => esObjeto(e) && esTexto(e.docId) && esTexto(e.nombre))
        .map((e) => ({ docId: e.docId as string, clave: esTexto(e.clave) && e.clave !== "" ? e.clave : (e.nombre as string).toLowerCase(), nombre: e.nombre as string, segundos: esNumero(e.segundos) ? e.segundos : null }))
    : [];
  return {
    documentos,
    quitados,
    resumen: { visibles: x.resumen.visibles, total: x.resumen.total },
    topes: { visibles: x.topes.visibles, total: x.topes.total, versionesPorNombre: x.topes.versionesPorNombre },
    aviso: esTexto(x.aviso) ? x.aviso : "",
    permisos: { subir: p.subir === true, gestionar: p.gestionar === true, eliminar: p.eliminar === true },
    eliminacionesPendientes: pendientes,
  };
}
