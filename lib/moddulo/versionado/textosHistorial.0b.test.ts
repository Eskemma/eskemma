// C4c-0b-1a — textos de los cuatro motivos nuevos, en F2 y en el catálogo general. F1 y F3 no cambian
// (`leerHistorial.f1f3.test.ts`, sin editar).
import { describe, expect, it } from "vitest";
import { TEXTO_POR_MOTIVO, tituloAccion } from "./textosHistorial";
import { TITULO_F2, tituloF2 } from "./textosHistorialF2";
import {
  MOTIVO_ACTUALIZACION_PESTEL,
  MOTIVO_ANALISIS_EXPRESS,
  MOTIVO_IMPORTACION_PESTEL,
  MOTIVO_VINCULO_SIN_ANALISIS,
} from "./m1Nuevo";

const CASOS: Array<[string, string, string]> = [
  [MOTIVO_IMPORTACION_PESTEL, "Análisis importado de PESTEL, la app del Hub Centinela", "Importó un análisis de PESTEL, la app del Hub Centinela"],
  [MOTIVO_ACTUALIZACION_PESTEL, "Análisis actualizado desde PESTEL, la app del Hub Centinela", "Actualizó el análisis desde PESTEL, la app del Hub Centinela"],
  [MOTIVO_VINCULO_SIN_ANALISIS, "Proyecto de PESTEL vinculado, todavía sin análisis", "Vinculó un proyecto de PESTEL, todavía sin análisis"],
  [MOTIVO_ANALISIS_EXPRESS, "Análisis nuevo generado con inteligencia artificial", "Generó un análisis nuevo con inteligencia artificial"],
];

describe("motivos nuevos", () => {
  it.each(CASOS)("%s", (motivo, f2, general) => {
    expect(TITULO_F2[motivo]).toBe(f2);
    expect(tituloF2({ motivo })).toBe(f2);
    expect(TEXTO_POR_MOTIVO[motivo]).toBe(general);
    expect(tituloAccion({ motivo })).toBe(general);
  });
});
