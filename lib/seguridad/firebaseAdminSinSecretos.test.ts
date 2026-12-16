// C4C-FA (H-V60) — `lib/firebase-admin.ts` no imprime identificadores de la credencial ni el objeto de error de la inicialización.
// Prueba estática (el módulo inicializa Firebase al cargarse, así que no se importa).
import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const RUTA = "lib/firebase-admin.ts";
const fuente = readFileSync(RUTA, "utf8");

/** Las llamadas console.* del archivo con el texto de sus argumentos (los comentarios no cuentan). */
export function llamadasConsola(texto: string): { metodo: string; args: string[]; linea: number }[] {
  const sf = ts.createSourceFile("x.ts", texto, ts.ScriptTarget.Latest, true);
  const salida: { metodo: string; args: string[]; linea: number }[] = [];
  (function visitar(n: ts.Node) {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.expression.getText() === "console") {
      salida.push({
        metodo: n.expression.name.text,
        args: n.arguments.map((a) => a.getText()),
        linea: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1,
      });
    }
    ts.forEachChild(n, visitar);
  })(sf);
  return salida;
}

const PROHIBIDO = /process\.env|PROJECT_ID|CLIENT_EMAIL|PRIVATE_KEY|project_id|client_email|private_key|serviceAccount|projectId|clientEmail|privateKey|credential/i;

describe("lib/firebase-admin.ts no imprime la credencial", () => {
  it("hay llamadas console.* (la prueba no es vacía)", () => {
    expect(llamadasConsola(fuente).length).toBeGreaterThan(3);
  });
  it("ninguna llamada console.* menciona variables de entorno ni campos de la credencial", () => {
    const malas = llamadasConsola(fuente).filter((c) => c.args.some((a) => PROHIBIDO.test(a)));
    expect(malas.map((c) => `${c.metodo}@${c.linea}`)).toEqual([]);
  });
  it("ninguna llamada console.* recibe un `error` suelto (su mensaje puede citar la llave)", () => {
    const malas = llamadasConsola(fuente).filter((c) => c.args.some((a) => /^(error|err|e)$/.test(a.trim())));
    expect(malas.map((c) => `${c.metodo}@${c.linea}`)).toEqual([]);
  });
  it("el catch no vuelve a lanzar el error original de `cert()` (solo el propio, que nombra variables)", () => {
    const catchBloque = fuente.slice(fuente.indexOf("} catch (error) {"));
    const lanzamientos = catchBloque.match(/throw [^;]+;/g) ?? [];
    expect(lanzamientos.some((t) => /^throw error;$/.test(t))).toBe(true); // solo en la rama de ConfigFaltanteError
    expect((catchBloque.match(/throw error;/g) ?? []).length).toBe(1);
    expect(catchBloque).toMatch(/error instanceof ConfigFaltanteError\) \{[\s\S]*?throw error;[\s\S]*?\}/);
    expect(lanzamientos.some((t) => /^throw new Error\(`\[firebase-admin\] No se pudo inicializar/.test(t))).toBe(true);
  });
  it("el código del error solo se registra si tiene la forma estándar «area/codigo»", () => {
    expect(fuente).toMatch(/\/\^\[a-z-\]\+\\\/\[a-z-\]\+\$\/\.test\(codigoBruto\)/);
  });
});

describe("el escáner de la prueba detecta lo prohibido (no pasa en vacío)", () => {
  it("reconoce las tres líneas originales y el `error` suelto", () => {
    const viejo = [
      "console.log('Project ID:', process.env.FIREBASE_PROJECT_ID);",
      "console.log('Client Email:', process.env.FIREBASE_CLIENT_EMAIL);",
      "console.log('len', process.env.FIREBASE_PRIVATE_KEY?.length);",
      "console.error('x', error);",
    ].join("\n");
    const c = llamadasConsola(viejo);
    expect(c.filter((x) => x.args.some((a) => PROHIBIDO.test(a)))).toHaveLength(3);
    expect(c.filter((x) => x.args.some((a) => /^(error|err|e)$/.test(a.trim())))).toHaveLength(1);
  });
});
