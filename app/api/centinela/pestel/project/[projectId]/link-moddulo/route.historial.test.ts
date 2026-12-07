// C4c-0b-2 — `link-moddulo` registra en el historial, y sus líneas dicen solo lo que cada rama hace. Rutas reales sobre
// el mock; el modelo está bloqueado.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});
vi.mock("@/lib/moddulo/project", () => ({ getProject: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { constructor() { throw new Error("prohibido: modelo real en una prueba"); } } }));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { adminDb } from "@/lib/firebase-admin";
import { huellaContenido } from "@/lib/versionado/huella";
import { vivoF2M1 } from "@/lib/moddulo/versionado/artefactosF2";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { POST } from "./route";
import { POST as IMPORTAR } from "@/app/api/moddulo/f2/import-pestel/route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
type Doc = Record<string, any>;
const NAC = { nivel: "nacional", nombre: "México" };
const DIM = { code: "P", classification: "AMENAZA", narrative: "x", confidence: 70, favorableSignals: [], adverseSignals: [], uncertainSignals: [] };
const MAPA = { P: { code: "P", clasificacion: "NEUTRAL", narrativa: "n", senalesFavorables: [], senalesAdversas: [], senalesInciertas: [] } };
const FRASE = "Se guardará una copia en el historial.";
const DVS = "El Reporte F2 finalizado no cambia hasta que lo vuelvas a finalizar.";
const express = (extra: Doc = {}): Doc => ({
  linkedSource: { kind: "express", componente: "moddulo", sourceId: "m1", payload: MAPA },
  m1: { creadoEn: "2026-11-01T10:00:00.000Z" },
  ...extra,
});

const sembrar = (exp: Doc, conAnalisis: boolean) => {
  const moddulo = { name: "M", type: "electoral", territorio: NAC, xpcto: { hito: "h" }, phases: { exploracion: structuredClone(exp) } };
  db.reset({
    "pestel_projects/pest1": { userId: "u1", tipo: "electoral", territorio: NAC },
    "moddulo_projects/m1": moddulo,
    ...(conAnalisis ? { "pestel_analyses/a1": { status: "APPROVED", projectId: "pest1", analyzedAt: "2026-11-01T00:00:00Z", dimensions: [DIM] } } : {}),
  });
  db.atomico(true);
  vi.mocked(getProject).mockResolvedValue(structuredClone(moddulo) as never);
};
const llamar = async (c: Doc = {}) => {
  const r = await POST(new Request("http://local/x", { method: "POST", body: JSON.stringify({ modduloProjectId: "m1", ...c }) }) as never, { params: Promise.resolve({ projectId: "pest1" }) });
  return { status: r.status, cuerpo: await r.json() };
};
/** Preguntar y, si hace falta, confirmar. */
const vincular = async () => {
  const a = await llamar();
  return a.status === 409 ? llamar({ confirmar: true, huella: a.cuerpo.huella }) : a;
};
const bajo = (prefijo: string) => Object.entries(db.snapshot()).filter(([k]) => k.startsWith(`moddulo_projects/m1/${prefijo}/`)).map(([, v]) => v as Doc);
const versiones = () => bajo("versiones");
const m1 = (n: number) => versiones().find((v) => v.artefacto === "f2M1" && v.n === n)!;
/** El documento como quedaría en Firestore (el mock guarda las claves con puntos literales). */
const expFinal = (antes: Doc): Doc => {
  const out = structuredClone(antes);
  for (const u of db.updates().filter((x) => x.path === "moddulo_projects/m1")) {
    for (const [k, v] of Object.entries(u.data as Doc)) {
      if (!k.startsWith("phases.exploracion.") || k.endsWith(".revision")) continue;
      const partes = k.split(".").slice(2);
      let o = out;
      for (const p of partes.slice(0, -1)) o = o[p] ??= {};
      if (String(v).includes("DELETE") || (v as { constructor?: { name?: string } })?.constructor?.name === "DeleteTransform") delete o[partes.at(-1)!];
      else o[partes.at(-1)!] = v;
    }
  }
  return out;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
});

