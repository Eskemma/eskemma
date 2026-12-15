// lib/search/webContextFetcher.caracterizacion.test.ts
// H-V112 — caracterización de `fetchWebEconomicContext`, `fetchWebLegalContext` y `fetchWebElectoralContext` tal como
// están en la base (d4a6357). Deben seguir IGUAL tras el corte: los usa generate-m1-express fuera de México (0b-3), un
// camino que nunca se verificó con modelo real (J2 fue de México). Brave, el modelo y la caché son dobles.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCached = vi.fn();
const setCached = vi.fn();
const search = vi.fn();
const extract = vi.fn();
vi.mock("@/lib/centinela/pestel/cache/indicatorCache", () => ({
  getCached: (...a: unknown[]) => getCached(...a),
  setCached: (...a: unknown[]) => setCached(...a),
  CACHE_TTL: { TTL_24H: 86_400_000, TTL_7D: 604_800_000 },
}));
vi.mock("./BraveSearchProvider", () => ({
  BraveSearchProvider: class { search(...a: unknown[]) { return search(...a); } },
}));
vi.mock("./extractContextWithClaude", () => ({ extractContextWithClaude: (...a: unknown[]) => extract(...a) }));

import { fetchWebEconomicContext, fetchWebElectoralContext, fetchWebLegalContext } from "./webContextFetcher";
import type { Territorio } from "@/types/pestel.types";

const T = { nivel: "estatal", nombre: "Antioquia", pais: "Colombia", estado: "Antioquia", municipio: "Medellín" } as Territorio;
const POS = { disponible: true, indicadores: [{ nombre: "n", valor: "v", fuente: "f", url: "u", fecha: null }] };
const NEG = { disponible: false, indicadores: [] };
const CLAVE = "BRAVE_SEARCH_API_KEY";
let antes: string | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-09T15:00:00.000Z"));
  [getCached, setCached, search, extract].forEach((f) => f.mockReset());
  antes = process.env[CLAVE];
  process.env[CLAVE] = "clave-de-prueba";
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (antes === undefined) delete process.env[CLAVE]; else process.env[CLAVE] = antes;
});

describe("webContextFetcher (caracterización de la base)", () => {
  it("clave de caché: v2_web_<tipo>_<pais>_<estado>_<municipio>_<AAAA-MM-DD UTC>, minúsculas, espacios a «_»", async () => {
    getCached.mockResolvedValue(POS);
    await fetchWebElectoralContext({ ...T, estado: "Valle del Cauca", municipio: undefined } as never);
    expect(getCached).toHaveBeenCalledWith("v2_web_electoral_colombia_valle_del_cauca__2026-12-09");
  });
  it("con caché: devuelve lo guardado y NO llama a Brave ni al modelo", async () => {
    getCached.mockResolvedValue(POS);
    expect(await fetchWebElectoralContext(T)).toEqual(POS);
    expect(search).not.toHaveBeenCalled();
    expect(extract).not.toHaveBeenCalled();
  });
  it("sin clave de Brave: lanza «BRAVE_SEARCH_API_KEY is not set» antes de Brave y del modelo", async () => {
    getCached.mockResolvedValue(null);
    delete process.env[CLAVE];
    await expect(fetchWebElectoralContext(T)).rejects.toThrow("BRAVE_SEARCH_API_KEY is not set");
    process.env[CLAVE] = "";
    await expect(fetchWebElectoralContext(T)).rejects.toThrow("BRAVE_SEARCH_API_KEY is not set");
    expect(search).not.toHaveBeenCalled();
    expect(extract).not.toHaveBeenCalled();
  });
  it("sin caché: Brave (count 7) y extracción con el tipo; un positivo se guarda 24 h", async () => {
    getCached.mockResolvedValue(null);
    search.mockResolvedValue([{ title: "t", url: "u", snippet: "s", fecha: null }]);
    extract.mockResolvedValue(POS);
    expect(await fetchWebElectoralContext(T)).toEqual(POS);
    expect(search.mock.calls[0][1]).toEqual({ count: 7 });
    expect(search.mock.calls[0][0]).toMatch(/^resultados electorales participación partidos políticos elecciones Medellín, Antioquia, Colombia/);
    expect(extract.mock.calls[0][1]).toBe("electoral");
    expect(setCached).toHaveBeenCalledWith("web_electoral", "v2_web_electoral_colombia_antioquia_medellín_2026-12-09", POS, 86_400_000);
  });
  it("un negativo NO se guarda (se vuelve a pagar en la próxima petición)", async () => {
    getCached.mockResolvedValue(null);
    search.mockResolvedValue([]);
    extract.mockResolvedValue(NEG);
    expect(await fetchWebElectoralContext(T)).toEqual(NEG);
    expect(setCached).not.toHaveBeenCalled();
  });
  it("económico y legal: mismo esqueleto con su tipo y su consulta", async () => {
    getCached.mockResolvedValue(null);
    search.mockResolvedValue([]);
    extract.mockResolvedValue(NEG);
    await fetchWebEconomicContext(T);
    await fetchWebLegalContext(T);
    expect(getCached.mock.calls.map((c) => c[0])).toEqual([
      "v2_web_economic_colombia_antioquia_medellín_2026-12-09",
      "v2_web_legal_colombia_antioquia_medellín_2026-12-09",
    ]);
    expect(extract.mock.calls.map((c) => c[1])).toEqual(["economic", "legal"]);
    expect(search.mock.calls[0][0]).toMatch(/^indicadores económicos/);
    expect(search.mock.calls[1][0]).toMatch(/^marco legal normativa/);
  });
});
