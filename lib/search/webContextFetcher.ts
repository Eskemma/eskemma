import { getCached, setCached, CACHE_TTL } from "@/lib/centinela/pestel/cache/indicatorCache";
import { BraveSearchProvider } from "./BraveSearchProvider";
import { extractContextWithClaude, extraerContextoDetallado } from "./extractContextWithClaude";
import type { WebContextResult } from "./SearchProvider";
import type { Territorio } from "@/types/pestel.types";

function getProvider(): BraveSearchProvider {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) throw new Error("BRAVE_SEARCH_API_KEY is not set");
  return new BraveSearchProvider(key);
}

function buildGeoTag(territorio: Territorio): string {
  return [territorio.municipio, territorio.estado, territorio.pais]
    .filter(Boolean)
    .join(", ");
}

/**
 * Cache key of the web context: `v2_web_<tipo>_<pais>_<estado>_<municipio>_<YYYY-MM-DD in UTC>`, lower case, spaces as
 * `_`. Exported for H-V112 (the route reads the cache without paying; the test data seeds it) with the SAME output as
 * before. The date is UTC: the key changes between 18:00 and 21:00 local time in Latin America.
 */
export function claveCacheContextoWeb(tipo: string, territorio: Territorio): string {
  const date = new Date().toISOString().slice(0, 10);
  const pais = territorio.pais ?? "";
  const estado = territorio.estado ?? "";
  const municipio = territorio.municipio ?? "";
  // v2_ prefix busts entries written by the previous fetchWithCache-based implementation
  // which incorrectly cached { disponible: false } results permanently.
  return `v2_web_${tipo}_${pais}_${estado}_${municipio}_${date}`
    .toLowerCase()
    .replace(/\s+/g, "_");
}

async function fetchContext(
  tipo: string,
  query: string,
  territorio: Territorio
): Promise<WebContextResult> {
  const cacheKey = claveCacheContextoWeb(tipo, territorio);
  console.log(`[webContextFetcher] ${tipo} — key: ${cacheKey}`);

  const cached = await getCached<WebContextResult>(cacheKey);
  if (cached !== null) {
    console.log(`[webContextFetcher] ${tipo} cache HIT`);
    return cached;
  }

  const provider = getProvider();
  console.log(`[webContextFetcher] ${tipo} — calling Brave Search: "${query.slice(0, 80)}..."`);
  const results = await provider.search(query, { count: 7 });
  console.log(`[webContextFetcher] ${tipo} — Brave returned ${results.length} results`);

  const extracted = await extractContextWithClaude(results, tipo);
  console.log(
    `[webContextFetcher] ${tipo} — Claude extracted: disponible=${extracted.disponible} ` +
      `indicadores=${extracted.indicadores.length}`
  );

  // Only cache positive results. disponible:false is never cached — conscious trade-off:
  // avoids serving a stale negative indefinitely, at the cost of retrying
  // Brave+Claude on every regeneration for that context type.
  if (extracted.disponible && extracted.indicadores.length > 0) {
    await setCached(`web_${tipo}`, cacheKey, extracted, CACHE_TTL.TTL_24H);
  }
  return extracted;
}

export async function fetchWebEconomicContext(
  territorio: Territorio
): Promise<WebContextResult> {
  const geo = buildGeoTag(territorio);
  const query = `indicadores económicos inflación tipo de cambio desempleo PIB ${geo} 2025 2026`;
  return fetchContext("economic", query, territorio);
}

export async function fetchWebLegalContext(
  territorio: Territorio
): Promise<WebContextResult> {
  const geo = buildGeoTag(territorio);
  const query = `marco legal normativa vigente legislación constitución ${geo} 2025 2026`;
  return fetchContext("legal", query, territorio);
}

function consultaElectoral(geo: string): string {
  return `resultados electorales participación partidos políticos elecciones ${geo} 2024 2025`;
}