describe("líneas del candado por estado", () => {
  const casos: [boolean, boolean, boolean, string[]][] = [
    // con análisis, con Reporte F2, con borrador
    [true, false, false, [FRASE]],
    [true, true, false, [FRASE, DVS]],
    [true, false, true, [`Se descartará el borrador de motores. ${FRASE}`]],
    [true, true, true, [`Se descartará el borrador de motores. ${FRASE}`, DVS]],
    [false, false, false, [FRASE]],
    [false, true, false, [FRASE, DVS]],
    [false, false, true, [FRASE]],
    [false, true, true, [FRASE, DVS]],
  ];
  it.each(casos)("express — análisis %s, Reporte %s, borrador %s", async (conAnalisis, dvs, borrador, lineas) => {
    sembrar(express({ ...(dvs ? { dvs: { x: 1 } } : {}), ...(borrador ? { draftDVS: { x: 1 } } : {}) }), conAnalisis);
    const a = await llamar();
    expect(a.status).toBe(409);
    expect(a.cuerpo.lineas).toEqual(lineas);
    expect(a.cuerpo.sinAnalisis).toBe(conAnalisis ? undefined : true);
    expect(db.updates()).toEqual([]);
  });

  it("sin análisis, con aprobación, ediciones y aprobaciones de motores: no promete perderlas ni descartarlas", async () => {
    const exp = express({ draftDVS: { x: 1 }, motorAprobaciones: { M2: true } });
    exp.m1 = { creadoEn: "2026-11-01T10:00:00.000Z", aprobacion: { huella: "h", por: "u1", en: "2026-11-02T00:00:00.000Z" }, ediciones: { "P.narrativa": { en: "2026-11-02T00:00:00.000Z" } } };
    sembrar(exp, false);
    expect((await llamar()).cuerpo.lineas).toEqual([FRASE]);
  });

  it("sin análisis y sin mapa (solo borrador): no hay copia que prometer", async () => {
    sembrar({ draftDVS: { x: 1 }, motorAprobaciones: { M2: true } }, false);
    expect((await llamar()).cuerpo.lineas).toEqual([]);
  });

  it("sin análisis, un borrador que no cabe en la copia no quita la frase (el borrador se queda)", async () => {
    sembrar(express({ draftDVS: { x: "y".repeat(950_000) } }), false);
    expect((await llamar()).cuerpo.lineas).toEqual([FRASE]);
  });

  it("con análisis, un borrador que no cabe en la copia: no se promete", async () => {
    sembrar(express({ draftDVS: { x: "y".repeat(950_000) } }), true);
    expect((await llamar()).cuerpo.lineas).toEqual(["Se descartará el borrador de motores."]);
  });
});

describe("historial", () => {
  it("con análisis sobre un express: previa, versión importada y copia de motores; sin deriva", async () => {
    const exp = express({ draftDVS: { x: 1 }, motorAprobaciones: { M2: true } });
    sembrar(exp, true);
    expect((await vincular()).status).toBe(201);
    expect(m1(1).contenido.kind).toBe("express");
    expect(m1(2).contenido.kind).toBe("T22");
    expect(versiones().some((v) => v.artefacto === "f2Motores")).toBe(true);
    expect(bajo("eventos")).toHaveLength(1);
    expect(bajo("eventos")[0].motivo).toBe("importacion_pestel");
    expect(db.updates().find((u) => u.path === "moddulo_projects/m1")!.data["phases.exploracion.revision"]).toMatchObject({ n: 1 });
    const revision = bajo("revisiones")[0];
    expect(revision.artefactos.f2M1.vivo).toBe(huellaContenido(vivoF2M1(expFinal(exp) as never)));
    const w = db.updates().find((u) => u.path === "moddulo_projects/m1")!.data as Doc;
    expect((w["phases.exploracion.m1"].creadoEn as Date).toISOString()).toBe(m1(2).aprobacion.en);
  });

  it("sin análisis: la previa conserva el mapa express, no hay copia de motores ni descartes", async () => {
    const exp = express({ draftDVS: { x: 1 }, motorAprobaciones: { M2: true } });
    sembrar(exp, false);
    expect((await vincular()).status).toBe(201);
    expect(m1(1).contenido.mapa).toEqual(MAPA);
    expect(m1(2).contenido.mapa).toBeNull();
    expect(versiones().some((v) => v.artefacto === "f2Motores")).toBe(false);
    const ev = bajo("eventos")[0];
    expect(ev.motivo).toBe("vinculo_sin_analisis");
    expect(db.updates().find((u) => u.path === "moddulo_projects/m1")!.data["phases.exploracion.revision"]).toMatchObject({ n: 1 });
    expect(ev.detalle).toMatchObject({ motoresAprobadosDescartados: [], borradorDescartado: false });
    expect(ev.detalle).not.toHaveProperty("copiaMotores");
    expect(bajo("revisiones")[0].artefactos.f2M1.vivo).toBe(huellaContenido(vivoF2M1(expFinal(exp) as never)));
  });

  it.each([true, false])("proyecto sin análisis previo (análisis en PESTEL %s): una versión, sin previa", async (conAnalisis) => {
    sembrar({}, conAnalisis);
    expect((await llamar()).status).toBe(201);
    expect(versiones()).toHaveLength(1);
    expect(bajo("eventos")[0].motivo).toBe(conAnalisis ? "importacion_pestel" : "vinculo_sin_analisis");
  });

  it.each([true, false])("la previa sale del documento releído en la transacción, no de getProject (análisis %s)", async (conAnalisis) => {
    sembrar(express(), conAnalisis);
    // getProject ve un estado anterior: otro mapa.
    const rancio = { name: "M", type: "electoral", territorio: NAC, xpcto: {}, phases: { exploracion: express({ linkedSource: { kind: "express", componente: "moddulo", sourceId: "m1", payload: { P: { code: "P", narrativa: "RANCIO" } } } }) } };
    vi.mocked(getProject).mockResolvedValue(rancio as never);
    expect((await vincular()).status).toBe(201);
    expect(m1(1).contenido.mapa).toEqual(MAPA);
  });

  it("repetir la petición no crea otra versión", async () => {
    sembrar({}, true);
    await llamar();
    const antes = versiones().length;
    // El mock no refleja el back-link escrito con `update` en una copia nueva: se siembra como quedaría.
    db.seed("pestel_projects/pest1", { userId: "u1", tipo: "electoral", territorio: NAC, modduloProjectId: "m1" });
    expect((await llamar()).status).toBe(200);
    expect(versiones()).toHaveLength(antes);
  });

  it.each([true, false])("si el historial no se puede registrar, no se vincula nada (análisis %s)", async (conAnalisis) => {
    sembrar({}, conAnalisis);
    db.seed("moddulo_projects/m1/versiones/f2M1__000001", { artefacto: "f2M1" });
    const r = await llamar();
    expect(r.status).toBe(409);
    expect(r.cuerpo.error).toBe("historial_no_confirmado");
    expect(db.updates()).toEqual([]);
  });
});

