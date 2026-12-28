// H-V181 — tras un rechazo del servidor el chat devuelve texto Y archivos. Sin DOM (H-V58): lógica pura + prueba estática del cableado.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { restaurarSiVacio } from "./restaurarTrasRechazo";

const src = readFileSync("app/moddulo/components/ModduloChat.tsx", "utf8");
const rama = (desde: string, hasta: string) => {
  const i = src.indexOf(desde);
  return src.slice(i, src.indexOf(hasta, i));
};

describe("restaurarSiVacio", () => {
  it("lista vacía → devuelve los enviados (copia, no la misma referencia)", () => {
    const enviados = ["a", "b"];
    const r = restaurarSiVacio([], enviados);
    expect(r).toEqual(["a", "b"]);
    expect(r).not.toBe(enviados);
  });
  it("si la persona ya adjuntó algo mientras esperaba, NO se pisa", () => {
    expect(restaurarSiVacio(["nuevo"], ["a", "b"])).toEqual(["nuevo"]);
  });
  it("nada que restaurar (envío sin archivos) → sigue vacía", () => {
    expect(restaurarSiVacio([], [])).toEqual([]);
  });
  it("conserva los mismos objetos (los File originales), sin clonarlos", () => {
    const f = { name: "x.pdf" };
    expect(restaurarSiVacio([], [f])[0]).toBe(f);
  });
});

describe("ModduloChat — cableado de H-V181 (caracterización + arreglo)", () => {
  it("[caracterización] los archivos se suben al ENVIAR, con ruta nueva (uuid) cada vez, y la lista se vacía antes del fetch", () => {
    expect(src.indexOf("uploadMedia(file, path)")).toBeGreaterThan(src.indexOf("const sendMessage"));
    expect(src).toMatch(/attachments\/\$\{crypto\.randomUUID\(\)\}-\$\{file\.name\}/);
    expect(src.indexOf("setPendingFiles([])")).toBeLessThan(src.indexOf("await fetch(`/api/moddulo/chat/"));
  });
  it("guarda los File originales (no las rutas de Storage) antes de vaciar la lista", () => {
    expect(src).toMatch(/const archivosEnviados = hasFiles && user \? pendingFiles : \[\]/);
    expect(src.indexOf("const archivosEnviados")).toBeLessThan(src.indexOf("setPendingFiles([])"));
  });
  it("ante un rechazo con mensaje del servidor devuelve el texto Y los archivos, y no restaura rutas", () => {
    const r = rama("if (!response.ok) {", "if (!response.body)");
    expect(r).toMatch(/setInput\(\(actual\) => \(actual === "" \? textoEnviado : actual\)\)/);
    expect(r).toMatch(/setPendingFiles\(\(actual\) => restaurarSiVacio\(actual, archivosEnviados\)\)/);
    expect(r).not.toMatch(/storagePath/);
  });
  it("la restauración está solo dentro del rechazo con mensaje: no en el fallo de red ni en el aviso del modelo", () => {
    expect(src.match(/restaurarSiVacio\(/g)).toHaveLength(1);
    expect(rama("if (falloMensaje !== null)", "} catch (error) {")).not.toContain("setPendingFiles");
    expect(src.slice(src.indexOf("} catch (error) {"))).not.toContain("restaurarSiVacio");
  });
});

describe("H-V181 mini (a) — FASES_CHAT_REGISTRO = fases que montan el chat", () => {
  it("coincide con las páginas que importan ModduloChat", async () => {
    const { FASES_CHAT_REGISTRO } = await import("./documentos/pdf/lecturaCompartida");
    const fases = ["proposito", "exploracion", "investigacion"].filter((f) =>
      readFileSync(`app/moddulo/proyecto/[projectId]/${f}/page.tsx`, "utf8").includes("ModduloChat"),
    );
    expect([...FASES_CHAT_REGISTRO].sort()).toEqual(fases.sort());
  });
  it("ninguna otra página de fase monta el chat", async () => {
    const { readdirSync, existsSync } = await import("node:fs");
    const base = "app/moddulo/proyecto/[projectId]";
    const montan = readdirSync(base).filter((d) => existsSync(`${base}/${d}/page.tsx`) && readFileSync(`${base}/${d}/page.tsx`, "utf8").includes("<ModduloChat"));
    expect(montan.sort()).toEqual(["exploracion", "investigacion", "proposito"]);
  });
});