export async function fetchWebElectoralContext(
  territorio: Territorio
): Promise<WebContextResult> {
  const geo = buildGeoTag(territorio);
  return fetchContext("electoral", consultaElectoral(geo), territorio);
}

// ── H-V112 ────────────────────────────────────────────────────────────────────────────────────────────────────────
// F2 outside México only READS the cache when the page opens (free) and pays for a search only after the person
// authorizes it. `fetchWeb*` above are unchanged: generate-m1-express (0b-3) still uses them.

/** Reads the cached web context of this territory for today (UTC). Never builds the provider: it costs nothing. */
export async function leerContextoWebEnCache(
  tipo: string,
  territorio: Territorio
): Promise<WebContextResult | null> {
  return getCached<WebContextResult>(claveCacheContextoWeb(tipo, territorio));
}

export type BusquedaContextoWeb =
  | { estado: "encontrado"; resultado: WebContextResult; desdeCache: boolean }
  | { estado: "sin_resultados" }
  | { estado: "no_configurado" }
  | { estado: "fallo_busqueda"; causa: "red" | "http" | "json"; status?: number; motivo: string }
  | { estado: "fallo_modelo"; causa: "modelo" | "salida"; motivo: string };

/**
 * The paid electoral search (Brave, then the model) with an honest result: "nothing found" and "could not ask" are
 * different. ORDER (it is what makes a search without a Brave key free): the cache, then the key check, then Brave,
 * then the model, which only runs when Brave returned at least one result. Only a positive result is cached (same
 * rule as `fetchContext`).
 */
export async function buscarContextoElectoralWeb(territorio: Territorio): Promise<BusquedaContextoWeb> {
  const tipo = "electoral";
  const cacheKey = claveCacheContextoWeb(tipo, territorio);
  try {
    const cached = await getCached<WebContextResult>(cacheKey);
    if (cached !== null) {
      console.log(`[webContextFetcher] ${tipo} cache HIT`);
      return { estado: "encontrado", resultado: cached, desdeCache: true };
    }
  } catch (err) {
    console.warn(`[webContextFetcher] ${tipo} — cache read failed, searching`, err);
  }

  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) return { estado: "no_configurado" };

  const query = consultaElectoral(buildGeoTag(territorio));
  console.log(`[webContextFetcher] ${tipo} — calling Brave Search: "${query.slice(0, 80)}..."`);
  const busqueda = await new BraveSearchProvider(key).buscarDetallado(query, { count: 7 });
  if (!busqueda.ok) {
    return {
      estado: "fallo_busqueda",
      causa: busqueda.causa,
      ...(busqueda.status ? { status: busqueda.status } : {}),
      motivo: busqueda.causa === "http" ? `http_${busqueda.status ?? "desconocido"}` : busqueda.causa,
    };
  }
  console.log(`[webContextFetcher] ${tipo} — Brave returned ${busqueda.resultados.length} results`);
  if (busqueda.resultados.length === 0) return { estado: "sin_resultados" };

  const ext = await extraerContextoDetallado(busqueda.resultados, tipo);
  if (!ext.ok) return { estado: "fallo_modelo", causa: ext.causa, motivo: ext.motivo };
  console.log(
    `[webContextFetcher] ${tipo} — Claude extracted: disponible=${ext.resultado.disponible} ` +
      `indicadores=${ext.resultado.indicadores?.length ?? 0}`
  );
  if (!ext.resultado.disponible || !Array.isArray(ext.resultado.indicadores) || ext.resultado.indicadores.length === 0) {
    return { estado: "sin_resultados" };
  }
  try {
    await setCached(`web_${tipo}`, cacheKey, ext.resultado, CACHE_TTL.TTL_24H);
  } catch (err) {
    console.warn(`[webContextFetcher] ${tipo} — cache write failed`, err);
  }
  return { estado: "encontrado", resultado: ext.resultado, desdeCache: false };
}
