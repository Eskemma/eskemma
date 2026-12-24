// lib/moddulo/documentos/zipSeguro.test.ts
// Lector de ZIP propio: abre el directorio con comprobaciones cruzadas y `trozos()` es la ÚNICA vía de bytes descomprimidos (cuenta, corta y verifica CRC).
import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { abrirZip, avisarSiFaltaCrc32, CRC32_DEL_RUNTIME, trozos, ZipError } from "./zipSeguro";
import { crearZip, type EntradaCrear } from "./__tests__/fixtures/zipPrueba";
import { TiempoExcedido, crearGuardia } from "./guardiaTiempo";

const base: EntradaCrear[] = [
  { nombre: "[Content_Types].xml", datos: Buffer.from("<Types/>") },
  { nombre: "word/document.xml", datos: Buffer.from("<w:document><w:body/></w:document>".repeat(20)) },
];
const motivo = (b: Buffer, lim?: Parameters<typeof abrirZip>[1]) => {
  const r = abrirZip(b, lim);
  return r.ok ? "ok" : r.motivo;
};
const eocdFalso = () => {
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  return e;
};
async function inflar(entrada: EntradaCrear, op: Parameters<typeof trozos>[2] = {}): Promise<string> {
  const c = crearZip([base[0], entrada]);
  const r = abrirZip(c.buf);
  if (!r.ok) return `directorio:${r.motivo}`;
  let n = 0;
  try {
    for await (const t of trozos(c.buf, r.mapa.get(entrada.nombre)!, op)) n += t.length;
    return `ok:${n}`;
  } catch (e) {
    return e instanceof ZipError ? e.motivo : e instanceof TiempoExcedido ? "tiempo" : "otro";
  }
}

