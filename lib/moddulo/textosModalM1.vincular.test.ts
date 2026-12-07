import { describe, expect, it } from "vitest";
import { estadoImpactoDesdePantalla, mensajeOrigenSinConfirmacionEnSelector, textoModalM1, textoPrimerPasoVincular } from "./textosModalM1";

const e = (conAnalisis: boolean) => estadoImpactoDesdePantalla({
  estado: conAnalisis ? "aprobado" : "sin_m1_con_restos", aprobacionValida: conAnalisis, dimensionesEditadas: conAnalisis ? ["P"] : [],
  totalDimensiones: 6, motoresAprobados: ["M2"], hayBorrador: true, hayDvs: true,
});

describe("primer paso de «Vincular con análisis independiente» (C4c-0b)", () => {
  it("no promete importación, pérdidas ni copia", () => {
    const t = textoPrimerPasoVincular("Mi PESTEL");
    expect(t.lineas).toEqual([]);
    expect(t.cierre).toBeNull();
    const todo = [t.titulo, ...t.intro, t.confirmar].join(" ");
    expect(todo).not.toMatch(/importar|importará|copia|historial|perder|descartar/i);
    expect(todo).toContain("«Mi PESTEL»");
    expect(todo).toContain("PESTEL, la app del Hub Centinela");
  });
});

describe("confirmación sin análisis", () => {
  it("con análisis actual", () => {
    const t = textoModalM1("vincular", e(true), { sinAnalisis: true, lineasServidor: ["x"] });
    expect(t.titulo).toBe("¿Vincular sin análisis?");
    expect(t.intro).toEqual(["No se encontró un análisis en ese proyecto de PESTEL, la app del Hub Centinela. Se vinculará y se quitará el análisis actual de este proyecto."]);
    expect(t).toMatchObject({ lineas: ["x"], cierre: null, confirmar: "Vincular" });
  });
  it("sin análisis actual", () => {
    expect(textoModalM1("vincular", e(false), { sinAnalisis: true }).intro).toEqual(["No se encontró un análisis en ese proyecto de PESTEL, la app del Hub Centinela. Se vinculará; no se importará nada."]);
  });
  it("sin la marca, el texto de siempre", () => {
    expect(textoModalM1("vincular", e(true), { nombre: "N" }).titulo).toBe("¿Reemplazar el análisis actual por el de Centinela?");
  });
});

describe("H-V123: el selector de F2 dice por qué no vinculó", () => {
  it("incluye las razones del servidor", () => {
    const m = mensajeOrigenSinConfirmacionEnSelector([{ tipo: "no_aprobado" }, { tipo: "sesgos_sin_revisar", cantidad: 2 }] as never);
    expect(m.startsWith("No se vinculó nada: este análisis pide una confirmación que esta ventana todavía no ofrece. ")).toBe(true);
    expect(m.length).toBeGreaterThan(120);
    expect(m).not.toContain("undefined");
  });
});
