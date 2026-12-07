// C4c-0b-1a — el helper `prepararM1Nuevo` con el registrador REAL sobre el mock, y las dos reglas puras de importación.
// El helper aún no lo llama ninguna ruta. Sin emulador: la atomicidad real no se prueba.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-admin/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase-admin/firestore")>()),
  FieldValue: { delete: () => "__DELETE__", serverTimestamp: () => "TS" },
}));

import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { aplicarVersion } from "@/lib/versionado/registrar";
import { vivoF2M1 } from "./artefactosF2";
import { huellaContenido } from "@/lib/versionado/huella";
import {
  MOTIVO_ACTUALIZACION_PESTEL,
  MOTIVO_IMPORTACION_PESTEL,
  esMismaImportacion,
  motivoDeImportacion,
  prepararM1Nuevo,
  prepararVinculoSinAnalisis,
} from "./m1Nuevo";

type Doc = Record<string, any>;
const P = "moddulo_projects/p1";
const db = createMockAdminDb();
const MAPA_A = { P: { code: "P", narrativa: "a" } };
const MAPA_B = { P: { code: "P", narrativa: "b" } };
const EN = new Date("2026-12-04T10:00:00.000Z");
const t22 = (extra: Doc = {}) => ({ kind: "T22", componente: "centinela", sourceId: "pest1", sourceAnalysisId: "a1", payload: MAPA_B, huellaFuente: { v: 2, h: "h2" }, ...extra });
const express = { kind: "express", componente: "moddulo", sourceId: "p1", payload: MAPA_A };
const EXPRESS_LLENO: Doc = {
  linkedSource: express,
  m1: { creadoEn: "2026-11-01T10:00:00.000Z", aprobacion: { por: "u1", en: "2026-11-02T10:00:00.000Z", huella: "hx", categoriasEditadas: 1, total: 6 } },
  draftDVS: { m5: "borrador" },
  motorAprobaciones: { M2: true },
  dvs: { x: 1 },
};

let exp: Doc;
let puntero: unknown;
const sembrar = (inicial: Doc) => {
  db.reset({ [P]: {} });
  db.atomico(true);
  db.rechazarUndefined(true);
  exp = structuredClone(inicial);
  puntero = undefined;
};

/** Un registro completo como lo hará la ruta, y el estado que dejaría el update (m1 nuevo, sin borrador). */
async function registrar(linkedSource: Doc, motivo = MOTIVO_IMPORTACION_PESTEL, instante = EN) {
  const antes = db.contadores();
  const raiz = (db as unknown as Firestore).collection("moddulo_projects").doc("p1") as DocumentReference;
  const datosRaiz = { phases: { exploracion: { ...exp, ...(puntero ? { revision: puntero } : {}) } } };
  const r = await (db as unknown as Firestore).runTransaction(async (tx: Transaction) =>
    aplicarVersion(tx, await prepararM1Nuevo(tx, { raiz, datosRaiz, linkedSource, uid: "u1", instante, motivo }))
  );
  puntero = r.updatesRaiz["phases.exploracion.revision"];
  const { draftDVS: _d, ...resto } = exp;
  void _d;
  exp = { ...resto, linkedSource, m1: { creadoEn: instante }, motorAprobaciones: {} };
  const despues = db.contadores();
  const docs = db.snapshot() as Record<string, Doc>;
  const evento = Object.entries(docs).filter(([k]) => k.includes("/eventos/")).map(([, v]) => v).find((e) => e.revisionN === r.revisionN)!;
  return {
    ids: r.versionIds as Record<string, string>,
    evento,
    docs,
    version: (id: string) => docs[`${P}/versiones/${id}`],
    lecturas: despues.lecturas - antes.lecturas,
    escrituras: despues.escrituras - antes.escrituras,
  };
}

beforeEach(() => sembrar({}));

