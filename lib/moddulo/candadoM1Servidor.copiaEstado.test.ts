// C4c-0b-1b — la frase de la copia en «vincular»: solo para la ruta que registra, con la condición de la previa.
import { describe, expect, it } from "vitest";
import { decidirCandadoM1Servidor } from "./candadoM1Servidor";
import { FRASE_COPIA_HISTORIAL } from "./impactoM1";

const MAPA = { P: { code: "P" } };
const express = { linkedSource: { kind: "express", sourceId: "p1", payload: MAPA }, m1: { creadoEn: "t" } };
const lineas = (exp: unknown, accion: "vincular" | "nuevo_analisis", registraHistorial?: boolean) => {
  const d = decidirCandadoM1Servidor(exp as never, accion, { confirmar: false, huella: null, siempre: true, registraHistorial });
  return d.accion === "continuar" ? [] : d.lineas;
};
const conFrase = (l: string[]) => l.filter((x) => x.includes(FRASE_COPIA_HISTORIAL));

describe("frase de la copia", () => {
  it("con análisis y registro: aparece una vez", () => {
    expect(conFrase(lineas(express, "vincular", true))).toEqual([FRASE_COPIA_HISTORIAL]);
  });

  it("sin la marca (vincular desde Centinela hoy): no aparece", () => {
    expect(conFrase(lineas(express, "vincular"))).toEqual([]);
  });

  // C4c-0b-3: «Nuevo análisis» registra la previa (generate-m1-express), con la MISMA condición que «vincular».
  it("«Nuevo análisis» con registro: aparece una vez; sin la marca, no", () => {
    expect(conFrase(lineas(express, "nuevo_analisis", true))).toEqual([FRASE_COPIA_HISTORIAL]);
    expect(conFrase(lineas(express, "nuevo_analisis"))).toEqual([]);
  });
  it("«Nuevo análisis» con borrador que cabe: pegada a la línea de motores; sin nada que conservar, no aparece", () => {
    const l = lineas({ ...express, draftDVS: { m5: "x" } }, "nuevo_analisis", true);
    expect(l.filter((x) => x.startsWith("Se descartará el borrador de motores.") && x.endsWith(FRASE_COPIA_HISTORIAL))).toHaveLength(1);
    expect(conFrase(l)).toHaveLength(1);
    expect(conFrase(lineas({}, "nuevo_analisis", true))).toEqual([]);
  });

  it("sin nada que conservar: no aparece", () => {
    expect(conFrase(lineas({}, "vincular", true))).toEqual([]);
    expect(conFrase(lineas({ linkedSource: { kind: "T22", sourceId: "x" } }, "vincular", true))).toEqual([]);
  });

  it("con Reporte F2, la línea del reporte sigue al final", () => {
    const l = lineas({ ...express, dvs: { a: 1 } }, "vincular", true);
    expect(l.at(-2)).toBe(FRASE_COPIA_HISTORIAL);
    expect(l.at(-1)).toContain("Reporte F2");
  });
});
