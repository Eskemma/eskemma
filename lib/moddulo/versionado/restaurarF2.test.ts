// C4c-1 — piezas puras de «volver» del análisis de la Fase 2 (restaurarF2.ts). Sin Firestore.

import { describe, expect, it } from "vitest";
import { mapaM1, huellaDe } from "@/lib/moddulo/__tests__/fixtures/m1Siembra";
import { mapaConTexto } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";
import { huellaContenido } from "@/lib/versionado/huella";
import {
  TEXTO_APROBACIONES_SIN_BORRADOR, TEXTO_EXITO_COPIA_CON_FECHA, TEXTO_EXITO_COPIA_SIN_FECHA, TEXTO_PREGUNTA_COPIA, TEXTO_REPORTE_F2,
  camposDeVolver, contenidoRestaurable, decidirOrigenF2, detalleDeVolverF2, elegirCopiaCandidata, esSinCambiosF2, exploracionDespuesDeVolver,
  extrasHuellaVolverF2, fechaDeLaCopia, lineasDeVolverF2, linkedSourceDesdeVersion, type ContenidoVersionF2,
} from "./restaurarF2";
import { detalleEnTexto } from "./textosHistorial";

const M = mapaM1() as unknown as Record<string, unknown>;
const expressV: ContenidoVersionF2 = { kind: "express", mapa: M, ediciones: {} };
const t22V = (sourceId = "pest1"): ContenidoVersionF2 => ({
  kind: "T22", mapa: M, ediciones: {},
  origen: { componente: "centinela", sourceId, sourceAnalysisId: "a1", huellaFuente: { v: 2, h: "hf" }, aprobacionOrigen: { confianza: 30 } },
});

describe("contenidoRestaurable", () => {
  it("express y T22 con mapa → restaurables; el resto → null", () => {
    expect(contenidoRestaurable({ kind: "express", mapa: M, ediciones: {} })).toMatchObject({ kind: "express" });
    expect(contenidoRestaurable({ kind: "T22", mapa: M, ediciones: {}, origen: { sourceId: "x" } })).toMatchObject({ kind: "T22", origen: { sourceId: "x" } });
    for (const mal of [null, undefined, "x", [], { kind: null, mapa: null, ediciones: {} }, { kind: "express", mapa: null }, { kind: "express", mapa: {} }, { kind: "otro", mapa: M }, { kind: "T22", mapa: [1] }]) {
      expect(contenidoRestaurable(mal)).toBeNull();
    }
  });
  it("`ediciones` ausente o malformado → {}", () => {
    expect(contenidoRestaurable({ kind: "express", mapa: M, ediciones: "x" })!.ediciones).toEqual({});
  });
});

