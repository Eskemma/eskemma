// h-v120 — el nombre de usuario NUNCA se registra, nunca va a un prompt y nunca es un identificador (pruebas estáticas, sin DOM).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function archivos(dir: string, salida: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) {
      if (e === "node_modules" || e === ".next") continue;
      archivos(p, salida);
    } else if (/\.(ts|tsx)$/.test(e) && !/\.test\./.test(e)) salida.push(p);
  }
  return salida;
}
const codigo = (f: string) => readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");

describe("userName de la sesión", () => {
  it("ningún console.* de los archivos que lo manejan lo imprime", () => {
    for (const f of ["lib/session.ts", "lib/moddulo/versionado/leerHistorial.ts", "app/api/moddulo/projects/[projectId]/historial/route.ts", "lib/usuario/nombreVisible.ts", "lib/moddulo/versionado/textosHistorial.ts"]) {
      for (const l of codigo(f).split("\n")) if (/console\./.test(l)) expect(l, f).not.toMatch(/userName|nombreQuienMira|nombre\b/);
    }
  });
  it("ningún módulo de prompts del modelo ni ruta del chat lee userName de la sesión (hoy no va a ningún prompt)", () => {
    const sospechosos = [...archivos("lib/ai"), ...archivos("app/api/moddulo/chat"), ...archivos("app/api/fontana/chat")];
    for (const f of sospechosos) expect(codigo(f), f).not.toMatch(/session\??\.userName|\.userName\b/);
  });
  it("el nombre de la sesión no se usa como clave ni como consulta en Moddulo (el identificador es el uid)", () => {
    for (const f of archivos("lib/moddulo")) {
      const c = codigo(f);
      expect(c, f).not.toMatch(/where\(\s*["']userName["']/);
      expect(c, f).not.toMatch(/session\??\.userName\s*(===|==|!==)/);
    }
  });
  it("lo único que lee `session.userName` en el servidor de Moddulo es la ruta del historial, y se lo pasa solo al lector", () => {
    const lectores = archivos("app/api").filter((f) => /session\??\.userName/.test(codigo(f)));
    expect(lectores).toEqual([join("app/api/moddulo/projects/[projectId]/historial/route.ts")]);
  });
  it("ya no existe ningún «Tú» rotulando a una persona en el historial (código de producción)", () => {
    for (const f of archivos("lib/moddulo/versionado")) expect(codigo(f), f).not.toMatch(/["'`]Tú["'`]|TEXTO_TU\b/);
  });
});
