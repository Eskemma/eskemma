import { describe, expect, it } from "vitest";
import { destinosVolverF2DeFila } from "./estadoVolverF2";
import { rotuloVersionF2 } from "./textosHistorialF2";

const fila = (motivo: string) => ({ motivo, artefactos: [{ nombre: "f2M1", vigente: false, recuperable: "completo", versionId: "f2M1__000002", n: 2 }] }) as never;

describe("fila «vinculado, todavía sin análisis» (C4c-0b)", () => {
  it("no ofrece volver a esa versión (no tiene mapa)", () => {
    expect(destinosVolverF2DeFila(fila("vinculo_sin_analisis"), true)).toEqual([]);
    expect(destinosVolverF2DeFila(fila("importacion_pestel"), true)).toHaveLength(1);
  });
  it("se rotula sin análisis", () => {
    expect(rotuloVersionF2(fila("vinculo_sin_analisis"))).toBe("Versión 2 (sin análisis)");
  });
});
