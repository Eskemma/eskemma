// lib/moddulo/documentos/extraerPdf.memoria.test.ts — requisito c de 1a-0b: un fallo de MEMORIA nuestro no es «archivo dañado».
import { describe, expect, it, vi } from "vitest";
import { esFalloDeMemoria, extraerPdf, type PdfParseLike } from "./extraerPdf";

const con = (lanza: unknown) => {
  const destroy = vi.fn(async () => undefined);
  class P implements PdfParseLike { async getText(): Promise<never> { throw lanza; } destroy = destroy; }
  return { cargar: async () => ({ PDFParse: P }), destroy };
};
describe("extraerPdf: fallos de memoria", () => {
  it("un RangeError (asignación imposible) se RELANZA, no se vuelve pdf_danado, y aun así se libera la instancia", async () => {
    const c = con(new RangeError("Array buffer allocation failed"));
    await expect(extraerPdf(Buffer.from("x"), { cargar: c.cargar, registrar: () => undefined })).rejects.toBeInstanceOf(RangeError);
    expect(c.destroy).toHaveBeenCalledTimes(1);
  });
  it("también los códigos de Node de tamaño imposible", async () => {
    for (const code of ["ERR_BUFFER_TOO_LARGE", "ERR_STRING_TOO_LONG", "ERR_OUT_OF_MEMORY"]) {
      await expect(extraerPdf(Buffer.from("x"), { cargar: con(Object.assign(new Error("x"), { code })).cargar, registrar: () => undefined })).rejects.toThrow();
    }
  });
  it("cualquier OTRO error de pdf.js sigue siendo pdf_danado y la contraseña sigue siendo protegido", async () => {
    expect(await extraerPdf(Buffer.from("x"), { cargar: con(new Error("raro")).cargar, registrar: () => undefined })).toEqual({ ok: false, motivo: "pdf_danado" });
    expect(await extraerPdf(Buffer.from("x"), { cargar: con(Object.assign(new Error("pw"), { name: "PasswordException" })).cargar, registrar: () => undefined })).toEqual({ ok: false, motivo: "protegido" });
  });
  it("esFalloDeMemoria reconoce lo que debe y nada más", () => {
    expect(esFalloDeMemoria(new RangeError("x"))).toBe(true);
    for (const x of [new Error("x"), null, undefined, "RangeError", { name: "InvalidPDFException" }]) expect(esFalloDeMemoria(x)).toBe(false);
  });
});
