// lib/search/detallado.hv112.test.ts
// H-V112 — `buscarDetallado` y `extraerContextoDetallado` distinguen «no hay nada» de «falló»; las funciones viejas
// (`search`, `extractContextWithClaude`) siguen dando lo mismo (su caracterización está aparte y no se editó).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, CLAUDE_MODEL: "m" }));

import { BraveSearchProvider } from "./BraveSearchProvider";
import { extraerContextoDetallado } from "./extractContextWithClaude";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  create.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("BraveSearchProvider.buscarDetallado", () => {
  it("éxito: ok con los resultados mapeados (vacío también es ok)", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ web: { results: [{ title: "a", url: "u", description: "<b>x</b>" }] } }) });
    expect(await new BraveSearchProvider("k").buscarDetallado("q")).toEqual({ ok: true, resultados: [{ title: "a", url: "u", snippet: "x", fecha: null }] });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
    expect(await new BraveSearchProvider("k").buscarDetallado("q")).toEqual({ ok: true, resultados: [] });
  });
  it("red, HTTP y JSON son fallos con su causa", async () => {
    fetchMock.mockRejectedValueOnce(new Error("x"));
    expect(await new BraveSearchProvider("k").buscarDetallado("q")).toEqual({ ok: false, causa: "red" });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) });
    expect(await new BraveSearchProvider("k").buscarDetallado("q")).toEqual({ ok: false, causa: "http", status: 429 });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw new Error("j"); } });
    expect(await new BraveSearchProvider("k").buscarDetallado("q")).toEqual({ ok: false, causa: "json" });
  });
});

describe("extraerContextoDetallado", () => {
  const S = [{ title: "T", url: "u", snippet: "s", fecha: null }];
  const resp = (text: string, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "text", text }] });
  it("sin resultados: ok negativo sin llamar al modelo", async () => {
    expect(await extraerContextoDetallado([], "electoral")).toEqual({ ok: true, resultado: { disponible: false, indicadores: [] } });
    expect(create).not.toHaveBeenCalled();
  });
  it("el modelo responde: ok con lo que dijo (también un negativo)", async () => {
    create.mockResolvedValueOnce(resp('{"disponible":false,"indicadores":[]}'));
    expect(await extraerContextoDetallado(S, "electoral")).toEqual({ ok: true, resultado: { disponible: false, indicadores: [] } });
  });
  it("fallo de la API: causa modelo; salida inesperada o ilegible: causa salida", async () => {
    create.mockRejectedValueOnce(new Error("529"));
    expect(await extraerContextoDetallado(S, "electoral")).toEqual({ ok: false, causa: "modelo", motivo: "api_error" });
    create.mockResolvedValueOnce(resp("{}", "max_tokens"));
    expect(await extraerContextoDetallado(S, "electoral")).toEqual({ ok: false, causa: "salida", motivo: "max_tokens" });
    create.mockResolvedValueOnce(resp("sin json"));
    expect(await extraerContextoDetallado(S, "electoral")).toEqual({ ok: false, causa: "salida", motivo: "sin_json" });
    create.mockResolvedValueOnce(resp("{roto}"));
    expect(await extraerContextoDetallado(S, "electoral")).toEqual({ ok: false, causa: "salida", motivo: "json_invalido" });
  });
  it("el motivo de un error de la API lleva solo el código HTTP, nunca el mensaje", async () => {
    create.mockRejectedValueOnce(Object.assign(new Error("secreto: sk-ant-123"), { status: 429 }));
    const r = await extraerContextoDetallado(S, "electoral");
    expect(r).toEqual({ ok: false, causa: "modelo", motivo: "api_429" });
    expect(JSON.stringify(r)).not.toContain("secreto");
  });
});
