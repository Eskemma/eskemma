// lib/moddulo/documentos/freno.test.ts — reglas PURAS del freno por persona (H-V170): ventana, golpes, qué cuenta y cómo se enmascara un id.
import { describe, expect, it } from "vitest";
import { FRENO_PDF_GOLPES, FRENO_PDF_VENTANA_MS } from "./constantes";
import { causaCuentaParaFreno, conGolpe, enmascarar, estadoFreno, leerMarcasFreno, marcasVigentes, segundosParaReintentar } from "./freno";

const H = 60 * 60_000;
const T = Date.UTC(2026, 11, 25, 12, 0, 0);

describe("constantes aprobadas", () => {
  it("3 golpes en 24 horas", () => {
    expect(FRENO_PDF_GOLPES).toBe(3);
    expect(FRENO_PDF_VENTANA_MS).toBe(24 * H);
  });
});
describe("estadoFreno: 3 golpes dentro de la ventana bloquean hasta que el más viejo salga", () => {
  it("sin marcas, con 1 o con 2 golpes: NO bloquea", () => {
    expect(estadoFreno([], T)).toEqual({ bloqueado: false });
    expect(estadoFreno([T - H], T)).toEqual({ bloqueado: false });
    expect(estadoFreno([T - 2 * H, T - H], T)).toEqual({ bloqueado: false });
  });
  it("con 3 golpes vigentes bloquea, y se libera cuando el MÁS VIEJO cumple 24 h", () => {
    const e = estadoFreno([T - 3 * H, T - 2 * H, T - H], T);
    expect(e).toEqual({ bloqueado: true, liberaEnMs: 21 * H });
    // Pasadas esas 21 h el más viejo sale de la ventana y ya no bloquea (quedan 2 vigentes).
    expect(estadoFreno([T - 3 * H, T - 2 * H, T - H], T + 21 * H + 1)).toEqual({ bloqueado: false });
    expect(estadoFreno([T - 3 * H, T - 2 * H, T - H], T + 21 * H - 1)).toMatchObject({ bloqueado: true });
  });
  it("borde exacto: una marca de hace EXACTAMENTE 24 h ya no cuenta; de hace 24 h menos 1 ms sí", () => {
    expect(estadoFreno([T - 24 * H, T - H, T - 1000], T)).toEqual({ bloqueado: false });
    expect(estadoFreno([T - 24 * H + 1, T - H, T - 1000], T)).toMatchObject({ bloqueado: true });
  });
  it("las marcas viejas no cuentan aunque haya muchas", () => {
    expect(estadoFreno([T - 30 * H, T - 31 * H, T - 40 * H, T - 50 * H], T)).toEqual({ bloqueado: false });
  });
  it("datos dañados (no arreglo, texto, NaN, null) se ignoran sin lanzar", () => {
    for (const x of [undefined, null, "x", 5, {}, [null, "a", Number.NaN, Infinity]]) expect(estadoFreno(x, T)).toEqual({ bloqueado: false });
  });
  it("el orden de las marcas no importa", () => {
    expect(estadoFreno([T - H, T - 3 * H, T - 2 * H], T)).toEqual({ bloqueado: true, liberaEnMs: 21 * H });
  });
});
describe("conGolpe / marcasVigentes: solo las últimas 3 y dentro de la ventana", () => {
  it("añade la marca de ahora y descarta las vencidas", () => {
    expect(conGolpe([T - 30 * H, T - H], T)).toEqual([T - H, T]);
    expect(conGolpe(undefined, T)).toEqual([T]);
  });
  it("nunca guarda más de 3 (las más nuevas)", () => {
    const r = conGolpe([T - 4 * H, T - 3 * H, T - 2 * H], T);
    expect(r).toEqual([T - 3 * H, T - 2 * H, T]);
    expect(conGolpe(r, T + 1000)).toHaveLength(3);
    expect(marcasVigentes([1, 2, 3, 4, 5].map((n) => T - n * 1000), T)).toHaveLength(3);
  });
});
describe("solo cuentan tiempo, memoria y salida (nunca «otro» ni lo demás)", () => {
  it("causaCuentaParaFreno", () => {
    for (const c of ["tiempo", "memoria", "salida"]) expect(causaCuentaParaFreno(c)).toBe(true);
    for (const c of ["otro", "", "protegido", "pdf_danado", "TIEMPO"]) expect(causaCuentaParaFreno(c)).toBe(false);
  });
});
describe("Retry-After y enmascarado", () => {
  it("al menos 1 segundo y redondeo hacia arriba", () => {
    expect(segundosParaReintentar(0)).toBe(1);
    expect(segundosParaReintentar(1)).toBe(1);
    expect(segundosParaReintentar(1001)).toBe(2);
    expect(segundosParaReintentar(21 * H)).toBe(21 * 3600);
  });
  it("un id se muestra con 2 + 2 caracteres y nunca completo", () => {
    expect(enmascarar("abcdef123456")).toBe("ab…56");
    expect(enmascarar("abcdef")).toBe("ab…ef");
    expect(enmascarar("abc")).toBe("…");
    expect(enmascarar("")).toBe("…");
    expect(enmascarar("abcdef123456")).not.toContain("cdef12");
  });
});
describe("leerMarcasFreno", () => {
  const db = (existe: boolean, data: unknown) => ({ collection: (n: string) => ({ doc: (id: string) => ({ get: async () => ({ exists: existe, data: () => data, _ruta: `${n}/${id}` }) }) }) });
  it("lee el arreglo y descarta lo que no es un número", async () => {
    expect(await leerMarcasFreno(db(true, { golpes: [1, "x", 3, null] }), "u")).toEqual([1, 3]);
    expect(await leerMarcasFreno(db(false, undefined), "u")).toEqual([]);
    expect(await leerMarcasFreno(db(true, { golpes: "x" }), "u")).toEqual([]);
  });
  it("usa la colección documentosFreno y el uid como id del documento", async () => {
    const vistos: string[] = [];
    await leerMarcasFreno({ collection: (n: string) => ({ doc: (id: string) => (vistos.push(`${n}/${id}`), { get: async () => ({ exists: false, data: () => undefined }) }) }) }, "uid-sintetico");
    expect(vistos).toEqual(["documentosFreno/uid-sintetico"]);
  });
});