describe("abrirZip — directorio", () => {
  it("ZIP válido (y compatible con un ZIP escrito por jszip, que usa descriptores de datos)", async () => {
    expect(motivo(crearZip(base).buf)).toBe("ok");
    const JSZip = createRequire(import.meta.url)("jszip");
    const z = new JSZip();
    z.file("[Content_Types].xml", "<Types/>");
    z.file("word/document.xml", "hola".repeat(1000));
    const buf = await z.generateAsync({ type: "nodebuffer", compression: "DEFLATE", streamFiles: true });
    const r = abrirZip(buf);
    expect(r.ok).toBe(true);
    if (r.ok) {
      let n = 0;
      for await (const t of trozos(buf, r.mapa.get("word/document.xml")!)) n += t.length;
      expect(n).toBe(4000);
    }
  });
  it("firma de fin de directorio FALSA dentro del comentario que llega al final: ambiguo", () => {
    expect(motivo(crearZip(base, { comentario: eocdFalso() }).buf)).toBe("zip_ambiguo");
  });
  it("firma en el comentario que NO cuadra con el final: no es un falso positivo", () => {
    const com = Buffer.from([0x50, 0x4b, 0x05, 0x06, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 0xff, 0xff]);
    expect(motivo(crearZip(base, { comentario: com }).buf)).toBe("ok");
  });
  it("sin fin de directorio (archivo cortado) y archivo demasiado corto", () => {
    const c = crearZip(base);
    expect(motivo(c.buf.subarray(0, c.cdOff + 10))).toBe("zip_danado");
    expect(motivo(Buffer.alloc(10))).toBe("zip_danado");
  });
  it("ZIP64: total 0xFFFF, posición 0xFFFFFFFF y localizador ZIP64", () => {
    const c = crearZip(base);
    const a = Buffer.from(c.buf);
    a.writeUInt16LE(0xffff, c.eocdOff + 10);
    a.writeUInt16LE(0xffff, c.eocdOff + 8);
    expect(motivo(a)).toBe("zip64");
    const b = Buffer.from(c.buf);
    b.writeUInt32LE(0xffffffff, c.eocdOff + 16);
    expect(motivo(b)).toBe("zip64");
    const loc = Buffer.alloc(20);
    loc.writeUInt32LE(0x07064b50, 0);
    expect(motivo(Buffer.concat([c.buf.subarray(0, c.eocdOff), loc, c.buf.subarray(c.eocdOff)]))).toBe("zip64");
  });
  it("directorio truncado: tamaño declarado mayor, menor y posición fuera del archivo", () => {
    expect(motivo(crearZip(base, { cdTamExtra: 5000 }).buf)).toBe("zip_directorio_truncado");
    expect(motivo(crearZip(base, { cdTamExtra: -10 }).buf)).toBe("zip_directorio_truncado");
    const c = crearZip(base);
    const b = Buffer.from(c.buf);
    b.writeUInt32LE(c.cdOff + 100000, c.eocdOff + 16);
    expect(motivo(b)).toBe("zip_directorio_truncado");
  });
  it("cantidad de entradas mentirosa: dice menos, dice más, dice demasiadas", () => {
    expect(motivo(crearZip(base, { total: 1 }).buf)).toBe("zip_cantidad_falsa");
    expect(motivo(crearZip(base, { total: 5 }).buf)).toBe("zip_cantidad_falsa");
    expect(motivo(crearZip(base, { total: 6000 }).buf)).toBe("zip_demasiadas_entradas");
  });
  it("la cabecera local no coincide con el directorio: nombre, método, tamaño, firma y posición", () => {
    const c = crearZip(base);
    const nombre = Buffer.from(c.buf);
    nombre[c.entradasMeta[1].localOff + 30] ^= 1;
    expect(motivo(nombre)).toBe("zip_local_distinta");
    const metodo = Buffer.from(c.buf);
    metodo.writeUInt16LE(0, c.entradasMeta[1].localOff + 8);
    expect(motivo(metodo)).toBe("zip_local_distinta");
    const tam = Buffer.from(c.buf);
    tam.writeUInt32LE(7, c.entradasMeta[1].localOff + 22);
    expect(motivo(tam)).toBe("zip_local_distinta");
    const firma = Buffer.from(c.buf);
    firma.writeUInt32LE(0, c.entradasMeta[1].localOff);
    expect(motivo(firma)).toBe("zip_local_invalida");
    const pos = Buffer.from(c.buf);
    const i = c.cdOff + c.cdBuf.indexOf(Buffer.from("word/document.xml")) - 46;
    pos.writeUInt32LE(c.cdOff + 5, i + 42);
    expect(motivo(pos)).toBe("zip_local_invalida");
  });
  it("entradas superpuestas: los datos de una pisan la cabecera de la siguiente", () => {
    const c = crearZip([{ ...base[0], flags: 8 }, base[1]]);
    const b = Buffer.from(c.buf);
    b.writeUInt32LE(b.readUInt32LE(c.cdOff + 20) + 40, c.cdOff + 20);
    expect(motivo(b)).toBe("zip_superpuesto");
  });
  it("nombres duplicados, cifrado (bit 0) y método no admitido", () => {
    expect(motivo(crearZip([base[0], { ...base[1], nombre: base[0].nombre }]).buf)).toBe("zip_nombres_duplicados");
    expect(motivo(crearZip([{ ...base[0], flags: 1 }, base[1]]).buf)).toBe("protegido");
    const c = crearZip(base);
    const b = Buffer.from(c.buf);
    b.writeUInt16LE(12, c.cdOff + 10);
    expect(motivo(b)).toBe("zip_metodo");
  });
  it("límites: suma descomprimida, entradas y razón (solo en entradas de más de `razonDesde`)", () => {
    const lim = { descomprimido: 100, entradas: 5000, razon: 200, razonDesde: 1024 * 1024 };
    expect(motivo(crearZip(base).buf, lim)).toBe("zip_descomprimido_excede");
    expect(motivo(crearZip(base).buf, { ...lim, descomprimido: 1e9, entradas: 1 })).toBe("zip_demasiadas_entradas");
    // 3 MB de ceros comprimen > 200:1 y pasan de razonDesde
    const bomba = crearZip([base[0], { nombre: "word/document.xml", datos: Buffer.alloc(3 * 1024 * 1024) }]).buf;
    expect(motivo(bomba)).toBe("zip_razon_excede");
    // la misma razón en una entrada pequeña (bajo `razonDesde`) no se evalúa
    expect(motivo(crearZip([base[0], { nombre: "word/document.xml", datos: Buffer.alloc(500_000) }]).buf)).toBe("ok");
  });
});

