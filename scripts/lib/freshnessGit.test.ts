// scripts/lib/freshnessGit.test.ts
// H-V159: `git show <ref>:<archivo>` de un archivo de más de 1 MiB lanzaba ENOBUFS (límite por defecto de `execFileSync`) y el detector de
// frescura respondía «no se pudo leer CLAUDE.md en HEAD» en las 10 entradas cuando CLAUDE.md creció por encima de ese tamaño.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gitShowFile } from "./freshnessGit";

const RAIZ = join(__dirname, "../..");
const UN_MIB = 1024 * 1024;

describe("freshnessGit", () => {
  it("lee de git un archivo de MÁS de 1 MiB sin lanzar (el límite por defecto de execFileSync lo rechazaría)", () => {
    // El archivo versionado más grande del repo (se calcula, no se fija un nombre): debe pasar de 1 MiB para que la prueba tenga sentido.
    const archivos = execFileSync("git", ["ls-files", "-z"], { cwd: RAIZ, encoding: "utf-8", maxBuffer: 64 * UN_MIB }).split("\0").filter(Boolean).filter((f) => existsSync(join(RAIZ, f))); // sin los versionados que se borraron en el árbol y aún no se commitean
    const mayor = archivos
      .map((f) => ({ f, bytes: statSync(join(RAIZ, f)).size }))
      .sort((a, b) => b.bytes - a.bytes)[0];
    expect(mayor.bytes, "debe haber un archivo versionado de más de 1 MiB para ejercitar el límite").toBeGreaterThan(UN_MIB);
    // Con el límite por defecto esta misma lectura lanza: se comprueba para que la prueba falle si deja de ejercitarlo.
    expect(() => execFileSync("git", ["show", `HEAD:${mayor.f}`], { cwd: RAIZ, encoding: "utf-8" })).toThrow();
    expect(() => gitShowFile("HEAD", mayor.f)).not.toThrow();
  });

  it("todas las lecturas de git del módulo declaran maxBuffer (ninguna depende del límite por defecto)", () => {
    const fuente = readFileSync(join(__dirname, "freshnessGit.ts"), "utf8");
    const llamadas = fuente.match(/execFileSync\(/g) ?? [];
    const conTope = fuente.match(/maxBuffer:\s*MAX_BUFFER/g) ?? [];
    expect(llamadas.length).toBeGreaterThan(0);
    // `import { execFileSync }` no lleva paréntesis; cada llamada real debe llevar su tope.
    expect(conTope.length).toBe(llamadas.length);
  });
});
