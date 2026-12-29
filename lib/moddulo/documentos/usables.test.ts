// lib/moddulo/documentos/usables.test.ts
// 1a-2a: la función ÚNICA que decide qué documentos puede leer un proceso (chat, análisis…). Solo la vigente, con «usar» encendido (ausente = encendido) y con texto.
import { describe, expect, it } from "vitest";
import { documentosUsables, esUsable } from "./usables";

const d = (extra: Record<string, unknown> = {}) => ({ id: "x", estado: "vigente", tieneTexto: true, ...extra });

describe("documentosUsables", () => {
  it("una vigente con texto y sin el campo «usar» (documentos anteriores a 1a-2a) SÍ se usa", () => expect(esUsable(d())).toBe(true));
  it("«usar» en true se usa; en false NO", () => {
    expect(esUsable(d({ usar: true }))).toBe(true);
    expect(esUsable(d({ usar: false }))).toBe(false);
  });
  it("anterior y quitado NUNCA entran, aunque tengan «usar» encendido", () => {
    for (const estado of ["anterior", "quitado"]) expect(esUsable(d({ estado, usar: true }))).toBe(false);
  });
  it("un escaneo guardado sin texto (o con el dato ausente) no se puede leer todavía", () => {
    expect(esUsable(d({ tieneTexto: false }))).toBe(false);
    expect(esUsable({ estado: "vigente" })).toBe(false);
  });
  it("un estado desconocido o una lápida («eliminando», de 1a-2b) nunca entra", () => {
    for (const estado of ["eliminando", "", "otro"]) expect(esUsable(d({ estado }))).toBe(false);
  });
  it("filtra una lista conservando el orden y los objetos", () => {
    const a = d({ id: "a" }), b = d({ id: "b", usar: false }), c = d({ id: "c", estado: "quitado" }), e = d({ id: "e", usar: true });
    expect(documentosUsables([a, b, c, e]).map((x) => x.id)).toEqual(["a", "e"]);
    expect(documentosUsables([a])[0]).toBe(a);
    expect(documentosUsables([])).toEqual([]);
  });
});
