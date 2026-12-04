// C4c-0b-1b — lo que la pantalla dice cuando el import no pudo registrar el historial.
import { describe, expect, it } from "vitest";
import {
  TEXTO_IMPORT_HISTORIAL_COLISION,
  TEXTO_IMPORT_HISTORIAL_INCONSISTENTE,
  decidirConfirmacionImport,
  decidirFranjaImport,
} from "./sondeoCandado";

const r = (status: number, codigo = "historial_no_confirmado") => ({ tipo: "respuesta" as const, ok: false, status, codigo });

describe("historial_no_confirmado en el import", () => {
  it("409: invita a reintentar", () => {
    expect(decidirFranjaImport(r(409))).toEqual({ mensaje: TEXTO_IMPORT_HISTORIAL_COLISION, reintentable: true });
    expect(decidirConfirmacionImport(r(409))).toEqual({ tipo: "error", mensaje: TEXTO_IMPORT_HISTORIAL_COLISION, reintentable: true });
  });

  it("500: no insiste", () => {
    expect(decidirFranjaImport(r(500))).toEqual({ mensaje: TEXTO_IMPORT_HISTORIAL_INCONSISTENTE, reintentable: false });
  });

  it("los dos dicen que no se importó nada", () => {
    for (const t of [TEXTO_IMPORT_HISTORIAL_COLISION, TEXTO_IMPORT_HISTORIAL_INCONSISTENTE]) expect(t).toContain("No se importó nada");
  });

  it("otro 500 sigue siendo ambiguo, como antes", () => {
    expect(decidirFranjaImport(r(500, "otro")).mensaje).toContain("No se pudo CONFIRMAR la importación");
  });
});
