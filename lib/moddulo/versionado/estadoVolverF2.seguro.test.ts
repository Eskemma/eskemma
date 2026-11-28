// C4c-2a — los módulos puros de «Volver» de F2 son importables desde un componente de CLIENTE: nada de `node:crypto`, Admin
// SDK, `Buffer`, `registrar`, `huella` ni red. `next build` NO detecta esa fuga (medido en C1a), así que lo guarda esta
// prueba estática. PARALELA a `estadoPanelHistorial.seguro.test.ts` (de F3, sin tocar).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const leer = (rel: string) => readFileSync(join(__dirname, "..", "..", "..", rel), "utf8").replace(/^\s*\/\/.*$/gm, "");
const imports = (src: string) => [...src.matchAll(/^\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);

const PERMITIDOS: Record<string, string[]> = {
  "lib/moddulo/versionado/estadoVolverF2.ts": [
    "@/lib/moddulo/guardadoHonesto", "@/lib/moddulo/versionado/estadoVolver", "@/lib/moddulo/versionado/textosVolverF2", "@/lib/versionado/lectura",
  ],
  "lib/moddulo/versionado/textosVolverF2.ts": [],
  "lib/moddulo/borradorCopia.ts": ["@/lib/versionado/tipos"],
};

describe("módulos puros de «Volver» de F2: importables desde el cliente", () => {
  for (const [archivo, permitidos] of Object.entries(PERMITIDOS)) {
    it(`${archivo} solo importa ${permitidos.length ? permitidos.join(", ") : "nada"}`, () => {
      const src = leer(archivo);
      for (const i of imports(src)) expect(permitidos, `importa ${i}`).toContain(i);
      expect(src).not.toMatch(/node:crypto|node:fs|firebase-admin|require\(|\bfetch\(|\bBuffer\b/);
    });
  }
  it("`restaurarF2.ts` (solo servidor) re-exporta las plantillas de éxito desde el módulo cliente-seguro: una sola fuente", () => {
    const src = readFileSync(join(__dirname, "restaurarF2.ts"), "utf8");
    expect(src).toMatch(/export \{ TEXTO_EXITO_COPIA_CON_FECHA, TEXTO_EXITO_COPIA_SIN_FECHA \} from "@\/lib\/moddulo\/versionado\/textosVolverF2"/);
    expect(src).not.toMatch(/export const TEXTO_EXITO_COPIA/);
  });
  it("el cableado de F3 NO se tocó: `estadoVolver.ts` no menciona f2M1 ni la acción de F2", () => {
    const src = leer("lib/moddulo/versionado/estadoVolver.ts");
    expect(src).not.toMatch(/f2M1|volver_a_version_f2|desvinculacion/);
  });
  it("`destinosVolverDeFila` de F3 sigue SIN ofrecer botón en filas f2M1 (aserción paralela, no se amplía el guard de F3)", async () => {
    const { destinosVolverDeFila } = await import("./estadoVolver");
    const fila = {
      revisionN: 1, eventoId: "e", en: null, quien: "x", tipo: "t", titulo: "t", detalleTexto: null, motivo: null, esVigente: false, derivaAntes: false,
      posteriorALaLectura: false, recuperable: "completo",
      artefactos: [{ nombre: "f2M1", etiqueta: "x", versionId: "f2M1__000001", vigente: false, recuperable: "completo" }],
    } as never;
    expect(destinosVolverDeFila(fila, true)).toEqual([]);
  });
});