describe("H-V122 (c): la confirmación queda atada a la rama", () => {
  const ANALISIS = { status: "APPROVED", projectId: "pest1", analyzedAt: "2026-11-01T00:00:00Z", dimensions: [DIM] };
  /** El análisis aparece o desaparece entre la pregunta y la confirmación (la pantalla no permite provocarlo). */
  const cambiarAnalisis = (hay: boolean) => {
    const snap = structuredClone(db.snapshot()) as Doc;
    if (hay) snap["pestel_analyses/a1"] = ANALISIS;
    else delete snap["pestel_analyses/a1"];
    db.reset(snap as never);
    db.atomico(true);
  };

  it.each([[true, false], [false, true]])("preguntada con análisis=%s y confirmada con análisis=%s: vencida, sin escribir", async (antes, despues) => {
    sembrar(express(), antes);
    const pregunta = await llamar();
    cambiarAnalisis(despues);
    const r = await llamar({ confirmar: true, huella: pregunta.cuerpo.huella });
    expect(r.status).toBe(409);
    expect(r.cuerpo.error).toBe("reemplazo_huella_vencida");
    expect(r.cuerpo.sinAnalisis === true).toBe(!despues);
    expect(r.cuerpo.huella).not.toBe(pregunta.cuerpo.huella);
    expect(db.updates()).toHaveLength(0);
    expect(versiones()).toHaveLength(0);
    // Con la huella nueva (la de la rama que se va a ejecutar) sí procede.
    expect((await llamar({ confirmar: true, huella: r.cuerpo.huella })).status).toBeLessThan(300);
  });
});

describe("H-V124: lo que pide la página al cargar de nuevo con el análisis en la dirección", () => {
  it("import-pestel responde idempotente: no pregunta ni escribe una segunda versión", async () => {
    sembrar(express({ draftDVS: { x: 1 } }), true);
    const antes = structuredClone(db.snapshot()["moddulo_projects/m1"] as Doc);
    await vincular();
    const doc = { ...antes, collaborators: [{ uid: "u1", role: "owner" }], phases: { exploracion: expFinal(antes.phases.exploracion) } };
    const snap = structuredClone(db.snapshot()) as Doc;
    snap["moddulo_projects/m1"] = doc;
    db.reset(snap as never);
    db.atomico(true);
    vi.mocked(getProject).mockResolvedValue(structuredClone(doc) as never);
    const r = await IMPORTAR(new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "m1", pestAnalysisId: "a1" }) }) as never);
    expect(r.status).toBe(200);
    expect((await r.json()).idempotente).toBe(true);
    expect(db.updates()).toHaveLength(0);
  });
});
