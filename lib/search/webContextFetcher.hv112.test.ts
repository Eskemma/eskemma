// lib/search/webContextFetcher.hv112.test.ts
// H-V112 — lo nuevo de webContextFetcher: la clave de caché exportada (misma salida que antes), la lectura de caché
// que nunca construye el proveedor, y la búsqueda detallada con su ORDEN: caché → clave de Brave → Brave → modelo.
// Ese orden es lo que hace gratuita una búsqueda autorizada con el servidor SIN clave de Brave. Todo es doble.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCached = vi.fn();
const setCached = vi.fn();
const buscarDetallado = vi.fn();
const extraer = vi.fn();
const construidos = vi.fn();
vi.mock("@/lib/centinela/pestel/cache/indicatorCache", () => ({
  getCached: (...a: unknown[]) => getCached(...a),
  setCached: (...a: unknown[]) => setCached(...a),
  CACHE_TTL: { TTL_24H: 86_400_000, TTL_7D: 604_800_000 },
}));
vi.mock("./BraveSearchProvider", () => ({
  BraveSearchProvider: class {
    constructor(k: string) { construidos(k); }
    buscarDetallado(...a: unknown[]) { return buscarDetallado(...a); }
    search() { throw new Error("no debe usarse"); }
  },
}));
vi.mock("./extractContextWithClaude", () => ({
  extractContextWithClaude: () => { throw new Error("no debe usarse"); },
  extraerContextoDetallado: (...a: unknown[]) => extraer(...a),
}));

import { buscarContextoElectoralWeb, claveCacheContextoWeb, leerContextoWebEnCache } from "./webContextFetcher";
import type { Territorio } from "@/types/pestel.types";

const T = { nivel: "estatal", nombre: "C4C Prueba Antioquia", pais: "Colombia", estado: "C4C Prueba Antioquia" } as Territorio;
const POS = { disponible: true, indicadores: [{ nombre: "n", valor: "v", fuente: "f", url: "u", fecha: null }] };
const UNO = [{ title: "t", url: "u", snippet: "s", fecha: null }];
const CLAVE = "BRAVE_SEARCH_API_KEY";
let antes: string | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-09T15:00:00.000Z"));
  [getCached, setCached, buscarDetallado, extraer, construidos].forEach((f) => f.mockReset());
  antes = process.env[CLAVE];
  process.env[CLAVE] = "clave-de-prueba";
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (antes === undefined) delete process.env[CLAVE]; else process.env[CLAVE] = antes;
});

describe("claveCacheContextoWeb", () => {
  it("misma salida que la función anterior (fixtures de la caracterización de la base)", () => {
    expect(claveCacheContextoWeb("electoral", { ...T, pais: "Colombia", estado: "Valle del Cauca", municipio: undefined } as Territorio))
      .toBe("v2_web_electoral_colombia_valle_del_cauca__2026-12-09");
    expect(claveCacheContextoWeb("economic", { ...T, pais: "Colombia", estado: "Antioquia", municipio: "Medellín" } as Territorio))
      .toBe("v2_web_economic_colombia_antioquia_medellín_2026-12-09");
  });
  it("la fecha es la del día UTC (a las 23:30 de México ya es el día siguiente)", () => {
    vi.setSystemTime(new Date("2026-12-10T05:30:00.000Z")); // 23:30 del 9 en la Ciudad de México
    expect(claveCacheContextoWeb("electoral", T)).toMatch(/_2026-12-10$/);
  });
  it("los territorios de prueba de la siembra empiezan por v2_web_electoral_colombia_c4c_prueba_", () => {
    for (const estado of ["C4C Prueba Antioquia", "C4C Prueba Caldas"]) {
      expect(claveCacheContextoWeb("electoral", { ...T, estado, nombre: estado } as Territorio)).toMatch(/^v2_web_electoral_colombia_c4c_prueba_/);
    }
  });
});

describe("leerContextoWebEnCache: gratis", () => {
  it("devuelve lo guardado o null y NUNCA construye el proveedor de Brave", async () => {
    getCached.mockResolvedValueOnce(POS).mockResolvedValueOnce(null);
    expect(await leerContextoWebEnCache("electoral", T)).toEqual(POS);
    expect(await leerContextoWebEnCache("electoral", T)).toBeNull();
    expect(getCached).toHaveBeenCalledWith("v2_web_electoral_colombia_c4c_prueba_antioquia__2026-12-09");
    expect(construidos).not.toHaveBeenCalled();
    expect(extraer).not.toHaveBeenCalled();
  });
  it("sin clave de Brave también funciona (no la necesita)", async () => {
    delete process.env[CLAVE];
    getCached.mockResolvedValue(null);
    await expect(leerContextoWebEnCache("electoral", T)).resolves.toBeNull();
  });
});

