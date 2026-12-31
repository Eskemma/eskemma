// docs-1b-C2 — Contraste de lo NUEVO de «Eliminar definitivamente»: texto de peligro de los botones de la lista, botón de confirmar del diálogo y el error dentro del diálogo. Lee los tokens de globals.css; mínimo 4.5:1 (texto).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UMBRAL_TEXTO, componer, razonDeContraste, tokensDeCss } from "./contraste";

const raiz = join(__dirname, "..", "..");
const t = tokensDeCss(readFileSync(join(raiz, "app", "globals.css"), "utf8"));
const tk = (n: string) => {
  if (!t[n]) throw new Error(`Falta --color-${n}`);
  return t[n];
};
const TARJETA_OSCURA = "#18324A"; // `dark:bg-[#18324A]` de la tarjeta, del diálogo y de los modales de la pantalla
const PAGINA_OSCURA = "#0B1620";
const lista = readFileSync(join(raiz, "app", "components", "shared", "documentos", "ListaDocumentos.tsx"), "utf8");
const dialogo = readFileSync(join(raiz, "app", "components", "shared", "documentos", "DialogoConfirmar.tsx"), "utf8");

describe("botones de peligro de la lista (borde y texto)", () => {
  it("claro: red-eske-60 sobre la tarjeta (white-eske), sobre la página (gray-eske-10) y con el hover red-eske/10, ≥ 4.5:1", () => {
    for (const fondo of [tk("white-eske"), tk("gray-eske-10"), componer(tk("red-eske"), tk("white-eske"), 0.1)]) expect(razonDeContraste(tk("red-eske-60"), fondo), fondo).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
  });
  it("oscuro: red-eske-10 sobre la tarjeta (#18324A) y sobre la página (#0B1620), ≥ 4.5:1", () => {
    for (const fondo of [TARJETA_OSCURA, PAGINA_OSCURA]) expect(razonDeContraste(tk("red-eske-10"), fondo), fondo).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
  });
  it("las clases usan EXACTAMENTE esos tokens", () => {
    expect(lista).toContain("border-red-eske-60 text-red-eske-60");
    expect(lista).toContain("dark:border-red-eske-10 dark:text-red-eske-10");
  });
});

describe("diálogo «Eliminar definitivamente»", () => {
  it("botón de confirmar: claro texto white-eske sobre red-eske-60; oscuro texto #0B1620 sobre red-eske-10, ≥ 4.5:1", () => {
    expect(razonDeContraste(tk("white-eske"), tk("red-eske-60"))).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
    expect(razonDeContraste(PAGINA_OSCURA, tk("red-eske-10"))).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
    expect(dialogo).toContain("bg-red-eske-60");
    expect(dialogo).toContain("text-white-eske");
    expect(dialogo).toContain("dark:bg-red-eske-10 dark:text-[#0B1620]");
  });
  it("el error dentro del diálogo (CAJA_ERROR) se lee sobre el panel blanco y sobre el panel oscuro", () => {
    expect(razonDeContraste(tk("red-eske-60"), componer(tk("red-eske"), tk("white-eske"), 0.1))).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
    expect(razonDeContraste(tk("red-eske-10"), componer(tk("red-eske"), TARJETA_OSCURA, 0.1))).toBeGreaterThanOrEqual(UMBRAL_TEXTO);
  });
});