describe("prepararM1Nuevo — primer registro", () => {
  it("proyecto sin análisis: UNA versión (la 1), sin previa vacía; 0 lecturas y 3 escrituras", async () => {
    const r = await registrar(t22());
    expect(r.ids).toEqual({ f2M1: "f2M1__000001" });
    expect(Object.keys(r.docs).filter((k) => k.includes("/versiones/"))).toHaveLength(1);
    expect([r.lecturas, r.escrituras]).toEqual([0, 3]);
    const v = r.version("f2M1__000001");
    expect(v.contenido).toEqual({
      kind: "T22",
      mapa: MAPA_B,
      ediciones: {},
      origen: { componente: "centinela", sourceId: "pest1", sourceAnalysisId: "a1", huellaFuente: { v: 2, h: "h2" } },
      generadoEn: EN.toISOString(),
    });
    expect(v.aprobacion).toEqual({ aprobado: false, por: "u1", en: EN.toISOString() });
    expect(r.evento).toMatchObject({ tipo: "ajuste_manual", motivo: "importacion_pestel", fuente: "usuario", artefactos: ["f2M1"] });
  });

  it("sobre un express aprobado con borrador: previa, versión nueva y copia de motores; 0 lecturas y 5 escrituras", async () => {
    sembrar(EXPRESS_LLENO);
    const r = await registrar(t22());
    expect(r.ids).toEqual({ f2M1: "f2M1__000002", f2Motores: "f2Motores__000001" });
    expect([r.lecturas, r.escrituras]).toEqual([0, 5]);
    const previa = r.version("f2M1__000001");
    expect(previa.tipoCambio).toBe("previo_sin_historial");
    expect(previa.contenido).toMatchObject({ kind: "express", mapa: MAPA_A, origen: { componente: "moddulo", sourceId: "p1" }, generadoEn: "2026-11-01T10:00:00.000Z" });
    expect(previa.aprobacion).toMatchObject({ aprobado: true, por: "u1" });
    expect(r.version("f2Motores__000001").contenido).toEqual({ draftDVS: { m5: "borrador" }, motorAprobaciones: { M2: true }, m1Huella: null });
    expect(r.evento.detalle).toEqual({
      teniaAprobacion: true, categoriasEditadas: 1, totalCategorias: 6, motoresAprobadosDescartados: ["M2"],
      borradorDescartado: true, reporteF2Conservado: true, copiaMotores: true,
    });
  });

  it("la huella viva registrada es la del documento que queda (sin deriva en el siguiente registro)", async () => {
    sembrar(EXPRESS_LLENO);
    const r = await registrar(t22());
    const manifiesto = Object.entries(r.docs).find(([k]) => k.includes("/revisiones/"))![1];
    expect(manifiesto.artefactos.f2M1.vivo).toBe(huellaContenido(vivoF2M1(exp as never)));
  });

  it("LÍMITE declarado: un m1 sin mapa deja una previa sin mapa (la ruta de volver la rechazará)", async () => {
    sembrar({ m1: { creadoEn: "2026-11-01T10:00:00.000Z" } });
    const r = await registrar(t22());
    expect(r.version("f2M1__000001").contenido).toMatchObject({ kind: null, mapa: null });
  });

  it("solo restos (borrador sin análisis): también hay previa y copia", async () => {
    sembrar({ draftDVS: { m5: "b" } });
    const r = await registrar(t22());
    expect(r.ids).toEqual({ f2M1: "f2M1__000002", f2Motores: "f2Motores__000001" });
  });

  it("un vínculo pendiente (sin mapa) y nada más: sin previa", async () => {
    sembrar({ linkedSource: { kind: "T22", sourceId: "pest1" } });
    expect((await registrar(t22())).ids).toEqual({ f2M1: "f2M1__000001" });
  });

  it("sin fecha conocida en el análisis anterior no se inventa generadoEn", async () => {
    sembrar({ linkedSource: express, m1: { creadoEn: "t" } });
    expect((await registrar(t22())).version("f2M1__000001").contenido).not.toHaveProperty("generadoEn");
  });

  it("un análisis anterior RECUPERADO toma su fecha de recuperadoDe, no de creadoEn", async () => {
    sembrar({ linkedSource: express, m1: { creadoEn: "2026-11-09T10:00:00.000Z", recuperadoDe: { en: "2026-11-09T10:00:00.000Z", generadoEn: "2026-10-01T10:00:00.000Z" } } });
    expect((await registrar(t22())).version("f2M1__000001").contenido.generadoEn).toBe("2026-10-01T10:00:00.000Z");
  });

  it("borrador demasiado grande: se registra, y el detalle dice que no hay copia", async () => {
    sembrar({ ...EXPRESS_LLENO, draftDVS: { m5: "x".repeat(950_000) } });
    expect((await registrar(t22())).evento.detalle.copiaMotores).toBe(false);
  });
});

