// lib/design/contrasteContextoWeb.test.ts
// H-V112 — contraste de lo NUEVO del contexto electoral web: el modal de autorización y el botón y los textos del widget.
// Lee los tokens de app/globals.css. La vista con datos se movió tal cual del widget anterior (no se mide aquí).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UMBRAL_NO_TEXTO, UMBRAL_TEXTO, bloqueCss, componer, razonDeContraste, tokensDeCss, variablesDeCss } from "./contraste";

const css = readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8");
const t = tokensDeCss(css);
const token = (n: string): string => {
  if (!t[n]) throw new Error(`El token --color-${n} no existe en globals.css`);
  return t[n];
};
const oscuro = variablesDeCss(bloqueCss(css, ".dark,\n[data-theme=\"dark\"]"));
const DIALOGO_OSCURO = oscuro["surface-2"]; // #18324A
const CLARO = token("white-eske");

const pares: Array<{ nombre: string; frente: string; fondo: string; umbral: number }> = [
  { nombre: "modal: título claro", frente: token("black-eske"), fondo: CLARO, umbral: UMBRAL_TEXTO },
  { nombre: "modal: cuerpo claro (black-eske-10)", frente: token("black-eske-10"), fondo: CLARO, umbral: UMBRAL_TEXTO },
  { nombre: "modal: título oscuro (#EAF2F8)", frente: "#EAF2F8", fondo: DIALOGO_OSCURO, umbral: UMBRAL_TEXTO },
  { nombre: "modal: cuerpo oscuro (#C7D6E0)", frente: "#C7D6E0", fondo: DIALOGO_OSCURO, umbral: UMBRAL_TEXTO },
  { nombre: "modal: botón «Autorizar y buscar» (white-eske sobre bluegreen-eske)", frente: token("white-eske"), fondo: token("bluegreen-eske"), umbral: UMBRAL_TEXTO },
  { nombre: "modal: error claro (red-eske-60)", frente: token("red-eske-60"), fondo: CLARO, umbral: UMBRAL_TEXTO },
  { nombre: "modal: error oscuro (red-eske-10)", frente: token("red-eske-10"), fondo: DIALOGO_OSCURO, umbral: UMBRAL_TEXTO },
  { nombre: "modal: «Cancelar» claro (black-eske sobre gray-eske-20)", frente: token("black-eske"), fondo: token("gray-eske-20"), umbral: UMBRAL_TEXTO },
  { nombre: "modal: «Cancelar» oscuro (#EAF2F8 sobre white/10)", frente: "#EAF2F8", fondo: componer("#ffffff", DIALOGO_OSCURO, 0.1), umbral: UMBRAL_TEXTO },
  { nombre: "widget: botón «Buscar» claro (bluegreen-eske)", frente: token("bluegreen-eske"), fondo: CLARO, umbral: UMBRAL_TEXTO },
  { nombre: "widget: botón «Buscar» oscuro (blue-eske-30)", frente: token("blue-eske-30"), fondo: DIALOGO_OSCURO, umbral: UMBRAL_TEXTO },
  { nombre: "widget: texto atenuado claro (black-eske-10)", frente: token("black-eske-10"), fondo: CLARO, umbral: UMBRAL_TEXTO },
  { nombre: "widget: texto atenuado oscuro (#9AAEBE)", frente: "#9AAEBE", fondo: DIALOGO_OSCURO, umbral: UMBRAL_TEXTO },
  { nombre: "anillo de foco claro (bluegreen-eske)", frente: token("bluegreen-eske"), fondo: CLARO, umbral: UMBRAL_NO_TEXTO },
  { nombre: "anillo de foco oscuro (blue-eske-30)", frente: token("blue-eske-30"), fondo: DIALOGO_OSCURO, umbral: UMBRAL_NO_TEXTO },
];

describe("contraste del contexto electoral web (H-V112)", () => {
  it("el fondo oscuro de los diálogos es #18324A", () => expect(DIALOGO_OSCURO.toLowerCase()).toBe("#18324a"));
  it.each(pares.map((p) => [p.nombre, p] as const))("%s", (_n, p) => {
    expect(razonDeContraste(p.frente, p.fondo)).toBeGreaterThanOrEqual(p.umbral);
  });
});
