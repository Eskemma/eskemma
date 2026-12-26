// lib/moddulo/documentos/pdf/lecturaAislada.estatico.test.ts
// O3 (1a-1c-2): el camino EN PROCESO para leer PDF no existe para la app. Se vigila leyendo el código fuente de TODO el repo (no solo de `documentos/`).
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const RAIZ = join(__dirname, "../../../..");
const documentos = join(__dirname, "..");

/** Archivos .ts/.tsx/.mjs de producción (sin pruebas, fixtures ni node_modules) de las carpetas que contienen código de la app. */
function produccion(dir: string, salida: string[] = []): string[] {
  for (const nombre of readdirSync(dir)) {
    if (["node_modules", ".next", ".git", "__fixtures__", "__tests__", "functions", "docs", "scripts"].includes(nombre)) continue;
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) produccion(ruta, salida);
    else if (/\.(ts|tsx|mjs)$/.test(nombre) && !/\.test\.(ts|tsx)$/.test(nombre) && !nombre.endsWith(".d.ts") && !nombre.endsWith(".d.mts")) salida.push(ruta);
  }
  return salida;
}
const quitaComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const rel = (r: string) => relative(RAIZ, r).split(sep).join("/");

describe("la ingesta de PDF usa la lectura aislada (O3)", () => {
  it("ingerir.ts importa y llama a leerPdfAislado", () => {
    const c = quitaComentarios(readFileSync(join(documentos, "ingerir.ts"), "utf8"));
    expect(c).toMatch(/from "\.\/pdf\/leerPdfAislado"/);
    expect(c).toMatch(/leerPdfAislado\(/);
  });
  it("ingerir.ts NO importa extraerPdf ni lo llama", () => {
    const c = quitaComentarios(readFileSync(join(documentos, "ingerir.ts"), "utf8"));
    expect(c).not.toMatch(/extraerPdf/);
    expect(c).not.toMatch(/pdf-parse|pdfjs-dist/);
  });
  it("ningún archivo de producción fuera de documentos/pdf/ y del propio extraerPdf.ts importa el lector en proceso", () => {
    const todos = [...produccion(join(RAIZ, "lib")), ...produccion(join(RAIZ, "app")), ...produccion(join(RAIZ, "context")), ...produccion(join(RAIZ, "utils"))];
    expect(todos.length).toBeGreaterThan(500); // el escáner ve el repo de verdad
    const infractores = todos.filter((f) => {
      const r = rel(f);
      if (r === "lib/moddulo/documentos/extraerPdf.ts" || r.startsWith("lib/moddulo/documentos/pdf/")) return false;
      return /from\s+["'][^"']*\/extraerPdf["']|import\(["'][^"']*\/extraerPdf["']\)|require\(["'][^"']*\/extraerPdf["']\)/.test(quitaComentarios(readFileSync(f, "utf8")));
    });
    expect(infractores.map(rel)).toEqual([]);
  });
  it("el escáner detecta un import en proceso (prueba del propio escáner)", () => {
    const malo = 'import { extraerPdf } from "./extraerPdf";\nconst x = 1;';
    expect(/from\s+["'][^"']*\/extraerPdf["']/.test(quitaComentarios(malo))).toBe(true);
    expect(/from\s+["'][^"']*\/extraerPdf["']/.test(quitaComentarios('// import { extraerPdf } from "./extraerPdf";'))).toBe(false);
  });
  it("fuera de pdf/, nadie más que extraerPdf.ts menciona pdf-parse (el lector en proceso solo vive ahí)", () => {
    const con = produccion(documentos)
      .filter((f) => !rel(f).startsWith("lib/moddulo/documentos/pdf/"))
      .filter((f) => /["']pdf-parse["']/.test(quitaComentarios(readFileSync(f, "utf8"))));
    expect(con.map(rel)).toEqual(["lib/moddulo/documentos/extraerPdf.ts"]);
  });
  it("el script del hijo existe donde lo busca la lectura aislada", () => expect(existsSync(join(__dirname, "hijoPdf.mjs"))).toBe(true));
  it("ningún archivo de producción de documentos/ arma una ruta con path.join/resolve sobre process.cwd() (el rastreo de Next lo lee como «todo el proyecto»: 22 479 archivos en la función)", () => {
    const malos = produccion(documentos).filter((f) => /\.(join|resolve)\([^)]*process\.cwd\(\)/.test(quitaComentarios(readFileSync(f, "utf8"))));
    expect(malos.map(rel)).toEqual([]);
    expect(/\.(join|resolve)\([^)]*process\.cwd\(\)/.test("const x = path.join(process.cwd(), A)")).toBe(true); // prueba del escáner
    expect(/\.(join|resolve)\([^)]*process\.cwd\(\)/.test('require("node:path").join(deps.cwd ?? process.cwd(), A)')).toBe(true);
  });
});
