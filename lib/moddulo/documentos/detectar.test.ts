// lib/moddulo/documentos/detectar.test.ts
// La detección es por CONTENIDO: la extensión y el tipo MIME del cliente no cuentan (la función ni los recibe).
import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { detectar } from "./detectar";
import { crearZip } from "./__tests__/fixtures/zipPrueba";
import { docx, p, xlsx, fila, celda, CT } from "./__tests__/fixtures/ooxmlPrueba";

const tipoDe = (b: Buffer) => {
  const d = detectar(b);
  return d.ok ? d.tipo : d.motivo;
};
const ole = Buffer.from("D0CF11E0A1B11AE1", "hex");

describe("detectar", () => {
  it("PDF por su firma al inicio (hasta 16 bytes de margen) y con versión; una mención de «%PDF-» más adelante o sin versión NO es PDF", () => {
    expect(tipoDe(Buffer.from("%PDF-1.7\n..."))).toBe("pdf");
    expect(tipoDe(Buffer.concat([Buffer.alloc(10, 32), Buffer.from("%PDF-1.4")]))).toBe("pdf");
    expect(tipoDe(Buffer.concat([Buffer.alloc(500, 32), Buffer.from("%PDF-1.4")]))).toBe("texto");
    expect(tipoDe(Buffer.from("Este texto explica que el formato %PDF-1.7 se describe aquí"))).toBe("texto");
    expect(tipoDe(Buffer.from("%PDF- es la firma de un PDF"))).toBe("texto");
    expect(tipoDe(Buffer.concat([Buffer.alloc(2000, 32), Buffer.from("%PDF-1.4")]))).toBe("texto");
  });
  it("DOCX y XLSX por su estructura interna, no por el nombre", () => {
    expect(tipoDe(docx(p("hola")))).toBe("docx");
    expect(tipoDe(xlsx([{ nombre: "H", filas: fila(1, celda("A1", "1")) }]))).toBe("xlsx");
  });
  it("un ZIP común, uno sin [Content_Types].xml y uno corrupto NO son documentos", () => {
    expect(tipoDe(crearZip([{ nombre: "hola.txt", datos: Buffer.from("hola") }]).buf)).toBe("formato_no_admitido");
    expect(tipoDe(crearZip([{ nombre: "word/document.xml", datos: Buffer.from("<a/>") }]).buf)).toBe("formato_no_admitido");
    expect(tipoDe(Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), randomBytes(100)]))).toBe("zip_danado");
  });
  it("un ZIP con [Content_Types].xml pero sin cuerpo de Word ni libro de Excel no es documento", () => {
    expect(tipoDe(crearZip([{ nombre: "[Content_Types].xml", datos: Buffer.from(CT) }, { nombre: "ppt/presentation.xml", datos: Buffer.from("<a/>") }]).buf)).toBe("formato_no_admitido");
  });
  it(".doc y .xls antiguos (contenedor OLE) y Office protegido con contraseña", () => {
    expect(tipoDe(Buffer.concat([ole, randomBytes(4000)]))).toBe("formato_antiguo");
    expect(tipoDe(Buffer.concat([ole, randomBytes(3000), Buffer.from("EncryptedPackage", "utf16le"), randomBytes(3000)]))).toBe("protegido");
  });
  it("vacío y demasiado grande", () => {
    expect(tipoDe(Buffer.alloc(0))).toBe("vacio");
    expect(tipoDe(Buffer.alloc(50 * 1024 * 1024 + 1, 97))).toBe("tope_bytes");
  });
  it("texto: UTF-8, BOM UTF-8, UTF-16 LE y BE con BOM (CSV de Excel) y Windows-1252", () => {
    const csv = "nombre;año\nJosé;2024\n";
    const casos: Array<[Buffer, string, number]> = [
      [Buffer.from(csv, "utf8"), "utf-8", 0],
      [Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(csv, "utf8")]), "utf-8", 3],
      [Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(csv, "utf16le")]), "utf-16le", 2],
      [Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(csv, "utf16le").swap16()]), "utf-16be", 2],
      [Buffer.from(csv, "latin1"), "windows-1252", 0],
    ];
    for (const [b, cod, saltar] of casos) {
      const d = detectar(b);
      expect(d.ok && d.tipo === "texto" ? [d.texto?.codificacion, d.texto?.saltar] : d).toEqual([cod, saltar]);
    }
  });
  it("texto UTF-8 de más de 1 MiB con una «ñ» a caballo del corte: se detecta como UTF-8 (no cae a windows-1252)", () => {
    const corte = 1 << 20;
    const b = Buffer.concat([Buffer.alloc(corte - 1, 97), Buffer.from("ñ", "utf8"), Buffer.alloc(100, 98)]);
    expect(b[corte - 1]).toBe(0xc3); // la primera mitad de la letra es el último byte de la muestra
    const d = detectar(b);
    expect(d.ok && d.tipo === "texto" ? d.texto?.codificacion : d).toBe("utf-8");
    expect(new TextDecoder("utf-8", { fatal: true }).decode(b).includes("ñ")).toBe(true);
  });
  it("un fallo REAL de UTF-8 (byte suelto) sigue yendo a windows-1252, también en archivos de más de 1 MiB y con la letra truncada al final", () => {
    const grande = Buffer.concat([Buffer.alloc(1000, 97), Buffer.from([0xe9]), Buffer.alloc((1 << 20) + 10, 98)]); // el byte inválido cae dentro de la muestra (el resto del archivo no se revisa aquí)
    const d = detectar(grande);
    expect(d.ok && d.tipo === "texto" ? d.texto?.codificacion : d).toBe("windows-1252");
    const dentro = Buffer.concat([Buffer.alloc(1000, 97), Buffer.from([0xe9]), Buffer.alloc(10, 98)]);
    const d2 = detectar(dentro);
    expect(d2.ok && d2.tipo === "texto" ? d2.texto?.codificacion : d2).toBe("windows-1252");
    const truncada = Buffer.concat([Buffer.alloc(1000, 97), Buffer.from([0xc3])]);
    const d3 = detectar(truncada);
    expect(d3.ok && d3.tipo === "texto" ? d3.texto?.codificacion : d3).toBe("windows-1252");
  });
  it("binario con bytes nulos o muy lleno de bytes de control no es texto", () => {
    expect(tipoDe(Buffer.concat([Buffer.from("texto"), Buffer.from([0, 1, 2, 0, 0, 255, 254]), randomBytes(500)]))).toBe("formato_no_admitido");
    expect(tipoDe(Buffer.from(Array.from({ length: 2000 }, (_, i) => (i % 3 === 0 ? 2 : 255))))).toBe("formato_no_admitido");
  });
  it("un PDF con nombre de .docx se detecta como PDF y un DOCX con nombre de .pdf como DOCX (la función solo ve los bytes)", () => {
    expect(tipoDe(Buffer.from("%PDF-1.4 contenido"))).toBe("pdf");
    expect(tipoDe(docx(p("x")))).toBe("docx");
  });
});
