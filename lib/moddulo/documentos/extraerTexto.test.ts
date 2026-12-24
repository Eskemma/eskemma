// lib/moddulo/documentos/extraerTexto.test.ts
import { describe, expect, it } from "vitest";
import { CAPACIDAD_CARACTERES, TEXTO_BYTES_MAX } from "./constantes";
import { detectar } from "./detectar";
import { extraerTexto } from "./extraerTexto";

const leer = (b: Buffer, op = {}) => {
  const d = detectar(b);
  if (!d.ok || d.tipo !== "texto") throw new Error("no es texto");
  return extraerTexto(b, d.texto!, op);
};

describe("extraerTexto", () => {
  it("TXT en UTF-8 con acentos", () => expect(leer(Buffer.from("Año 2026: educación"))).toEqual({ ok: true, texto: "Año 2026: educación", avisos: [] }));
  it("salta la marca de orden de bytes UTF-8", () => {
    const r = leer(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("hola")]));
    expect(r).toMatchObject({ ok: true, texto: "hola" });
  });
  it("el resultado nunca empieza con la marca de orden de bytes (U+FEFF), en ninguna codificación", () => {
    const u8 = leer(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("hola")]));
    const u16 = leer(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("hola", "utf16le")]));
    for (const r of [u8, u16]) expect(r.ok && r.texto.charCodeAt(0)).not.toBe(0xfeff);
    // «saltar» y el decodificador (que también quita la marca por sí solo) coinciden: la ingesta no depende de uno solo.
    expect(new TextDecoder("utf-8").decode(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("x")]))).toBe("x");
  });
  it("UTF-16 LE y BE (con su marca) se decodifican", () => {
    const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("niño", "utf16le")]);
    expect(leer(le)).toMatchObject({ texto: "niño" });
    const be = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from("niño", "utf16le").swap16()]);
    expect(leer(be)).toMatchObject({ texto: "niño" });
  });
  it("windows-1252 (un CSV de Excel en español) se decodifica con sus acentos", () => {
    expect(leer(Buffer.from("a;ñ;é\n1;2;3", "latin1"))).toMatchObject({ texto: "a;ñ;é\n1;2;3" });
  });
  it("CSV: se conserva tal cual (comas, saltos), con los saltos de línea normalizados", () => {
    expect(leer(Buffer.from("a,b\r\n1,2\r\n"))).toMatchObject({ texto: "a,b\n1,2" });
  });
  it("sin caracteres de control raros pero conservando tabulaciones y saltos", () => {
    expect(leer(Buffer.from("a\tb\u0001\u0002\nc\u0007"))).toMatchObject({ texto: "a\tb\nc" });
  });
  it("vacío o solo espacios → sin_texto", () => {
    expect(leer(Buffer.from("   \n\t "))).toEqual({ ok: false, motivo: "sin_texto" });
    expect(leer(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf])]).length ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("  ")]) : Buffer.alloc(0))).toEqual({ ok: false, motivo: "sin_texto" });
  });
  it("tres tamaños: justo en la capacidad pasa, uno más → tope_caracteres, y más bytes que TEXTO_BYTES_MAX se rechaza ANTES de decodificar", () => {
    const justo = Buffer.alloc(CAPACIDAD_CARACTERES, "a");
    expect(leer(justo)).toMatchObject({ ok: true });
    expect(leer(Buffer.alloc(CAPACIDAD_CARACTERES + 1, "a"))).toEqual({ ok: false, motivo: "tope_caracteres" });
    // Más bytes que TEXTO_BYTES_MAX: no se decodifica (se comprueba con un decodificador que fallaría si se usara).
    const enorme = Buffer.alloc(TEXTO_BYTES_MAX + 1, "a");
    const real = globalThis.TextDecoder;
    let usado = false;
    globalThis.TextDecoder = class extends real {
      constructor(...a: ConstructorParameters<typeof real>) {
        super(...a);
        usado = true;
      }
    } as typeof real;
    try {
      expect(extraerTexto(enorme, { codificacion: "utf-8", saltar: 0 })).toEqual({ ok: false, motivo: "tope_caracteres" });
    } finally {
      globalThis.TextDecoder = real;
    }
    expect(usado).toBe(false);
  });
  it("el tope de bytes es TEXTO_BYTES_MAX = 4 × la capacidad (derivado, no un número suelto)", () => expect(TEXTO_BYTES_MAX).toBe(4 * CAPACIDAD_CARACTERES));
  it("acepta capacidad y tope de bytes inyectados", () => {
    expect(leer(Buffer.from("abcdef"), { capacidad: 5 })).toEqual({ ok: false, motivo: "tope_caracteres" });
    expect(leer(Buffer.from("abcdef"), { bytesMax: 5 })).toEqual({ ok: false, motivo: "tope_caracteres" });
  });
});