describe("buscarContextoElectoralWeb: orden y estados", () => {
  it("con caché: encontrado desde caché, sin Brave ni modelo", async () => {
    getCached.mockResolvedValue(POS);
    expect(await buscarContextoElectoralWeb(T)).toEqual({ estado: "encontrado", resultado: POS, desdeCache: true });
    expect(construidos).not.toHaveBeenCalled();
    expect(extraer).not.toHaveBeenCalled();
  });
  it("SIN clave de Brave (ausente o vacía): no_configurado, sin construir el proveedor ni llamar al modelo", async () => {
    getCached.mockResolvedValue(null);
    for (const v of [undefined, ""]) {
      if (v === undefined) delete process.env[CLAVE]; else process.env[CLAVE] = v;
      expect(await buscarContextoElectoralWeb(T)).toEqual({ estado: "no_configurado" });
    }
    expect(construidos).not.toHaveBeenCalled();
    expect(buscarDetallado).not.toHaveBeenCalled();
    expect(extraer).not.toHaveBeenCalled();
  });
  it("fallo de Brave: fallo_busqueda y el modelo NO se llama", async () => {
    getCached.mockResolvedValue(null);
    buscarDetallado.mockResolvedValue({ ok: false, causa: "http", status: 429 });
    expect(await buscarContextoElectoralWeb(T)).toEqual({ estado: "fallo_busqueda", causa: "http", status: 429, motivo: "http_429" });
    expect(extraer).not.toHaveBeenCalled();
  });
  it("Brave sin resultados: sin_resultados y el modelo NO se llama", async () => {
    getCached.mockResolvedValue(null);
    buscarDetallado.mockResolvedValue({ ok: true, resultados: [] });
    expect(await buscarContextoElectoralWeb(T)).toEqual({ estado: "sin_resultados" });
    expect(extraer).not.toHaveBeenCalled();
  });
  it("una sola consulta de Brave (count 7) y una extracción electoral", async () => {
    getCached.mockResolvedValue(null);
    buscarDetallado.mockResolvedValue({ ok: true, resultados: UNO });
    extraer.mockResolvedValue({ ok: true, resultado: POS });
    await buscarContextoElectoralWeb(T);
    expect(buscarDetallado).toHaveBeenCalledTimes(1);
    expect(buscarDetallado.mock.calls[0][1]).toEqual({ count: 7 });
    expect(buscarDetallado.mock.calls[0][0]).toMatch(/^resultados electorales participación partidos políticos elecciones C4C Prueba Antioquia, Colombia/);
    expect(extraer).toHaveBeenCalledTimes(1);
    expect(extraer.mock.calls[0][1]).toBe("electoral");
  });
  it("fallo del modelo: fallo_modelo, no guarda nada", async () => {
    getCached.mockResolvedValue(null);
    buscarDetallado.mockResolvedValue({ ok: true, resultados: UNO });
    extraer.mockResolvedValue({ ok: false, causa: "salida", motivo: "max_tokens" });
    expect(await buscarContextoElectoralWeb(T)).toEqual({ estado: "fallo_modelo", causa: "salida", motivo: "max_tokens" });
    expect(setCached).not.toHaveBeenCalled();
  });
  it("el modelo dice que no hay nada: sin_resultados, no se guarda", async () => {
    getCached.mockResolvedValue(null);
    buscarDetallado.mockResolvedValue({ ok: true, resultados: UNO });
    extraer.mockResolvedValue({ ok: true, resultado: { disponible: false, indicadores: [] } });
    expect(await buscarContextoElectoralWeb(T)).toEqual({ estado: "sin_resultados" });
    expect(setCached).not.toHaveBeenCalled();
  });
  it("positivo: encontrado y se guarda 24 h con la misma clave", async () => {
    getCached.mockResolvedValue(null);
    buscarDetallado.mockResolvedValue({ ok: true, resultados: UNO });
    extraer.mockResolvedValue({ ok: true, resultado: POS });
    expect(await buscarContextoElectoralWeb(T)).toEqual({ estado: "encontrado", resultado: POS, desdeCache: false });
    expect(setCached).toHaveBeenCalledWith("web_electoral", "v2_web_electoral_colombia_c4c_prueba_antioquia__2026-12-09", POS, 86_400_000);
  });
  it("si falla la lectura de la caché, sigue con la búsqueda (no la da por vacía en silencio)", async () => {
    getCached.mockRejectedValue(new Error("firestore"));
    buscarDetallado.mockResolvedValue({ ok: true, resultados: [] });
    expect(await buscarContextoElectoralWeb(T)).toEqual({ estado: "sin_resultados" });
    expect(buscarDetallado).toHaveBeenCalledTimes(1);
  });
});
