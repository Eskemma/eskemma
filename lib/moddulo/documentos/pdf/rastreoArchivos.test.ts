// lib/moddulo/documentos/pdf/rastreoArchivos.test.ts
// 1a-1c-2 (parte b): el hijo aislado es un SCRIPT que la ruta lanza con `node`, no algo que importe; el rastreo automático de Vercel no lo ve. `next.config.ts` lo incluye a mano
// (`outputFileTracingIncludes`). Esta prueba lee la configuración REAL: que la llave coincida con la ruta (con `*` y NO con `[projectId]`: en un glob los corchetes son una clase de
// caracteres) y que lo incluido cubra el script, lo que importa y los paquetes que carga. El efecto real se comprueba en el `.nft.json` tras `next build` (ver la guía).
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import nextConfig from "../../../../next.config";
import { PDF_HIJO_SCRIPT } from "../constantes";

const RAIZ = join(__dirname, "../../../..");
const RUTA = "app/api/moddulo/projects/[projectId]/documentos/registrar/route.ts";
const incluye = (nextConfig as { outputFileTracingIncludes?: Record<string, string[]> }).outputFileTracingIncludes ?? {};
const entradas = Object.entries(incluye);

/** ¿La llave (un glob con `*`) cubre la ruta `/api/.../registrar`? Solo se entiende `*` = un segmento, que es lo que usamos. */
const cubre = (llave: string, ruta: string) => new RegExp(`^${llave.replace(/[.+?^${}()|\\]/g, "\\$&").replace(/\*/g, "[^/]+")}$`).test(ruta);
const rutaUrl = "/" + RUTA.replace(/^app\//, "").replace(/\/route\.ts$/, "").replace("[projectId]", "p1");

describe("outputFileTracingIncludes del hijo de PDF", () => {
  it("hay exactamente una entrada y su llave cubre la ruta `registrar` (y solo esa)", () => {
    expect(entradas).toHaveLength(1);
    expect(cubre(entradas[0][0], rutaUrl)).toBe(true);
    expect(cubre(entradas[0][0], rutaUrl.replace("registrar", "solicitar-subida"))).toBe(false);
  });
  it("la llave NO lleva corchetes (en un glob son una clase de caracteres y no coinciden con el texto «[projectId]»)", () => {
    expect(entradas[0][0]).not.toMatch(/[\[\]]/);
  });
  it("la ruta que lanza el hijo existe y de verdad importa la ingesta (si deja de hacerlo, esta lista sobra)", () => {
    const fuente = readFileSync(join(RAIZ, RUTA), "utf8");
    expect(fuente).toMatch(/registrarSubida/);
  });
  const lista = entradas[0]?.[1] ?? [];
  it("incluye el script del hijo y lo que ese script importa", () => {
    expect(lista).toContain(`./${PDF_HIJO_SCRIPT}`);
    const dir = PDF_HIJO_SCRIPT.replace(/hijoPdf\.mjs$/, "");
    const importados = [...readFileSync(join(RAIZ, PDF_HIJO_SCRIPT), "utf8").matchAll(/from "\.\/([\w.]+\.mjs)"/g)].map((m) => `./${dir}${m[1]}`);
    expect(importados.length).toBeGreaterThanOrEqual(2); // nucleoPdf.mjs y protocoloPdf.mjs
    for (const i of importados) expect(lista, i).toContain(i);
  });
  it("incluye los paquetes que carga el hijo: pdf-parse, pdfjs-dist y el binario nativo (@napi-rs/canvas y su paquete por plataforma)", () => {
    for (const g of ["./node_modules/pdf-parse/**/*", "./node_modules/pdfjs-dist/**/*", "./node_modules/@napi-rs/canvas/**/*", "./node_modules/@napi-rs/canvas-*/**/*"]) expect(lista, g).toContain(g);
  });
  it("todo archivo explícito de la lista existe, y cada paquete incluido está instalado", () => {
    for (const x of lista.filter((g) => !g.includes("*"))) expect(existsSync(join(RAIZ, x)), x).toBe(true);
    for (const pkg of ["pdf-parse", "pdfjs-dist", "@napi-rs/canvas"]) expect(existsSync(join(RAIZ, "node_modules", pkg)), pkg).toBe(true);
  });
  it("las dependencias del hijo siguen siendo externas del empaquetado (el worker de pdf.js se perdería si Next las empaquetara: H-V149)", () => {
    const ext = (nextConfig as { serverExternalPackages?: string[] }).serverExternalPackages ?? [];
    expect(ext).toContain("pdf-parse");
    expect(ext).toContain("pdfjs-dist");
  });
});