describe("trozos — la única extracción: cuenta lo que SALE, corta y verifica el CRC", () => {
  it("la cabecera dice 1 000 bytes y salen 50 MB: se corta (no se infla todo)", async () => {
    expect(await inflar({ nombre: "word/document.xml", datos: Buffer.alloc(50 * 1024 * 1024), declaradoDesc: 1000 })).toBe("zip_inconsistente");
  });
  it("la cabecera dice más de lo que sale (razón normal)", async () => {
    expect(await inflar({ nombre: "word/document.xml", datos: randomBytes(200 * 1024), declaradoDesc: 400 * 1024 })).toBe("zip_inconsistente");
  });
  it("la cabecera dice 10 MB y hay 1 KB: la razón 200:1 lo detiene en el directorio", async () => {
    expect(await inflar({ nombre: "word/document.xml", datos: Buffer.alloc(1024), declaradoDesc: 10 * 1024 * 1024 })).toBe("directorio:zip_razon_excede");
  });
  it("pasa el tope pedido", async () => {
    expect(await inflar({ nombre: "word/document.xml", datos: randomBytes(3 * 1024 * 1024) }, { tope: 1024 * 1024 })).toBe("zip_descomprimido_excede");
  });
  it("datos corruptos; entrada válida completa; entrada almacenada sin comprimir", async () => {
    expect(await inflar({ nombre: "word/document.xml", datos: Buffer.from("x".repeat(100)), metodo: 0, declaradoDesc: 50 })).toBe("zip_inconsistente");
    expect(await inflar({ nombre: "word/document.xml", datos: Buffer.from("hola".repeat(1000)) })).toBe("ok:4000");
    expect(await inflar({ nombre: "word/document.xml", datos: Buffer.from("hola".repeat(1000)), metodo: 0 })).toBe("ok:4000");
  });
  it("datos deflate que no son deflate", async () => {
    const c = crearZip([base[0], { nombre: "word/document.xml", datos: Buffer.from("hola mundo"), metodo: 8 }]);
    const r = abrirZip(c.buf);
    if (!r.ok) throw new Error("directorio");
    const e = r.mapa.get("word/document.xml")!;
    const roto = Buffer.from(c.buf);
    roto.fill(0xff, e.dataOff, e.dataOff + e.comp);
    let motivoErr = "";
    try {
      for await (const _ of trozos(roto, e)) void _;
    } catch (err) {
      motivoErr = (err as ZipError).motivo;
    }
    expect(["zip_danado", "zip_inconsistente"]).toContain(motivoErr);
  });
  it("CRC32: el runtime lo trae (Node ≥ 22.2) y un CRC declarado que no coincide se detecta", async () => {
    expect(typeof CRC32_DEL_RUNTIME).toBe("function");
    const datos = Buffer.from("hola".repeat(1000));
    expect(await inflar({ nombre: "word/document.xml", datos, crcDeclarado: 12345 })).toBe("zip_crc_invalido");
    expect(await inflar({ nombre: "word/document.xml", datos, metodo: 0, crcDeclarado: 12345 })).toBe("zip_crc_invalido");
    expect(await inflar({ nombre: "word/document.xml", datos })).toBe("ok:4000");
  });
  it("sin `zlib.crc32` en el runtime el CRC NO se verifica (límite declarado en CLAUDE.md): pasa un CRC falso", async () => {
    expect(await inflar({ nombre: "word/document.xml", datos: Buffer.from("hola".repeat(1000)), crcDeclarado: 12345 }, { crc32: null })).toBe("ok:4000");
  });
  it("si quien consume deja de leer antes del final, no se comprueba el CRC (no hay error por una entrada a medias)", async () => {
    const c = crearZip([base[0], { nombre: "word/document.xml", datos: Buffer.from("hola".repeat(100000)), crcDeclarado: 1 }]);
    const r = abrirZip(c.buf);
    if (!r.ok) throw new Error("directorio");
    const gen = trozos(c.buf, r.mapa.get("word/document.xml")!);
    let leidos = 0;
    for await (const _ of gen) {
      void _;
      leidos++;
      break;
    }
    expect(leidos).toBe(1);
    // El generador quedó cerrado: no lanza y ya no entrega nada.
    expect(await gen.next()).toEqual({ done: true, value: undefined });
  });
  it("la guardia de tiempo corta entre trozos", async () => {
    let t = 0;
    const g = crearGuardia(1000, () => t);
    const c = crearZip([base[0], { nombre: "word/document.xml", datos: randomBytes(500_000) }]);
    const r = abrirZip(c.buf);
    if (!r.ok) throw new Error("directorio");
    let leidos = 0;
    await expect(
      (async () => {
        for await (const _ of trozos(c.buf, r.mapa.get("word/document.xml")!, { guardia: g })) {
          void _;
          leidos++;
          t += 600; // cada trozo «tarda» 600 ms
        }
      })()
    ).rejects.toBeInstanceOf(TiempoExcedido);
    expect(leidos).toBeLessThan(5);
  });
});

describe("avisarSiFaltaCrc32", () => {
  it("con crc32 disponible no avisa; sin él deja UNA línea con la versión de Node y nada más", () => {
    const lineas: string[] = [];
    expect(avisarSiFaltaCrc32((l) => lineas.push(l), (() => 0) as never, "v20.0.0")).toBe(false);
    expect(lineas).toEqual([]);
    expect(avisarSiFaltaCrc32((l) => lineas.push(l), null, "v20.0.0")).toBe(true);
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toContain("v20.0.0");
    expect(lineas[0]).toContain("NO se comprueba");
  });
  it("en este runtime de pruebas el CRC32 existe (la suite exige Node >= 22.2)", () => {
    expect(CRC32_DEL_RUNTIME).not.toBeNull();
  });
});
