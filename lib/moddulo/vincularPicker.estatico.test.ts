// C4c-0b — sin DOM: fija el cableado del selector «Vincular con análisis independiente» de F2.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("app/moddulo/proyecto/[projectId]/exploracion/page.tsx", "utf8");
const picker = src.slice(src.indexOf("function LinkExistingPestelModal"), src.indexOf("function BackPropagationModal"));

describe("selector de F2", () => {
  it("antes de la respuesta del servidor usa el texto neutro; después, las líneas y la rama del servidor", () => {
    expect(picker).toContain('? textoModalM1("vincular", impacto, { nombre: m1Target.nombre, lineasServidor: m1Server.lineas, sinAnalisis: m1Server.sinAnalisis })');
    expect(picker).toContain(": textoPrimerPasoVincular(m1Target.nombre)");
    expect(picker).toContain("sinAnalisis: err.sinAnalisis === true");
  });
  it("las razones de origen se muestran en la lista (cierra el paso de confirmación)", () => {
    expect(picker).toMatch(/if \(razonesOrigen\) \{\s*setM1Target\(null\);\s*setM1Server\(null\);\s*setLinkError\(mensajeOrigenSinConfirmacionEnSelector\(razonesOrigen\)\);/);
  });
});
