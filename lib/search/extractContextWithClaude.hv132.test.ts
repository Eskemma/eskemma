// lib/search/extractContextWithClaude.hv132.test.ts
// H-V132 (ronda ABCD) — la extracción ya no se corta con 7 resultados: 1500 tokens para electoral, economic y legal,
// 800 para geographic; el prompt electoral pide como máximo 6 indicadores (solo ese); y el contrato viejo, que oculta la
// falla como «sin datos», deja una línea con el motivo. El modelo es un doble: ninguna llamada real.
import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, CLAUDE_MODEL: "modelo-de-prueba" }));

import { extractContextWithClaude, extraerContextoDetallado, maxTokensDeExtraccion } from "./extractContextWithClaude";

const S = [{ title: "T", url: "https://a", snippet: "S", fecha: null }];
const resp = (text: string, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "text", text }] });

beforeEach(() => {
  create.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("límite de salida por tipo", () => {
  it("la tabla: 1500 electoral, economic y legal; 800 geographic; un tipo desconocido usa el económico", () => {
    expect(maxTokensDeExtraccion("electoral")).toBe(1500);
    expect(maxTokensDeExtraccion("economic")).toBe(1500);
    expect(maxTokensDeExtraccion("legal")).toBe(1500);
    expect(maxTokensDeExtraccion("geographic")).toBe(800);
    expect(maxTokensDeExtraccion("otro")).toBe(1500);
  });
  it("cada tipo manda su límite al modelo", async () => {
    for (const [tipo, esperado] of [["electoral", 1500], ["economic", 1500], ["legal", 1500], ["geographic", 800]] as const) {
      create.mockResolvedValue(resp("{}"));
      await extraerContextoDetallado(S, tipo);
      expect(create.mock.calls.at(-1)![0].max_tokens, tipo).toBe(esperado);
    }
  });
});

describe("tope de 6 indicadores solo en el prompt electoral", () => {
  it("el prompt electoral lo pide; los de economic, legal y geographic no lo piden", async () => {
    const sistema: Record<string, string> = {};
    for (const tipo of ["electoral", "economic", "legal", "geographic"]) {
      create.mockResolvedValue(resp("{}"));
      await extraerContextoDetallado(S, tipo);
      sistema[tipo] = create.mock.calls.at(-1)![0].system;
    }
    expect(sistema.electoral).toContain("Devuelve como máximo 6 indicadores");
    for (const tipo of ["economic", "legal", "geographic"]) expect(sistema[tipo], tipo).not.toMatch(/máximo 6 indicadores/);
  });
});

describe("el contrato viejo deja rastro de la falla", () => {
  it("un corte por max_tokens devuelve «sin datos» (sin cambio) y registra tipo, etapa y motivo, sin contenido", async () => {
    create.mockResolvedValue(resp('{"disponible":true,"indicadores":[{"nombre":"SECRETO-DEL-SNIPPET"}', "max_tokens"));
    expect(await extractContextWithClaude(S, "economic")).toEqual({ disponible: false, indicadores: [] });
    const avisos = vi.mocked(console.warn).mock.calls.map((c) => c.join(" "));
    expect(avisos).toContain("[extractContextWithClaude] extraccion_fallida tipo=economic etapa=salida motivo=max_tokens");
    expect(avisos.join("\n")).not.toContain("SECRETO-DEL-SNIPPET");
  });
  it("sin falla no registra nada", async () => {
    create.mockResolvedValue(resp('{"disponible":true,"indicadores":[]}'));
    await extractContextWithClaude(S, "electoral");
    expect(console.warn).not.toHaveBeenCalled();
  });
});
