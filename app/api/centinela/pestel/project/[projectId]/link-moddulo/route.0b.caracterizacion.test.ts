// C4c-0b — CARACTERIZACIÓN sobre e6aff56, escrita ANTES de adoptar el historial y verde contra ese código. No se edita
// después. Fija lo que NO debe cambiar: respuestas, claves y valores escritos fuera del historial, la proyección viva
// (`vivoF2M1`) y la huella del candado H15 resultantes. Modelo: nunca real.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});
vi.mock("firebase-admin/firestore", () => ({ FieldValue: { delete: () => "__DELETE__", serverTimestamp: () => "TS" } }));
vi.mock("@/lib/moddulo/project", () => ({ getProject: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { constructor() { throw new Error("prohibido: modelo real en una prueba"); } } }));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { adminDb } from "@/lib/firebase-admin";
import { huellaContenido } from "@/lib/versionado/huella";
import { vivoF2M1 } from "@/lib/moddulo/versionado/artefactosF2";
import { decidirCandadoM1Servidor } from "@/lib/moddulo/candadoM1Servidor";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
type Doc = Record<string, any>;
const HISTORIAL = "phases.exploracion.revision";
const FRASE = " Se guardará una copia en el historial.";

/** Aplica el update (claves con puntos) sobre `phases.exploracion`, como Firestore. */
function despues(exp: Doc, data: Doc): Doc {
  const out: Doc = structuredClone(exp);
  for (const [k, v] of Object.entries(data)) {
    if (!k.startsWith("phases.exploracion.") || k === HISTORIAL) continue;
    const partes = k.slice("phases.exploracion.".length).split(".");
    let o = out;
    for (const p of partes.slice(0, -1)) o = o[p] ??= {};
    const ultima = partes[partes.length - 1];
    if (v === "__DELETE__") delete o[ultima];
    else o[ultima] = v;
  }
  return out;
}

/** Lo observable de la escritura, sin las claves del historial ni el instante de `m1.creadoEn`. */
function observado(exp: Doc, moddulo: string) {
  const w = db.updates().filter((u) => u.path === moddulo);
  const data = (w[0]?.data ?? {}) as Doc;
  const fin = despues(exp, data);
  const m1 = data["phases.exploracion.m1"] as Doc | undefined;
  return {
    escriturasModdulo: w.length,
    otras: db.updates().filter((u) => u.path !== moddulo).map((u) => [u.path, Object.keys(u.data).sort()]),
    claves: Object.keys(data).filter((k) => k !== HISTORIAL).sort(),
    clavesM1: m1 ? Object.keys(m1) : null,
    linkedSource: data["phases.exploracion.linkedSource"] ? huellaContenido(data["phases.exploracion.linkedSource"]) : null,
    vivo: w.length ? huellaContenido(vivoF2M1(fin as never)) : null,
    huellaCandado: w.length ? (decidirCandadoM1Servidor(fin as never, "vincular", { confirmar: false, huella: null, siempre: true }) as { huella: string }).huella : null,
  };
}
const sinFrase = (c: Doc) => ({ ...c, ...(Array.isArray(c.lineas) ? { lineas: c.lineas.map((l: string) => l.replace(FRASE, "")) } : {}) });

const MAPA = { P: { code: "P", clasificacion: "NEUTRAL", narrativa: "n", senalesFavorables: [], senalesAdversas: [], senalesInciertas: [] } };
const EXPRESS: Doc = {
  linkedSource: { kind: "express", componente: "moddulo", sourceId: "p1", payload: MAPA },
  m1: { creadoEn: "2026-11-01T10:00:00.000Z" },
  draftDVS: { m5: "borrador" },
  motorAprobaciones: { M2: true },
};

import { POST } from "./route";

const DIM = { code: "P", classification: "AMENAZA", narrative: "x", confidence: 70, favorableSignals: [], adverseSignals: [], uncertainSignals: [] };
const NAC = { nivel: "nacional", nombre: "México" };
const sembrar = (exp: Doc, conAnalisis = true) => {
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
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
});

describe("link-moddulo — caracterización 0b", () => {
  for (const conAnalisis of [true, false]) {
    it(`sin análisis previo en Moddulo (análisis en PESTEL: ${conAnalisis})`, async () => {
      sembrar({}, conAnalisis);
      const r = await llamar();
      expect({ status: r.status, cuerpo: r.cuerpo, ...observado({}, "moddulo_projects/m1") }).toMatchSnapshot();
    });
    it(`sobre un express: 409 y, confirmado, escribe (análisis en PESTEL: ${conAnalisis})`, async () => {
      const exp = { ...EXPRESS, linkedSource: { ...EXPRESS.linkedSource, sourceId: "m1" } };
      sembrar(exp, conAnalisis);
      const a = await llamar();
      expect({ status: a.status, cuerpo: a.cuerpo, updates: db.updates().length }).toMatchSnapshot();
      const b = await llamar({ confirmar: true, huella: a.cuerpo.huella });
      expect({ status: b.status, cuerpo: b.cuerpo, ...observado(exp, "moddulo_projects/m1") }).toMatchSnapshot();
    });
  }
});