describe("prepararM1Nuevo — con historial", () => {
  it("1 lectura (el manifiesto) y 3 escrituras, sin previa nueva", async () => {
    await registrar(t22({ payload: MAPA_A }));
    const r = await registrar(t22(), MOTIVO_ACTUALIZACION_PESTEL, new Date("2026-12-05T10:00:00.000Z"));
    expect(r.ids).toEqual({ f2M1: "f2M1__000002" });
    expect([r.lecturas, r.escrituras]).toEqual([1, 3]);
    expect(r.evento.artefactosConDeriva).toBeUndefined();
    expect(r.evento.motivo).toBe(MOTIVO_ACTUALIZACION_PESTEL);
  });

  it("si el análisis desapareció sin registro (proyecto hoy vacío), el historial lo detecta como deriva", async () => {
    await registrar(t22({ payload: MAPA_A }));
    exp = {};
    const r = await registrar(t22(), MOTIVO_IMPORTACION_PESTEL, new Date("2026-12-05T10:00:00.000Z"));
    expect(r.evento.artefactosConDeriva).toEqual(["f2M1"]);
    expect(r.version("f2M1__000002").contenido).toMatchObject({ kind: null, mapa: null });
  });

  it("si el vivo cambió sin registro, guarda antes esa deriva (1 lectura, 4 escrituras)", async () => {
    await registrar(t22({ payload: MAPA_A }));
    exp = { ...exp, linkedSource: t22({ payload: { P: { code: "P", narrativa: "editado sin registro" } } }) };
    const r = await registrar(t22(), MOTIVO_ACTUALIZACION_PESTEL, new Date("2026-12-05T10:00:00.000Z"));
    expect(r.evento.artefactosConDeriva).toEqual(["f2M1"]);
    expect([r.lecturas, r.escrituras]).toEqual([1, 4]);
  });

  it("A → B → A registra las tres veces", async () => {
    const A = t22({ payload: MAPA_A, sourceAnalysisId: "aA" });
    const B = t22({ payload: MAPA_B, sourceAnalysisId: "aB" });
    const ids = [];
    for (const [i, ls] of [A, B, A].entries()) ids.push((await registrar(ls, MOTIVO_IMPORTACION_PESTEL, new Date(Date.UTC(2026, 11, 4, 10 + i)))).ids.f2M1);
    expect(ids).toEqual(["f2M1__000001", "f2M1__000002", "f2M1__000003"]);
  });
});

describe("reglas de importación", () => {
  const nueva = { sourceId: "pest1", sourceAnalysisId: "a1", huellaFuente: { v: 2, h: "h2" } };

  it("la misma importación (mapa, PESTEL, análisis y huella iguales)", () => {
    expect(esMismaImportacion(t22(), nueva)).toBe(true);
  });

  it.each([
    ["sin vínculo", undefined],
    ["sin mapa", t22({ payload: undefined })],
    ["otro PESTEL", t22({ sourceId: "pest2" })],
    ["otro análisis (A → B → A)", t22({ sourceAnalysisId: "a2" })],
    ["fuente cambiada", t22({ huellaFuente: { v: 2, h: "otra" } })],
    ["otra versión de la regla de huella", t22({ huellaFuente: { v: 1, h: "h2" } })],
    ["sin huella guardada", t22({ huellaFuente: undefined })],
  ])("no es la misma: %s", (_n, vigente) => {
    expect(esMismaImportacion(vigente, nueva)).toBe(false);
  });

  it.each([
    ["mismo PESTEL con mapa", t22(), MOTIVO_ACTUALIZACION_PESTEL],
    ["sin vínculo", undefined, MOTIVO_IMPORTACION_PESTEL],
    ["express", express, MOTIVO_IMPORTACION_PESTEL],
    ["express con el mismo sourceId", { ...express, sourceId: "pest1" }, MOTIVO_IMPORTACION_PESTEL],
    ["otro PESTEL", t22({ sourceId: "pest2" }), MOTIVO_IMPORTACION_PESTEL],
    ["pendiente sin mapa", t22({ payload: undefined }), MOTIVO_IMPORTACION_PESTEL],
  ])("motivo: %s", (_n, vigente, motivo) => {
    expect(motivoDeImportacion(vigente, "pest1")).toBe(motivo);
  });
});

describe("la fila solo dice «estaba aprobado» si había análisis", () => {
  const detalle = () => Object.entries(db.snapshot()).filter(([k]) => k.startsWith(`${P}/eventos/`)).map(([, v]) => (v as Doc).detalle)[0];
  const sinVinculo = { m1: EXPRESS_LLENO.m1 };
  const sinMapa = { linkedSource: { kind: "T22", sourceId: "pest1" }, m1: EXPRESS_LLENO.m1 };

  it.each([["vínculo sin análisis", sinMapa], ["pendiente cancelado", sinVinculo]])("importar tras %s: sin aprobación", async (_n, inicial) => {
    sembrar(inicial);
    await registrar(t22());
    expect(detalle()).toMatchObject({ teniaAprobacion: false, categoriasEditadas: 0, totalCategorias: 0 });
  });
  it("vincular sin análisis cuando ya no había análisis: sin aprobación", async () => {
    sembrar(sinVinculo);
    const raiz = (db as unknown as Firestore).collection("moddulo_projects").doc("p1") as DocumentReference;
    await (db as unknown as Firestore).runTransaction(async (tx: Transaction) =>
      aplicarVersion(tx, await prepararVinculoSinAnalisis(tx, { raiz, datosRaiz: { phases: { exploracion: exp } }, linkedSource: { kind: "T22", componente: "centinela", sourceId: "pest2" }, uid: "u1", instante: EN }))
    );
    expect(detalle()).toMatchObject({ teniaAprobacion: false });
  });
  it("con análisis aprobado se sigue diciendo", async () => {
    sembrar(EXPRESS_LLENO);
    await registrar(t22());
    expect(detalle()).toMatchObject({ teniaAprobacion: true, categoriasEditadas: 1, totalCategorias: 6 });
  });
});
