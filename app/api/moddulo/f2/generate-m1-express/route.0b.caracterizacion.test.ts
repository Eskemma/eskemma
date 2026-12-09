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
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: vi.fn() } }, CLAUDE_MODEL: "m" }));
vi.mock("@/lib/centinela/pestel/scraper/googleNewsRSS", () => ({
  fetchGoogleNewsRSS: vi.fn(async () => []),
  getNewsTopicsForProject: vi.fn(() => []),
}));
vi.mock("@/lib/centinela/pestel/scraper/dof", () => ({ fetchDOFRSS: vi.fn(async () => []) }));
vi.mock("@/lib/centinela/pestel/scraper/inegi", () => ({
  fetchInegiIndicators: vi.fn(async () => []),
  INEGI_DEFAULT_SERIES: [],
  BISE_POBLACION_SERIES: [],
}));
vi.mock("@/lib/centinela/pestel/scraper/banxico", () => ({ fetchBanxicoSeries: vi.fn(async () => []), BANXICO_DEFAULT_SERIES: [] }));
vi.mock("@/lib/sefix/sefixContext", () => ({ buildSefixContext: vi.fn(async () => null), resolveDistrictCabecera: vi.fn(async () => null) }));
vi.mock("@/lib/geo/estadoCve", () => ({ getCveEntidad: vi.fn(() => null) }));
vi.mock("@/lib/centinela/pestel/cache/indicatorCache", () => ({
  fetchWithCache: vi.fn(async () => []),
  CACHE_TTL: { TTL_24H: 1, TTL_7D: 7 },
}));
vi.mock("@/lib/search/webContextFetcher", () => ({
  fetchWebEconomicContext: vi.fn(async () => undefined),
  fetchWebLegalContext: vi.fn(async () => undefined),
}));
vi.mock("@/lib/fontana/tabla/insumosPestel", () => ({ resolverInsumosFontanaPestel: vi.fn(async () => []) }));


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

import { anthropic } from "@/lib/ai/claude";
import { POST } from "./route";
import { respuestaValida, responderPorMitad } from "@/lib/moddulo/__tests__/fixtures/modeloPorMitad";

const sembrar = (exp: Doc) => {
  db.reset({ "moddulo_projects/p1": { phases: { exploracion: structuredClone(exp) } } });
  db.atomico(true);
  vi.mocked(getProject).mockResolvedValue({ id: "p1", type: "ciudadano", xpcto: { hito: "h" }, territorio: { nivel: "estatal", nombre: "Yucatán", estado: "Yucatán" }, phases: { exploracion: structuredClone(exp) } } as never);
};
const llamar = async (c: Doc = {}) => {
  const r = await POST(new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", ...c }) }) as never);
  return { status: r.status, cuerpo: await r.json() };
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
  responderPorMitad(vi.mocked(anthropic.messages.create), (m) => respuestaValida(m));
});

describe("generate-m1-express — caracterización 0b", () => {
  it("proyecto sin análisis", async () => {
    sembrar({});
    const r = await llamar({ autorizarIA: true });
    expect({ status: r.status, cuerpo: huellaContenido(r.cuerpo), llamadas: vi.mocked(anthropic.messages.create).mock.calls.length, ...observado({}, "moddulo_projects/p1") }).toMatchSnapshot();
  });
  it("sobre un express con borrador: 409 sin llamar al modelo y, confirmado, escribe", async () => {
    sembrar(EXPRESS);
    const a = await llamar({ autorizarIA: true });
    expect({ status: a.status, cuerpo: sinFrase(a.cuerpo), llamadas: vi.mocked(anthropic.messages.create).mock.calls.length }).toMatchSnapshot();
    const b = await llamar({ autorizarIA: true, confirmar: true, huella: a.cuerpo.huella });
    expect({ status: b.status, ...observado(EXPRESS, "moddulo_projects/p1") }).toMatchSnapshot();
  });
});
