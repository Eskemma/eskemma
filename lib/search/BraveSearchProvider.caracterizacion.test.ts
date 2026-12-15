// lib/search/BraveSearchProvider.caracterizacion.test.ts
// H-V112 — caracterización de `BraveSearchProvider.search` tal como está en la base (d4a6357), escrita y verde
// ANTES de envolverla con `buscarDetallado`. Ante cualquier error devuelve `[]` (nunca lanza): así lo ven
// `fetchWeb*` (usados por generate-m1-express fuera de México, camino que solo protegen las pruebas: J2 de 0b-3
// fue de México) y `verificar-territorio-libre`. No llama a la red: `fetch` es un doble.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BraveSearchProvider } from "./BraveSearchProvider";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ok = (json: unknown) => ({ ok: true, status: 200, json: async () => json });

describe("BraveSearchProvider.search (caracterización de la base)", () => {
  it("arma la URL con q y count (por defecto 5) y manda la clave en X-Subscription-Token", async () => {
    fetchMock.mockResolvedValue(ok({ web: { results: [] } }));
    await new BraveSearchProvider("CLAVE-FALSA").search("elecciones Colombia");
    const [url, init] = fetchMock.mock.calls[0];
    const u = new URL(url as string);
    expect(u.origin + u.pathname).toBe("https://api.search.brave.com/res/v1/web/search");
    expect(u.searchParams.get("q")).toBe("elecciones Colombia");
    expect(u.searchParams.get("count")).toBe("5");
    expect((init as { headers: Record<string, string> }).headers["X-Subscription-Token"]).toBe("CLAVE-FALSA");
  });
  it("respeta count", async () => {
    fetchMock.mockResolvedValue(ok({ web: { results: [] } }));
    await new BraveSearchProvider("k").search("x", { count: 7 });
    expect(new URL(fetchMock.mock.calls[0][0] as string).searchParams.get("count")).toBe("7");
  });
  it("mapea los resultados: título, url, snippet sin HTML y fecha AAAA-MM-DD o null", async () => {
    fetchMock.mockResolvedValue(ok({ web: { results: [
      { title: "T1", url: "https://a", description: "<strong>hola</strong> mundo", age: "2026-11-02T10:00:00Z" },
      { description: undefined, age: "hace 2 días" },
    ] } }));
    const r = await new BraveSearchProvider("k").search("x");
    expect(r).toEqual([
      { title: "T1", url: "https://a", snippet: "hola mundo", fecha: "2026-11-02" },
      { title: "", url: "", snippet: "", fecha: null },
    ]);
  });
  it("sin `web.results` devuelve []", async () => {
    fetchMock.mockResolvedValue(ok({}));
    expect(await new BraveSearchProvider("k").search("x")).toEqual([]);
  });
  it("error de red: devuelve [] (no lanza)", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNRESET"));
    expect(await new BraveSearchProvider("k").search("x")).toEqual([]);
  });
  it("HTTP no-OK (429, 500): devuelve [] (no lanza)", async () => {
    for (const status of [401, 429, 500]) {
      fetchMock.mockResolvedValueOnce({ ok: false, status, json: async () => ({}) });
      expect(await new BraveSearchProvider("k").search("x")).toEqual([]);
    }
  });
  it("JSON ilegible: devuelve [] (no lanza)", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => { throw new SyntaxError("x"); } });
    expect(await new BraveSearchProvider("k").search("x")).toEqual([]);
  });
});
