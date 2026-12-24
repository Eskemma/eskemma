// lib/moddulo/documentos/zipSeguro.ts
// Lector de ZIP PROPIO y ESTRICTO para DOCX y XLSX (archivos NO confiables). Es la ÚNICA extracción de bytes descomprimidos que usan después los
// extractores: no hay una pasada de verificación aparte con otro lector (un ZIP puede mostrarle algo distinto a cada lector). Contar y cortar
// ocurre dentro de `trozos()`. Sin dependencias (ni jszip, ni mammoth, ni exceljs, ni unzipper). SOLO SERVIDOR (node:zlib, Buffer).
import * as zlib from "node:zlib";
import { Readable } from "node:stream";
import { LIM_ZIP } from "./constantes";
import type { Guardia } from "./guardiaTiempo";

export interface EntradaZip {
  nombre: string;
  flags: number;
  metodo: number;
  comp: number;
  desc: number;
  crc: number;
  localOff: number;
  dataOff: number;
}
export type LimitesZip = { readonly descomprimido: number; readonly entradas: number; readonly razon: number; readonly razonDesde: number };
export interface ErrZip {
  ok: false;
  motivo: string;
}
export class ZipError extends Error {
  constructor(public motivo: string) {
    super(motivo);
    this.name = "ZipError";
  }
}

type Crc32 = (datos: Buffer, valorPrevio?: number) => number;
/** `zlib.crc32` existe desde Node 22.2 / 20.15. Si el runtime no la trae, el CRC NO se verifica (límite declarado en CLAUDE.md). */
export const CRC32_DEL_RUNTIME: Crc32 | null = typeof (zlib as unknown as { crc32?: unknown }).crc32 === "function" ? ((zlib as unknown as { crc32: Crc32 }).crc32) : null;

/**
 * Aviso de arranque de la ingesta (la llama 1a-0b): si este Node no trae `zlib.crc32` (Node < 22.2 / 20.15) los archivos se leen SIN comprobar
 * el CRC32 (el resto de las defensas sigue). Devuelve true si avisó. Solo registra la versión de Node, nunca datos del usuario.
 */
export function avisarSiFaltaCrc32(registrar: (linea: string) => void = (l) => console.warn(l), crc: Crc32 | null = CRC32_DEL_RUNTIME, version: string = process.version): boolean {
  if (crc) return false;
  registrar(`[documentos] zlib.crc32 no disponible en Node ${version}: el CRC32 de los archivos NO se comprueba (se requiere Node >= 22.2).`);
  return true;
}

/** Abre el directorio central con TODAS las comprobaciones cruzadas. No infla ningún dato. */
export function abrirZip(b: Buffer, lim: LimitesZip = LIM_ZIP): { ok: true; entradas: EntradaZip[]; mapa: Map<string, EntradaZip> } | ErrZip {
  if (b.length < 22) return { ok: false, motivo: "zip_danado" };
  // Fin de directorio: la firma Y una longitud de comentario que llegue EXACTAMENTE hasta el final del archivo. Dos candidatos válidos = ambiguo.
  const candidatos: number[] = [];
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
    if (b.readUInt32LE(i) === 0x06054b50 && i + 22 + b.readUInt16LE(i + 20) === b.length) candidatos.push(i);
  }
  if (candidatos.length === 0) return { ok: false, motivo: "zip_danado" };
  if (candidatos.length > 1) return { ok: false, motivo: "zip_ambiguo" };
  const eocd = candidatos[0];
  if (eocd >= 20 && b.readUInt32LE(eocd - 20) === 0x07064b50) return { ok: false, motivo: "zip64" };
  const disco = b.readUInt16LE(eocd + 4);
  const discoCd = b.readUInt16LE(eocd + 6);
  const enDisco = b.readUInt16LE(eocd + 8);
  const total = b.readUInt16LE(eocd + 10);
  const cdTam = b.readUInt32LE(eocd + 12);
  const cdOff = b.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdTam === 0xffffffff || cdOff === 0xffffffff) return { ok: false, motivo: "zip64" };
  if (disco !== 0 || discoCd !== 0 || enDisco !== total) return { ok: false, motivo: "zip_varios_discos" };
  if (total > lim.entradas) return { ok: false, motivo: "zip_demasiadas_entradas" };
  if (cdOff + cdTam > eocd) return { ok: false, motivo: "zip_directorio_truncado" };
  const entradas: EntradaZip[] = [];
  const mapa = new Map<string, EntradaZip>();
  let p = cdOff;
  let suma = 0;
  for (let i = 0; i < total; i++) {
    if (p + 46 > cdOff + cdTam || b.readUInt32LE(p) !== 0x02014b50) return { ok: false, motivo: "zip_cantidad_falsa" };
    const flags = b.readUInt16LE(p + 8);
    const metodo = b.readUInt16LE(p + 10);
    const crc = b.readUInt32LE(p + 16);
    const comp = b.readUInt32LE(p + 20);
    const desc = b.readUInt32LE(p + 24);
    const nl = b.readUInt16LE(p + 28);
    const el = b.readUInt16LE(p + 30);
    const cl = b.readUInt16LE(p + 32);
    const localOff = b.readUInt32LE(p + 42);
    if (comp === 0xffffffff || desc === 0xffffffff || localOff === 0xffffffff) return { ok: false, motivo: "zip64" };
    if (p + 46 + nl + el + cl > cdOff + cdTam) return { ok: false, motivo: "zip_directorio_truncado" };
    const nombreBytes = b.subarray(p + 46, p + 46 + nl);
    const nombre = nombreBytes.toString("utf8");
    p += 46 + nl + el + cl;
    if (flags & 1) return { ok: false, motivo: "protegido" };
    if (metodo !== 0 && metodo !== 8) return { ok: false, motivo: "zip_metodo" };
    if (mapa.has(nombre)) return { ok: false, motivo: "zip_nombres_duplicados" };
    // Cabecera local: debe coincidir con el directorio (nombre, método y —sin descriptor de datos— tamaños) y quedar antes del directorio.
    if (localOff + 30 > cdOff || b.readUInt32LE(localOff) !== 0x04034b50) return { ok: false, motivo: "zip_local_invalida" };
    const lnl = b.readUInt16LE(localOff + 26);
    const lel = b.readUInt16LE(localOff + 28);
    if (!b.subarray(localOff + 30, localOff + 30 + lnl).equals(nombreBytes)) return { ok: false, motivo: "zip_local_distinta" };
    if (b.readUInt16LE(localOff + 8) !== metodo) return { ok: false, motivo: "zip_local_distinta" };
    if (!(flags & 8) && (b.readUInt32LE(localOff + 18) !== comp || b.readUInt32LE(localOff + 22) !== desc)) return { ok: false, motivo: "zip_local_distinta" };
    const dataOff = localOff + 30 + lnl + lel;
    if (dataOff + comp > cdOff) return { ok: false, motivo: "zip_directorio_truncado" };
    suma += desc;
    if (suma > lim.descomprimido) return { ok: false, motivo: "zip_descomprimido_excede" };
    if (desc > lim.razonDesde && comp > 0 && desc / comp > lim.razon) return { ok: false, motivo: "zip_razon_excede" };
    const e: EntradaZip = { nombre, flags, metodo, comp, desc, crc, localOff, dataOff };
    entradas.push(e);
    mapa.set(nombre, e);
  }
  if (p !== cdOff + cdTam) return { ok: false, motivo: "zip_cantidad_falsa" };
  // Entradas superpuestas: ordenadas por posición, los datos de una no pueden pisar a la siguiente (cabecera local + datos + descriptor máx. 16).
  const orden = [...entradas].sort((x, y) => x.localOff - y.localOff);
  for (let i = 1; i < orden.length; i++) {
    const a = orden[i - 1];
    if (a.dataOff + a.comp + (a.flags & 8 ? 16 : 0) > orden[i].localOff) return { ok: false, motivo: "zip_superpuesto" };
  }
  return { ok: true, entradas, mapa };
}