describe("matriz de origen", () => {
  const T22_ACTUAL = { kind: "T22", sourceId: "pest1" };
  const filas: Array<[string, ContenidoVersionF2, unknown, string | null]> = [
    ["T22 con origen → mismo sourceId", t22V(), T22_ACTUAL, null],
    ["T22 con origen → otro sourceId", t22V(), { kind: "T22", sourceId: "otro" }, "origen_distinto"],
    ["T22 sin origen → T22 igual", { kind: "T22", mapa: M, ediciones: {} }, T22_ACTUAL, "sin_origen"],
    ["T22 sin origen → Express", { kind: "T22", mapa: M, ediciones: {} }, { kind: "express" }, "sin_origen"],
    ["T22 sin origen → ausente", { kind: "T22", mapa: M, ediciones: {} }, undefined, "sin_origen"],
    ["T22 con origen sin sourceId → sin_origen", { kind: "T22", mapa: M, ediciones: {}, origen: { componente: "centinela" } }, T22_ACTUAL, "sin_origen"],
    ["T22 → Express", t22V(), { kind: "express", sourceId: "p1" }, "pestel_vs_express"],
    ["T22 → ausente", t22V(), undefined, "sin_vinculo"],
    ["T22 → vínculo de otro tipo", t22V(), { kind: "T10", sourceId: "x" }, "pestel_vs_express"],
    ["Express → Express", expressV, { kind: "express" }, null],
    ["Express → ausente", expressV, undefined, null],
    ["Express → T22", expressV, T22_ACTUAL, "express_vs_pestel"],
    ["Express → vínculo de otro tipo", expressV, { kind: "T10" }, "express_vs_pestel"],
  ];
  it.each(filas)("%s", (_n, v, actual, esperado) => {
    expect(decidirOrigenF2(v, actual as never)).toBe(esperado);
  });
  it("no consulta nada externo: solo recibe el vínculo vigente (el módulo no importa Firestore ni PESTEL)", async () => {
    const { readFileSync } = await import("node:fs");
    const fuente = readFileSync(new URL("./restaurarF2.ts", import.meta.url), "utf8");
    // (los comentarios nombran PESTEL para explicar la regla; lo que se prohíbe es IMPORTAR Firestore/modelo o abrir colecciones)
    expect(fuente).not.toMatch(/^import .*(firebase|anthropic|lib\/ai)/m);
    expect(fuente).not.toMatch(/\.collection\(|\.doc\(|tx\.get/);
  });
});

describe("linkedSourceDesdeVersion", () => {
  it("Express: forma EXACTA de generate-m1-express (kind, componente, sourceId=projectId, payload)", () => {
    expect(linkedSourceDesdeVersion(expressV, "p9")).toEqual({ kind: "express", componente: "moddulo", sourceId: "p9", payload: M });
  });
  it("T22: forma de import-pestel (kind, componente, sourceId, sourceAnalysisId, payload, huellaFuente, aprobacionOrigen)", () => {
    expect(linkedSourceDesdeVersion(t22V(), "p9")).toEqual({
      kind: "T22", componente: "centinela", sourceId: "pest1", sourceAnalysisId: "a1", payload: M, huellaFuente: { v: 2, h: "hf" }, aprobacionOrigen: { confianza: 30 },
    });
  });
  it("T22 sin `sourceAnalysisId`/huella/nota: se omiten (nunca `undefined`)", () => {
    const ls = linkedSourceDesdeVersion({ kind: "T22", mapa: M, ediciones: {}, origen: { componente: "centinela", sourceId: "pest1" } }, "p9");
    expect(Object.keys(ls).sort()).toEqual(["componente", "kind", "payload", "sourceId"]);
  });
});

describe("camposDeVolver / exploracionDespuesDeVolver", () => {
  const fv = { borrar: "__DELETE__", ahora: "AHORA" };
  it("sin copia: borra aprobación, reapertura, generación y borrador; aprobaciones {}; NO toca dvs ni finalizacion ni fuentes", () => {
    const c = camposDeVolver(expressV, "p1", fv, null);
    expect(c).toMatchObject({
      "phases.exploracion.m1.aprobacion": "__DELETE__",
      "phases.exploracion.m1.reabiertoEn": "__DELETE__",
      "phases.exploracion.m1.reabiertoPor": "__DELETE__",
      "phases.exploracion.m1.generacion": "__DELETE__",
      "phases.exploracion.draftDVS": "__DELETE__",
      "phases.exploracion.motorAprobaciones": {},
      "phases.exploracion.m1.creadoEn": "AHORA",
      "phases.exploracion.m1.ediciones": {},
    });
    for (const k of Object.keys(c)) {
      expect(k).not.toMatch(/\.dvs$|finalizacion|fuentesConsultadas|xpctoSnapshotAtGeneration/);
    }
  });
  it("con copia: borrador, aprobaciones y generación salen de ella", () => {
    const c = camposDeVolver(expressV, "p1", fv, { draftDVS: { a: 1 }, motorAprobaciones: { M2: true }, m1Huella: "h" });
    expect(c["phases.exploracion.draftDVS"]).toEqual({ a: 1 });
    expect(c["phases.exploracion.motorAprobaciones"]).toEqual({ M2: true });
    expect(c["phases.exploracion.m1.generacion"]).toEqual({ huella: "h", en: "AHORA" });
  });
  it("con copia de `m1Huella` nula: no hay generación", () => {
    const c = camposDeVolver(expressV, "p1", fv, { draftDVS: { a: 1 }, motorAprobaciones: {}, m1Huella: null });
    expect(c["phases.exploracion.m1.generacion"]).toBe("__DELETE__");
  });
  it("`exploracionDespuesDeVolver` conserva dvs y m1.finalizacion y deja el M1 sin aprobar", () => {
    const exp = { dvs: { f: 1 }, fuentesConsultadas: [1], draftDVS: { x: 1 }, motorAprobaciones: { M2: true }, linkedSource: { kind: "T22", sourceId: "z" }, m1: { aprobacion: { huella: "h" }, reabiertoEn: "t", generacion: { huella: "g" }, finalizacion: { huella: "f" }, ediciones: { a: 1 } } };
    const d = exploracionDespuesDeVolver(exp as never, expressV, "p1", "AHORA", null) as Record<string, any>;
    expect(d.dvs).toEqual({ f: 1 });
    expect(d.fuentesConsultadas).toEqual([1]);
    expect(d.draftDVS).toBeUndefined();
    expect(d.motorAprobaciones).toBeUndefined();
    expect(d.m1).toEqual({ finalizacion: { huella: "f" }, creadoEn: "AHORA", ediciones: {} });
    expect(d.linkedSource).toEqual({ kind: "express", componente: "moddulo", sourceId: "p1", payload: M });
  });
});

describe("elegirCopiaCandidata", () => {
  const huellaM = huellaDe(M as never);
  const copia = (id: string, n: number, extra: Record<string, unknown> = {}) => ({
    id, data: { artefacto: "f2Motores", n, contenido: { draftDVS: { id }, motorAprobaciones: { M2: true }, m1Huella: huellaM }, ...extra } as Record<string, unknown>,
  });
  it("elige la de MAYOR n con la misma huella", () => {
    expect(elegirCopiaCandidata([copia("a", 1), copia("c", 3), copia("b", 2)], M)!.versionId).toBe("c");
  });
  it("ignora copias de otra huella, `contenidoOmitido`, sin borrador y de otro artefacto", () => {
    const otra = copia("otra", 9); (otra.data.contenido as Record<string, unknown>).m1Huella = "x";
    const omitida = { id: "om", data: { artefacto: "f2Motores", n: 8, contenidoOmitido: true } as Record<string, unknown> };
    const sinBorrador = copia("sb", 7); (sinBorrador.data.contenido as Record<string, unknown>).draftDVS = null;
    const ajena = copia("aj", 6, { artefacto: "f2M1" });
    expect(elegirCopiaCandidata([otra, omitida, sinBorrador, ajena], M)).toBeNull();
    expect(elegirCopiaCandidata([otra, omitida, sinBorrador, ajena, copia("ok", 1)], M)!.versionId).toBe("ok");
  });
  it("la huella del mapa se RECALCULA: un mapa que difiere en un carácter no empareja", () => {
    expect(elegirCopiaCandidata([copia("a", 1)], mapaConTexto("IA P "))).toBeNull();
    expect(elegirCopiaCandidata([copia("a", 1)], M)).not.toBeNull();
  });
  it("lista vacía → null; `en` ISO (o null si no legible)", () => {
    expect(elegirCopiaCandidata([], M)).toBeNull();
    expect(elegirCopiaCandidata([copia("a", 1, { en: "TS" })], M)!.en).toBeNull();
    expect(elegirCopiaCandidata([copia("a", 1, { en: new Date("2026-11-20T10:00:00.000Z") })], M)!.en).toBe("2026-11-20T10:00:00.000Z");
  });
});

describe("fechaDeLaCopia", () => {
  const huellaM = huellaDe(M as never);
  it("solo si el mapa de la versión vigente es el del borrador y tiene fecha legible", () => {
    const en = new Date("2026-11-01T09:30:00.000Z");
    expect(fechaDeLaCopia({ contenido: { mapa: M }, en }, huellaM)).toBe("2026-11-01T09:30:00.000Z");
    expect(fechaDeLaCopia({ contenido: { mapa: M }, en }, "otra")).toBeNull();
    expect(fechaDeLaCopia({ contenido: { mapa: M }, en: "TS" }, huellaM)).toBeNull();
    expect(fechaDeLaCopia({ contenido: { mapa: M }, en }, null)).toBeNull();
    expect(fechaDeLaCopia(null, huellaM)).toBeNull();
    expect(fechaDeLaCopia({ contenido: {}, en }, huellaM)).toBeNull();
  });
});

describe("huella, sin_cambios y textos", () => {
  const base = { huellaPayload: "h", hayAprobacion: false, borrador: null, motoresAprobados: [] as string[], hayDvs: false, kindActual: "express", sourceIdActual: "p1", ediciones: {}, copiaId: null };
  it("la huella extra cambia con cada cosa que la pregunta muestra; no lleva contenido", () => {
    const h = (o: Record<string, unknown>) => huellaContenido(extrasHuellaVolverF2({ ...base, ...o }));
    const h0 = h({});
    for (const o of [{ huellaPayload: "z" }, { hayAprobacion: true }, { borrador: { a: 1 } }, { motoresAprobados: ["M2"] }, { hayDvs: true }, { kindActual: "T22" }, { sourceIdActual: "x" }, { ediciones: { a: 1 } }, { copiaId: "f2Motores__000001" }]) {
      expect(h(o)).not.toBe(h0);
    }
    expect(JSON.stringify(extrasHuellaVolverF2({ ...base, borrador: { secreto: "SECRETO-X" } }))).not.toContain("SECRETO-X");
    expect(huellaContenido(extrasHuellaVolverF2({ ...base, motoresAprobados: ["M3", "M2"] }))).toBe(huellaContenido(extrasHuellaVolverF2({ ...base, motoresAprobados: ["M2", "M3"] })));
  });
  const sc = { objetivo: "v1", vigente: "v1", deriva: false as boolean | null, hayAprobacion: false, hayBorrador: false, motoresAprobados: [] as string[], recuperarMotores: false };
  it("esSinCambiosF2: solo con todas las condiciones", () => {
    expect(esSinCambiosF2(sc)).toBe(true);
    for (const o of [{ vigente: "v2" }, { vigente: null }, { deriva: true }, { deriva: null }, { hayAprobacion: true }, { hayBorrador: true }, { motoresAprobados: ["M2"] }, { recuperarMotores: true }]) {
      expect(esSinCambiosF2({ ...sc, ...o })).toBe(false);
    }
  });
  it("líneas: cada una solo cuando aplica; el borrador dice «Se guardará una copia»; aprobaciones sin borrador NO", () => {
    const todo = lineasDeVolverF2({ estabaAprobado: true, edicionesCambian: true, hayBorrador: true, motoresAprobadosSinBorrador: [], hayDvs: true });
    expect(todo).toHaveLength(4);
    expect(todo[2]).toContain(TEXTO_PREGUNTA_COPIA);
    expect(todo[3]).toBe(TEXTO_REPORTE_F2);
    expect(lineasDeVolverF2({ estabaAprobado: false, edicionesCambian: false, hayBorrador: false, motoresAprobadosSinBorrador: [], hayDvs: false })).toEqual([]);
    const sinBorrador = lineasDeVolverF2({ estabaAprobado: false, edicionesCambian: false, hayBorrador: false, motoresAprobadosSinBorrador: ["M2"], hayDvs: false });
    expect(sinBorrador).toEqual([TEXTO_APROBACIONES_SIN_BORRADOR]);
    expect(sinBorrador[0]).not.toContain("copia");
  });
  it("textos: sin siglas desconocidas, plantillas del éxito con y sin fecha, sin variante «sin copia posible»", () => {
    expect(TEXTO_EXITO_COPIA_CON_FECHA).toContain("{fechaCopia}");
    expect(TEXTO_EXITO_COPIA_SIN_FECHA).not.toContain("{fechaCopia}");
    expect(TEXTO_EXITO_COPIA_CON_FECHA).toContain("Recuperar también los motores");
    expect(TEXTO_REPORTE_F2).not.toMatch(/\bDVS\b|\bHEI\b|motoresSinGenerar/);
  });
  it("detalle del evento: solo banderas y nombres de motor; `copiaMotores` solo si había borrador", () => {
    const d = detalleDeVolverF2({ teniaAprobacion: true, borradorDescartado: true, motoresAprobadosDescartados: ["M3", "M2", "X"], copiaMotores: true, motoresRecuperados: true, reporteF2Conservado: false });
    expect(d).toEqual({ teniaAprobacion: true, borradorDescartado: true, motoresAprobadosDescartados: ["M2", "M3"], reporteF2Conservado: false, copiaMotores: true, motoresRecuperados: true });
    expect(detalleDeVolverF2({ teniaAprobacion: false, borradorDescartado: false, motoresAprobadosDescartados: [], motoresRecuperados: false, reporteF2Conservado: false })).not.toHaveProperty("copiaMotores");
  });
  it("panel: `motoresRecuperados` → «Se recuperaron también los motores.»", () => {
    expect(detalleEnTexto({ borradorDescartado: true, copiaMotores: true, motoresRecuperados: true })).toContain("Se recuperaron también los motores.");
    expect(detalleEnTexto({ motoresRecuperados: false })).toBeNull();
  });
});

describe("defensa: una copia marcada `contenidoOmitido` nunca se ofrece, aunque (dato inconsistente) traiga contenido", () => {
  it("se descarta por la marca, no solo por la ausencia de contenido", () => {
    const huellaM = huellaDe(M as never);
    const incons = { id: "x", data: { artefacto: "f2Motores", n: 5, contenidoOmitido: true, contenido: { draftDVS: { a: 1 }, motorAprobaciones: {}, m1Huella: huellaM } } as Record<string, unknown> };
    expect(elegirCopiaCandidata([incons], M)).toBeNull();
  });
});
