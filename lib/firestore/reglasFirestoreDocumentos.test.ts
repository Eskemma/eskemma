// Guarda estática (sin emulador, solo TEXTO) de que las subcolecciones de documentos del proyecto son SOLO SERVIDOR: `documentos`, `documentosSubidas` y
// `documentosResumen` cuelgan de `moddulo_projects/{id}` y `firestore.rules` no tiene ni un `match` anidado ahí ni un comodín recursivo `{x=**}`, así que
// para un navegador todo está negado por defecto (el Admin SDK ignora las reglas). Mismo criterio que `reglasStorageModdulo.test.ts`.
// No ejecuta la regla: la comprobación REAL contra el servicio es de un bloque de verificación aparte.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export function normalizar(texto: string): string {
  return texto.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ").replace(/\s+/g, "");
}
/** Cuerpo normalizado de `match /<coleccion>/{x} { ... }` o null si no hay exactamente uno. */
export function cuerpoDe(reglas: string, coleccion: string): string | null {
  const n = normalizar(reglas);
  const m = [...n.matchAll(new RegExp(`match/${coleccion}/\\{[A-Za-z]+\\}\\{`, "g"))];
  if (m.length !== 1) return null;
  let i = m[0].index! + m[0][0].length;
  const desde = i;
  let nivel = 1;
  while (i < n.length && nivel > 0) {
    if (n[i] === "{") nivel++;
    else if (n[i] === "}") nivel--;
    i++;
  }
  return nivel === 0 ? n.slice(desde, i - 1) : null;
}

const reglas = readFileSync(join(__dirname, "../../firestore.rules"), "utf8");

describe("firestore.rules: las subcolecciones de documentos del proyecto son solo servidor", () => {
  it("no hay ningún comodín recursivo (`{x=**}`) en todo el archivo", () => {
    expect(normalizar(reglas)).not.toMatch(/\{[A-Za-z]+=\*\*\}/);
  });
  it("no hay ninguna regla para `documentos`, `documentosSubidas`, `documentosResumen`, `documentosEliminados` ni `documentosFreno` (denegadas por defecto)", () => {
    const n = normalizar(reglas);
    for (const c of ["documentos", "documentosSubidas", "documentosResumen", "documentosEliminados", "documentosFreno"]) expect(n).not.toContain(`match/${c}/`);
  });
  it("`documentosFreno` (colección de PRIMER nivel, 1a-1c-2) tampoco la expone ningún comodín: solo el Admin SDK la lee y la escribe", () => {
    const n = normalizar(reglas);
    expect(n).not.toMatch(/documentosFreno/);
    expect(n).not.toMatch(/\{[A-Za-z]+=\*\*\}/);
  });
  it("`moddulo_projects/{id}` tiene su bloque y NINGÚN `match` anidado", () => {
    const cuerpo = cuerpoDe(reglas, "moddulo_projects");
    expect(cuerpo).not.toBeNull();
    expect(cuerpo!).not.toContain("match/");
  });
  it("nada en el archivo concede acceso a una ruta que contenga `documentos` (ni por nombre)", () => {
    expect(normalizar(reglas)).not.toMatch(/documentos(Subidas|Resumen|Eliminados|Freno)?\//);
  });
  it("prueba del escáner: detecta un anidado, un comodín recursivo y un bloque ausente", () => {
    const mal = "match /moddulo_projects/{p} { allow read: if true; match /documentos/{d} { allow read: if true; } }";
    expect(cuerpoDe(mal, "moddulo_projects")).toContain("match/documentos/");
    expect(normalizar("match /x/{doc=**} { }")).toMatch(/\{[A-Za-z]+=\*\*\}/);
    expect(cuerpoDe("match /otra/{a} { }", "moddulo_projects")).toBeNull();
  });
});
