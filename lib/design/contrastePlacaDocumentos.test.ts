// docs-1b-B2 — contraste del encabezado del listado de documentos sobre su placa (bg-blue-eske/10 sobre el fondo de la página). Lee los tokens de globals.css; mínimo 4.5:1 (texto).
// Fondo real de la página de Moddulo: claro `bg-gray-eske-10`; oscuro `dark:bg-[#0B1620]` (layout.tsx del proyecto). Se prueba también sobre white-eske por si la página cambia de fondo.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UMBRAL_TEXTO, componer, razonDeContraste, tokensDeCss } from "./contraste";

const css = readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8");
const t = tokensDeCss(css);
const tk = (n: string) => {
  if (!t[n]) throw new Error(`Falta --color-${n}`);
  return t[n];
};
const layout = readFileSync(join(__dirname, "..", "..", "app", "moddulo", "proyecto", "[projectId]", "layout.tsx"), "utf8");
const FONDO_OSCURO = (layout.match(/dark:bg-\[(#[0-9A-Fa-f]{6})\]/) ?? [])[1];

describe("encabezado del listado sobre su placa", () => {
  it("el fondo oscuro de la página sale del layout (no se inventa)", () => expect(FONDO_OSCURO?.toUpperCase()).toBe("#0B1620"));
  it("claro: bluegreen-eske (peso medio, B3) sobre blue-eske/10 sobre la página (gray-eske-10) y sobre white-eske, ≥ 4.5:1", () => {
    for (const pagina of [tk("gray-eske-10"), tk("white-eske")]) {
      const r = razonDeContraste(tk("bluegreen-eske"), componer(tk("blue-eske"), pagina, 0.1));
      expect(r, pagina).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
    }
  });
  it("oscuro: blue-eske-30 sobre blue-eske/10 sobre la página oscura (#0B1620) y sobre la tarjeta (#18324A), ≥ 4.5:1", () => {
    for (const pagina of [FONDO_OSCURO, "#18324A"]) {
      const r = razonDeContraste(tk("blue-eske-30"), componer(tk("blue-eske"), pagina, 0.1));
      expect(r, pagina).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
    }
  });
  it("las clases de la placa usan EXACTAMENTE esos tokens", () => {
    const l = readFileSync(join(__dirname, "..", "..", "app", "components", "shared", "documentos", "ListaDocumentos.tsx"), "utf8");
    expect(l).toContain("bg-blue-eske/10");
    expect(l).toContain("text-bluegreen-eske dark:text-blue-eske-30");
  });
});
