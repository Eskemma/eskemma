// lib/moddulo/documentos/presupuesto.test.ts
import { describe, expect, it } from "vitest";
import { CAPACIDAD_CARACTERES, CARACTERES_POR_TOKEN, PRESUPUESTO_TOKENS_ENVIO, TOKENS_POR_PAGINA } from "./constantes";
import { calcularPresupuesto, paginasEquivalentes, tokensEstimados } from "./presupuesto";

describe("tokens y páginas", () => {
  it("tokens = techo(caracteres / CARACTERES_POR_TOKEN)", () => {
    expect(tokensEstimados(0)).toBe(0);
    expect(tokensEstimados(1)).toBe(1);
    expect(tokensEstimados(7)).toBe(2);
    expect(tokensEstimados(8)).toBe(3);
    expect(tokensEstimados(CAPACIDAD_CARACTERES)).toBe(300 * TOKENS_POR_PAGINA);
    expect(CARACTERES_POR_TOKEN).toBe(3.5);
  });
  it("páginas = redondeo(tokens / TOKENS_POR_PAGINA)", () => {
    expect(paginasEquivalentes(0)).toBe(0);
    expect(paginasEquivalentes(439)).toBe(0);
    expect(paginasEquivalentes(440)).toBe(1);
    expect(paginasEquivalentes(880 * 12)).toBe(12);
  });
  it("valores negativos o raros no producen números negativos", () => {
    expect(tokensEstimados(-5)).toBe(0);
    expect(paginasEquivalentes(-5)).toBe(0);
  });
});

describe("calcularPresupuesto", () => {
  it("sin documentos: cero y no se excede", () => {
    expect(calcularPresupuesto([])).toEqual({ documentos: 0, tokens: 0, paginas: 0, presupuesto: PRESUPUESTO_TOKENS_ENVIO, excede: false, exceso: 0 });
  });
  it("el presupuesto por defecto es el declarado (150 000)", () => expect(PRESUPUESTO_TOKENS_ENVIO).toBe(150_000));
  it("suma los tokens de cada documento (cada uno redondeado hacia arriba)", () => {
    const r = calcularPresupuesto([{ chars: 1 }, { chars: 1 }, { chars: 35 }]);
    expect(r.tokens).toBe(1 + 1 + 10);
    expect(r.documentos).toBe(3);
  });
  it("en el borde exacto NO se excede; un token más sí, y dice cuánto", () => {
    const justo = calcularPresupuesto([{ chars: PRESUPUESTO_TOKENS_ENVIO * CARACTERES_POR_TOKEN }]);
    expect(justo.tokens).toBe(PRESUPUESTO_TOKENS_ENVIO);
    expect(justo.excede).toBe(false);
    const pasa = calcularPresupuesto([{ chars: PRESUPUESTO_TOKENS_ENVIO * CARACTERES_POR_TOKEN + 1 }]);
    expect(pasa.excede).toBe(true);
    expect(pasa.exceso).toBe(1);
  });
  it("NO recorta ni descarta nada: un solo documento de 300 páginas ya pasa el presupuesto y se reporta tal cual", () => {
    const r = calcularPresupuesto([{ chars: CAPACIDAD_CARACTERES }]);
    expect(r.documentos).toBe(1);
    expect(r.excede).toBe(true);
    expect(r.tokens).toBe(300 * TOKENS_POR_PAGINA);
  });
  it("acepta otro presupuesto", () => expect(calcularPresupuesto([{ chars: 350 }], 50).excede).toBe(true));
  it("«≈ N páginas» sale del total", () => expect(calcularPresupuesto([{ chars: 880 * 3.5 * 10 }]).paginas).toBe(10));
});
