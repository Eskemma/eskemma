// 2c-2c (H-V114) — reglas puras: de dónde sale `generadoEn`, qué no toca y qué escribe «volver».
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { camposNuevoM1 } from "@/lib/moddulo/m1Escritura";
import { huellaContenido } from "@/lib/versionado/huella";
import { estadoF2M1, generadoEnDe, vivoF2M1 } from "./artefactosF2";
import { camposDeVolver, contenidoRestaurable, exploracionDespuesDeVolver, marcaRecuperado } from "./restaurarF2";

const CREADO = "2026-11-01T10:00:00.000Z";
const ANTES = "2026-10-30T10:00:00.000Z";
const DESPUES = "2026-11-02T10:00:00.000Z";
const mapa = { P: { code: "P" } };
const exp = (m1: Record<string, unknown>) => ({ linkedSource: { kind: "express", payload: mapa }, m1 }) as never;
const edicion = (en: string) => ({ "P.narrativa": { original: "a", editado: "b", por: "u1", en } });

describe("generadoEnDe", () => {
  it("M1 nuevo: su `creadoEn`", () => expect(generadoEnDe({ creadoEn: CREADO })).toBe(CREADO));
  it("editado a mano después: sigue siendo `creadoEn`", () => expect(generadoEnDe({ creadoEn: CREADO, ediciones: edicion(DESPUES) } as never)).toBe(CREADO));
  it("sin `creadoEn` o ilegible: no se sabe", () => {
    expect(generadoEnDe({})).toBeNull();
    expect(generadoEnDe({ creadoEn: "t" })).toBeNull();
    expect(generadoEnDe(undefined)).toBeNull();
  });
  it("recuperado: SOLO su propio dato, nunca `creadoEn`", () => {
    expect(generadoEnDe({ creadoEn: CREADO, recuperadoDe: { en: CREADO, generadoEn: ANTES } })).toBe(ANTES);
    expect(generadoEnDe({ creadoEn: CREADO, recuperadoDe: { en: CREADO } })).toBeNull();
  });
  it("restaurado antes de este corte: `ediciones` vacía, o una edición anterior a `creadoEn` → no se sabe", () => {
    expect(generadoEnDe({ creadoEn: CREADO, ediciones: {} })).toBeNull();
    expect(generadoEnDe({ creadoEn: CREADO, ediciones: edicion(ANTES) } as never)).toBeNull();
  });
});

describe("no entra en la proyección viva; sí en el contenido", () => {
  const sin = exp({ creadoEn: CREADO });
  const con = exp({ creadoEn: CREADO, recuperadoDe: { versionN: 2, en: DESPUES, generadoEn: ANTES } });
  it("`vivoF2M1` es idéntico con y sin `recuperadoDe`", () => {
    expect(huellaContenido(vivoF2M1(con))).toBe(huellaContenido(vivoF2M1(sin)));
    expect(vivoF2M1(con)).not.toHaveProperty("generadoEn");
    expect(vivoF2M1(con)).not.toHaveProperty("recuperadoDe");
  });
  it("el contenido lleva `generadoEn` y nunca `recuperadoDe`", () => {
    expect(estadoF2M1(sin).contenido).toMatchObject({ generadoEn: CREADO });
    expect(estadoF2M1(con).contenido).toMatchObject({ generadoEn: ANTES });
    expect(estadoF2M1(con).contenido).not.toHaveProperty("recuperadoDe");
  });
  it("la versión «sin M1» no lo lleva", () => {
    expect(estadoF2M1({ m1: { creadoEn: CREADO } } as never).contenido).not.toHaveProperty("generadoEn");
  });
});

describe("lo que escribe «volver»", () => {
  const v = contenidoRestaurable({ kind: "express", mapa, ediciones: {}, generadoEn: ANTES })!;
  const sinFecha = contenidoRestaurable({ kind: "express", mapa, ediciones: {} })!;
  it("lee la fecha de la versión y descarta una ilegible", () => {
    expect(v.generadoEn).toBe(ANTES);
    expect(sinFecha).not.toHaveProperty("generadoEn");
    expect(contenidoRestaurable({ kind: "express", mapa, generadoEn: "ayer" })).not.toHaveProperty("generadoEn");
  });
  it("la marca no lleva claves vacías", () => {
    expect(marcaRecuperado(v, { versionN: 3 }, "AHORA")).toEqual({ versionN: 3, en: "AHORA", generadoEn: ANTES });
    for (const versionN of [null, 0, 1.5]) expect(marcaRecuperado(sinFecha, { versionN }, "AHORA")).toEqual({ en: "AHORA" });
  });
  it("va en el mismo update y en la exploración resultante", () => {
    const campos = camposDeVolver(v, "p1", { borrar: "__DELETE__", ahora: "AHORA" }, null, { versionN: 3 });
    expect(campos["phases.exploracion.m1.recuperadoDe"]).toEqual({ versionN: 3, en: "AHORA", generadoEn: ANTES });
    const d = exploracionDespuesDeVolver({ m1: { recuperadoDe: { en: "x", generadoEn: CREADO } } } as never, sinFecha, "p1", "AHORA", null, { versionN: 1 });
    expect(d.m1).toMatchObject({ recuperadoDe: { versionN: 1, en: "AHORA" } });
    expect((d.m1 as { recuperadoDe: object }).recuperadoDe).not.toHaveProperty("generadoEn"); // no arrastra la anterior
  });
  it("un M1 nuevo reemplaza `m1` entero, así que borra la marca", () => {
    expect(camposNuevoM1({ serverTimestamp: () => "TS", delete: () => "D" } as never)["phases.exploracion.m1"]).toEqual({ creadoEn: "TS" });
  });
  it("la pantalla pasa `recuperadoDe` al pie", () => {
    expect(readFileSync("app/moddulo/proyecto/[projectId]/exploracion/page.tsx", "utf8")).toContain("recuperadoDe: m1.datos?.recuperadoDe,");
  });
});
