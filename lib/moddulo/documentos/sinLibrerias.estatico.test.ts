// lib/moddulo/documentos/sinLibrerias.estatico.test.ts
// Los lectores propios no deben depender de las librerías que se descartaron
// (consumen memoria sin límite con archivos grandes: ver el spike de docs-1a).
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const PROHIBIDAS = ["jszip", "mammoth", "exceljs", "unzipper", "adm-zip", "yauzl", "xlsx", "fast-xml-parser", "xml2js"];
const dir = __dirname;
const fuentes = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

function imports(src: string): string[] {
  const r: string[] = [];
  for (const m of src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) r.push(m[1]);
  for (const m of src.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)) r.push(m[1]);
  return r;
}

describe("lectores de documentos: sin librerías descartadas", () => {
  it("hay módulos que revisar", () => expect(fuentes.length).toBeGreaterThan(8));
  for (const f of fuentes) {
    it(`${f} no importa ${PROHIBIDAS.length} librerías prohibidas`, () => {
      const usados = imports(readFileSync(join(dir, f), "utf8")).map((s) => s.split("/")[0]);
      expect(usados.filter((u) => PROHIBIDAS.includes(u))).toEqual([]);
    });
  }
  it("el buscador de imports encuentra los tres estilos (prueba del escáner)", () => {
    expect(imports('import a from "jszip"; const b = await import("mammoth"); require("exceljs")')).toEqual(["jszip", "mammoth", "exceljs"]);
  });
});