export interface OpcionesTrozos {
  /** Tope de bytes descomprimidos que se aceptan de ESTA entrada (además de lo declarado). */
  tope?: number;
  /** Segunda red de tiempo: se revisa entre trozos. */
  guardia?: Guardia;
  /** `null` = no verificar el CRC (para probar el runtime sin `zlib.crc32`). Por defecto, el del runtime. */
  crc32?: Crc32 | null;
}

/**
 * ÚNICA vía para obtener bytes descomprimidos: cuenta lo que realmente sale del inflado y corta en cuanto pasa lo declarado en el directorio o `tope`.
 * Al terminar, verifica el CRC32 declarado (si el runtime lo trae). Lanza `ZipError`: `zip_inconsistente` (no coincide con lo declarado),
 * `zip_descomprimido_excede` (pasa `tope`), `zip_crc_invalido`, `zip_danado`. Si quien consume deja de iterar antes del final, el CRC no se comprueba.
 */
export async function* trozos(b: Buffer, e: EntradaZip, op: OpcionesTrozos = {}): AsyncGenerator<Buffer> {
  const tope = op.tope ?? Infinity;
  const crc32 = op.crc32 === undefined ? CRC32_DEL_RUNTIME : op.crc32;
  const datos = b.subarray(e.dataOff, e.dataOff + e.comp);
  let crc = 0;
  let n = 0;
  const cuenta = (c: Buffer) => {
    n += c.length;
    if (n > e.desc) throw new ZipError("zip_inconsistente");
    if (n > tope) throw new ZipError("zip_descomprimido_excede");
    if (crc32) crc = crc32(c, crc) >>> 0;
    op.guardia?.revisar();
  };
  if (e.metodo === 0) {
    if (e.comp !== e.desc) throw new ZipError("zip_inconsistente");
    for (let i = 0; i < datos.length; i += 65536) {
      const c = datos.subarray(i, i + 65536);
      cuenta(c);
      yield c;
    }
  } else {
    const fuente = Readable.from(
      (function* () {
        for (let i = 0; i < datos.length; i += 65536) yield datos.subarray(i, i + 65536);
      })()
    );
    const inf = zlib.createInflateRaw();
    fuente.pipe(inf);
    try {
      for await (const c of inf as AsyncIterable<Buffer>) {
        cuenta(c);
        yield c;
      }
    } catch (err) {
      if (err instanceof ZipError) throw err;
      if ((err as { name?: string })?.name === "TiempoExcedido") throw err;
      throw new ZipError("zip_danado");
    } finally {
      inf.destroy();
      fuente.destroy();
    }
  }
  if (n !== e.desc) throw new ZipError("zip_inconsistente");
  if (crc32 && crc !== e.crc >>> 0) throw new ZipError("zip_crc_invalido");
}
