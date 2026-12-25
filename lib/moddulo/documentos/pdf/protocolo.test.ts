// lib/moddulo/documentos/pdf/protocolo.test.ts — todo lo que sale del hijo es dato NO confiable.
import { describe, expect, it } from "vitest";
import { parsearLineaHijo, validarResultado } from "./protocolo";

const cfg = { capacidad: 100 };
const ok = { ok: true, estado: "listo", texto: "hola", paginas: 2, avisos: [] };
const linea = (o: unknown) => JSON.stringify(o);

describe("parsearLineaHijo: lo válido", () => {
  it("listo, no_disponible, fallo de memoria y resultados", () => {
    expect(parsearLineaHijo(linea({ t: "listo" }), cfg)).toEqual({ tipo: "listo" });
    expect(parsearLineaHijo(linea({ t: "no_disponible" }), cfg)).toEqual({ tipo: "no_disponible" });
    expect(parsearLineaHijo(linea({ t: "fallo", clase: "memoria" }), cfg)).toEqual({ tipo: "fallo_memoria" });
    expect(parsearLineaHijo(linea({ t: "resultado", r: ok }), cfg)).toEqual({ tipo: "resultado", r: ok });
    expect(parsearLineaHijo(linea({ t: "resultado", r: { ok: false, motivo: "protegido" } }), cfg)).toEqual({ tipo: "resultado", r: { ok: false, motivo: "protegido" } });
    expect(parsearLineaHijo(linea({ t: "resultado", r: { ok: true, estado: "escaneo_pendiente", texto: "", paginas: 3, avisos: [] } }), cfg)).toMatchObject({ tipo: "resultado" });
  });
  it("un aviso de páginas sin texto con una cantidad coherente", () => {
    const r = { ...ok, paginas: 3, avisos: [{ codigo: "paginas_sin_texto", cantidad: 2 }] };
    expect(parsearLineaHijo(linea({ t: "resultado", r }), cfg)).toEqual({ tipo: "resultado", r });
  });
});

describe("parsearLineaHijo: lo inválido NUNCA se acepta", () => {
  const malos: [string, string][] = [
    ["no es JSON", "esto no es json"],
    ["vacía", ""],
    ["un arreglo", "[]"],
    ["un número", "42"],
    ["null", "null"],
    ["sin tipo", linea({ x: 1 })],
    ["tipo desconocido", linea({ t: "hola" })],
    ["tipo no texto", linea({ t: 1 })],
    ["listo con claves de más", linea({ t: "listo", extra: 1 })],
    ["fallo con otra clase", linea({ t: "fallo", clase: "otra" })],
    ["resultado sin cuerpo", linea({ t: "resultado" })],
    ["resultado con claves de más", linea({ t: "resultado", r: ok, extra: 1 })],
  ];
  for (const [n, l] of malos) it(n, () => expect(parsearLineaHijo(l, cfg)).toBeNull());
  it("__proto__ como tipo no abre nada", () => expect(parsearLineaHijo('{"t":"__proto__"}', cfg)).toBeNull());
});

describe("validarResultado: forma y tamaños", () => {
  it("texto más largo que la capacidad", () => expect(validarResultado({ ...ok, texto: "x".repeat(101) }, cfg)).toBeNull());
  it("texto que no es texto", () => expect(validarResultado({ ...ok, texto: 42 }, cfg)).toBeNull());
  it("estado desconocido", () => expect(validarResultado({ ...ok, estado: "otro" }, cfg)).toBeNull());
  it("páginas negativas, decimales o enormes", () => {
    for (const p of [-1, 1.5, Number.MAX_SAFE_INTEGER + 2, "3", null]) expect(validarResultado({ ...ok, paginas: p }, cfg)).toBeNull();
  });
  it("motivo de rechazo desconocido (solo valen los de dominio)", () => {
    expect(validarResultado({ ok: false, motivo: "pdf_excede_limites" }, cfg)).toBeNull();
    expect(validarResultado({ ok: false, motivo: "inventado" }, cfg)).toBeNull();
    expect(validarResultado({ ok: false, motivo: "tope_caracteres", extra: 1 }, cfg)).toBeNull();
  });
  it("aviso desconocido o con más páginas sin texto que páginas", () => {
    expect(validarResultado({ ...ok, avisos: [{ codigo: "otro", cantidad: 1 }] }, cfg)).toBeNull();
    expect(validarResultado({ ...ok, avisos: [{ codigo: "paginas_sin_texto", cantidad: 3 }] }, cfg)).toBeNull();
    expect(validarResultado({ ...ok, avisos: [{ codigo: "paginas_sin_texto", cantidad: 1 }, { codigo: "paginas_sin_texto", cantidad: 1 }] }, cfg)).toBeNull();
  });
  it("un escaneo con texto o con avisos es incoherente", () => {
    expect(validarResultado({ ok: true, estado: "escaneo_pendiente", texto: "x", paginas: 1, avisos: [] }, cfg)).toBeNull();
  });
  it("devuelve una COPIA con solo los campos conocidos (no pasa lo que el hijo agregue)", () => {
    const r = validarResultado({ ...ok, avisos: [{ codigo: "paginas_sin_texto", cantidad: 1, extra: "x" }] }, cfg);
    expect(r).toEqual({ ...ok, avisos: [{ codigo: "paginas_sin_texto", cantidad: 1 }] });
  });
});
