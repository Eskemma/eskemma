// lib/moddulo/documentos/claveDocumentos.test.ts — H-V166 DECIDIDO (Raúl, 26-12-24): «Informe.pdf» e «Informe.docx» son documentos DISTINTOS; la clave INCLUYE la extensión.
// Esta prueba FALLA si alguien cambia la constante o el valor por omisión de `nombreClave`: la clave se guarda en cada documento y entra en la huella de H-V157, así que
// cambiarla exigiría migrar datos.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLAVE_INCLUYE_EXTENSION } from "./constantes";
import { nombreClave } from "./nombres";

describe("H-V166: la clave de nombre incluye la extensión", () => {
  it("la constante es true", () => expect(CLAVE_INCLUYE_EXTENSION).toBe(true));
  it("por omisión «Informe.pdf», «Informe.docx» e «Informe.txt» tienen claves DISTINTAS", () => {
    const k = ["Informe.pdf", "Informe.docx", "Informe.txt"].map((n) => nombreClave(n));
    expect(new Set(k).size).toBe(3);
  });
  it("las mayúsculas, los acentos y los espacios repetidos no cuentan, pero la extensión sí", () => {
    expect(nombreClave("INFORME  final.PDF")).toBe(nombreClave("informe final.pdf"));
    expect(nombreClave("informe.pdf")).not.toBe(nombreClave("informe.docx"));
  });
  it("el código fuente de la constante no se cambió a mano (la línea es exactamente `= true`)", () => {
    const src = readFileSync(join(__dirname, "constantes.ts"), "utf8");
    expect(src).toMatch(/export const CLAVE_INCLUYE_EXTENSION = true;/);
  });
});
