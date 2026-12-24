// lib/moddulo/documentos/__tests__/fixtures/zipPrueba.ts
// Escritor de ZIP SOLO PARA PRUEBAS: permite fabricar ZIP válidos y mal formados a propósito. Sintético; sin red ni disco.
import * as zlib from "node:zlib";

export interface EntradaCrear {
  nombre: string;
  datos: Buffer;
  metodo?: 0 | 8;
  /** Tamaño descomprimido que se DECLARA (para mentir). */
  declaradoDesc?: number;
  /** CRC que se DECLARA (para mentir). */
  crcDeclarado?: number;
  flags?: number;
}
export interface OpcionesZip {
  comentario?: Buffer;
  total?: number;
  cdTamExtra?: number;
}
const crc32 = (d: Buffer): number => (zlib as unknown as { crc32: (d: Buffer, v?: number) => number }).crc32(d, 0) >>> 0;

export function crearZip(entradas: EntradaCrear[], op: OpcionesZip = {}) {
  const partes: Buffer[] = [];
  const meta: { localOff: number; cdRec: Buffer }[] = [];
  let pos = 0;
  for (const e of entradas) {
    const nombre = Buffer.from(e.nombre);
    const metodo = e.metodo ?? 8;
    const comp = metodo === 8 ? zlib.deflateRawSync(e.datos) : e.datos;
    const desc = e.declaradoDesc ?? e.datos.length;
    const crc = e.crcDeclarado ?? crc32(e.datos);
    const flags = e.flags ?? 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(flags & ~1, 6);
    lh.writeUInt16LE(metodo, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(desc, 22);
    lh.writeUInt16LE(nombre.length, 26);
    const local = Buffer.concat([lh, nombre, comp]);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(metodo, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(desc, 24);
    cd.writeUInt16LE(nombre.length, 28);
    cd.writeUInt32LE(pos, 42);
    meta.push({ localOff: pos, cdRec: Buffer.concat([cd, nombre]) });
    partes.push(local);
    pos += local.length;
  }
  const cdBuf = Buffer.concat(meta.map((m) => m.cdRec));
  const eocd = Buffer.alloc(22);
  const comentario = op.comentario ?? Buffer.alloc(0);
  const total = op.total ?? entradas.length;
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(total, 8);
  eocd.writeUInt16LE(total, 10);
  eocd.writeUInt32LE(cdBuf.length + (op.cdTamExtra ?? 0), 12);
  eocd.writeUInt32LE(pos, 16);
  eocd.writeUInt16LE(comentario.length, 20);
  return { buf: Buffer.concat([...partes, cdBuf, eocd, comentario]), cdOff: pos, cdBuf, eocdOff: pos + cdBuf.length, entradasMeta: meta };
}
