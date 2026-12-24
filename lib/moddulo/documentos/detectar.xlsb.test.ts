// lib/moddulo/documentos/detectar.xlsb.test.ts
import { describe, expect, it } from "vitest";
import { detectar } from "./detectar";
import { CT } from "./__tests__/fixtures/ooxmlPrueba";
import { crearZip } from "./__tests__/fixtures/zipPrueba";

const zip = (...nombres: string[]) => crearZip([{ nombre: "[Content_Types].xml", datos: Buffer.from(CT) }, ...nombres.map((n) => ({ nombre: n, datos: Buffer.from("x") }))]).buf;

describe("detectar: libro de Excel binario (.xlsb)", () => {
  it("un ZIP con xl/workbook.bin se rechaza con su propio motivo (no «formato no admitido»)", () => {
    expect(detectar(zip("xl/workbook.bin"))).toEqual({ ok: false, motivo: "formato_xlsb" });
  });
  it("un ZIP que no es de Office sigue siendo formato_no_admitido", () => {
    expect(detectar(zip("otra/cosa.txt"))).toEqual({ ok: false, motivo: "formato_no_admitido" });
  });
  it("un xlsx normal NO se confunde (aunque también traiga una parte binaria)", () => {
    expect(detectar(zip("xl/workbook.xml", "xl/vbaProject.bin"))).toMatchObject({ ok: true, tipo: "xlsx" });
  });
});
