// C4c-0b-1b — la importación de respaldo de F2 (C7b) muestra SOLO el error del historial; lo demás, como antes.
// Prueba estática (sin DOM): el cableado se lee del código de la página.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(join(process.cwd(), "app/moddulo/proyecto/[projectId]/exploracion/page.tsx"), "utf8");
const i = src.indexOf("// C7b — Resolver pestProjectId");
const bloque = src.slice(i, src.indexOf("}, [isLoaded, projectId, pestAnalysisId, pestProjectId, mapaPESTEL]);", i));

describe("importación de respaldo", () => {
  it("compara el CÓDIGO del historial y lo lleva a la franja", () => {
    expect(bloque).toContain("fallo.error === CODIGO_HISTORIAL_NO_CONFIRMADO");
    expect(bloque).toContain("setErrorImport({ ...franja, pestAnalysisId, fuente: \"sync\" })");
    expect(bloque).toContain("r.clone().json()");
  });

  it("los demás errores se tratan como antes", () => {
    expect(bloque).toContain("if (!r.ok) return;");
    expect(bloque).toContain("if (r.status === 409) {");
    expect(bloque.match(/setErrorImport\(/g)).toHaveLength(1);
    expect(bloque).toContain("[C7b] import-pestel falló");
  });
});
