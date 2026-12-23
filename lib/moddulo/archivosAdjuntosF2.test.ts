// lib/moddulo/archivosAdjuntosF2.test.ts
// H-V154: huella del extracto y filtro de entradas nuevas (puro, sin Firestore ni modelo).
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  RECORTE_EXTRACTO_F2,
  construirEntradasAdjuntosF2,
  entradasNuevasAdjuntosF2,
  huellaDeExtracto,
  recortarExtracto,
} from "./archivosAdjuntosF2";

const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");
const adj = (nombre: string) => ({ nombre, url: `https://x/${nombre}`, tipo: "text/plain" });

describe("huellaDeExtracto", () => {
  it("es el sha-256 del extracto exacto", () => {
    expect(huellaDeExtracto("hola")).toBe(sha("hola"));
  });
  it("un extracto vacío o de solo espacios no tiene huella (nunca se deduplica)", () => {
    expect(huellaDeExtracto("")).toBeNull();
    expect(huellaDeExtracto("  \n\t ")).toBeNull();
  });
});

describe("construirEntradasAdjuntosF2", () => {
  it("recorta a 4 000 caracteres y calcula la huella SOBRE ese recorte", () => {
    const largo = "a".repeat(RECORTE_EXTRACTO_F2) + "b".repeat(500);
    const [e] = construirEntradasAdjuntosF2([adj("a.txt")], [largo], "2026-12-23T00:00:00.000Z");
    expect(e.textoExtraido).toBe("a".repeat(RECORTE_EXTRACTO_F2));
    expect(e.huella).toBe(sha("a".repeat(RECORTE_EXTRACTO_F2)));
    expect(e).toMatchObject({ nombre: "a.txt", url: "https://x/a.txt", tipo: "text/plain", cargadoEn: "2026-12-23T00:00:00.000Z" });
  });
  it("sin texto: la clave `huella` se OMITE (Firestore rechaza `undefined`) y el extracto queda vacío", () => {
    const [e] = construirEntradasAdjuntosF2([adj("a.png")], [""], "t");
    expect("huella" in e).toBe(false);
    expect(e.textoExtraido).toBe("");
  });
  it("recortarExtracto es el mismo recorte que usa la huella", () => {
    expect(recortarExtracto("x".repeat(5000))).toHaveLength(RECORTE_EXTRACTO_F2);
  });
});

describe("entradasNuevasAdjuntosF2", () => {
  const cand = (nombre: string, texto: string, ahora = "t2") => construirEntradasAdjuntosF2([adj(nombre)], [texto], ahora)[0];

  it("un reintento del mismo archivo (otra url y otra fecha) no se agrega", () => {
    const primera = cand("a.txt", "contenido A", "t1");
    const reintento = { ...cand("a.txt", "contenido A", "t2"), url: "https://x/otra-subida" };
    expect(entradasNuevasAdjuntosF2([primera], [reintento])).toEqual([]);
  });
  it("el MISMO contenido con otro nombre tampoco (la identidad es el contenido)", () => {
    expect(entradasNuevasAdjuntosF2([cand("a.txt", "igual")], [cand("copia.txt", "igual")])).toEqual([]);
  });
  it("un archivo distinto sí se agrega", () => {
    const nuevas = entradasNuevasAdjuntosF2([cand("a.txt", "A")], [cand("b.txt", "B")]);
    expect(nuevas.map((n) => n.nombre)).toEqual(["b.txt"]);
  });
  it("el mismo archivo dos veces en UN envío se agrega una sola vez", () => {
    const nuevas = entradasNuevasAdjuntosF2([], [cand("a.txt", "A"), cand("a.txt", "A")]);
    expect(nuevas).toHaveLength(1);
  });
  it("una entrada anterior a H-V154 (sin huella) se compara por su `textoExtraido`, que ya era el mismo recorte", () => {
    const vieja = { nombre: "a.txt", url: "u", tipo: "t", cargadoEn: "t0", textoExtraido: "contenido A" };
    expect(entradasNuevasAdjuntosF2([vieja], [cand("a.txt", "contenido A")])).toEqual([]);
    expect(entradasNuevasAdjuntosF2([vieja], [cand("a.txt", "contenido B")])).toHaveLength(1);
  });
  it("las candidatas sin huella (sin texto) se agregan siempre y no bloquean a las demás", () => {
    const sinTexto = construirEntradasAdjuntosF2([adj("a.png")], [""], "t")[0];
    const nuevas = entradasNuevasAdjuntosF2([sinTexto], [sinTexto, cand("b.txt", "B")]);
    expect(nuevas.map((n) => n.nombre)).toEqual(["a.png", "b.txt"]);
  });
});
