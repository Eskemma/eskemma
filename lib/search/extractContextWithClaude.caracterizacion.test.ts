// lib/search/extractContextWithClaude.caracterizacion.test.ts
// H-V112 — caracterización de `extractContextWithClaude` tal como está en la base (d4a6357), escrita y verde ANTES de
// envolverla con `extraerContextoDetallado`. Ante cualquier fallo devuelve `{disponible:false, indicadores:[]}` (nunca
// lanza). El modelo es un doble: ninguna llamada real.
import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, CLAUDE_MODEL: "modelo-de-prueba" }));

import { extractContextWithClaude } from "./extractContextWithClaude";

const SNIPPETS = [{ title: "T", url: "https://a", snippet: "S", fecha: null }];
const NEGATIVO = { disponible: false, indicadores: [] };
const resp = (text: string, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "text", text }] });

beforeEach(() => {
  create.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("extractContextWithClaude (caracterización de la base)", () => {
  it("sin resultados de búsqueda: negativo y NO llama al modelo", async () => {
    expect(await extractContextWithClaude([], "electoral")).toEqual(NEGATIVO);
    expect(create).not.toHaveBeenCalled();
  });
  it("llama una vez con el modelo, max_tokens 1500 (electoral, H-V132; antes 800) y los resultados numerados", async () => {
    create.mockResolvedValue(resp('{"disponible":true,"indicadores":[]}'));
    await extractContextWithClaude(SNIPPETS, "electoral");
    expect(create).toHaveBeenCalledTimes(1);
    const p = create.mock.calls[0][0];
    expect(p.model).toBe("modelo-de-prueba");
    expect(p.max_tokens).toBe(1500);
    expect(p.system).toMatch(/^Eres un extractor de contexto electoral\./);
    expect(p.messages).toEqual([{ role: "user", content: "[1] T\nS\nURL: https://a" }]);
  });
  it("el tipo elige el sistema (económico por defecto)", async () => {
    create.mockResolvedValue(resp("{}"));
    await extractContextWithClaude(SNIPPETS);
    expect(create.mock.calls[0][0].system).toMatch(/^Eres un extractor de datos económicos\./);
  });
  it("devuelve el JSON del texto, aunque venga rodeado de prosa", async () => {
    const ind = { nombre: "n", valor: "v", fuente: "f", url: "u", fecha: null };
    create.mockResolvedValue(resp(`Aquí: {"disponible":true,"indicadores":[${JSON.stringify(ind)}]} fin`));
    expect(await extractContextWithClaude(SNIPPETS, "electoral")).toEqual({ disponible: true, indicadores: [ind] });
  });
  it("fallo del modelo (lanza): negativo, no lanza", async () => {
    create.mockRejectedValue(new Error("529"));
    expect(await extractContextWithClaude(SNIPPETS, "electoral")).toEqual(NEGATIVO);
  });
  it("stop_reason distinto de end_turn: negativo", async () => {
    create.mockResolvedValue(resp('{"disponible":true,"indicadores":[]}', "max_tokens"));
    expect(await extractContextWithClaude(SNIPPETS, "electoral")).toEqual(NEGATIVO);
  });
  it("sin JSON o JSON ilegible: negativo", async () => {
    create.mockResolvedValueOnce(resp("no hay datos"));
    expect(await extractContextWithClaude(SNIPPETS, "electoral")).toEqual(NEGATIVO);
    create.mockResolvedValueOnce(resp("{roto"));
    expect(await extractContextWithClaude(SNIPPETS, "electoral")).toEqual(NEGATIVO);
    create.mockResolvedValueOnce(resp("{ no: json }"));
    expect(await extractContextWithClaude(SNIPPETS, "electoral")).toEqual(NEGATIVO);
  });
});
