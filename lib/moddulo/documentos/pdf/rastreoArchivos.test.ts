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
  it("hay exactamente TRES entradas (registrar, desde 1a-1c-3b el chat y, TEMPORAL desde vista-previa-diag, la ruta de diagnóstico de vistas previas) y la llave de registrar cubre su ruta y solo esa", () => {
    expect(entradas).toHaveLength(3);
    expect(entradas.map(([k]) => k)).toContain("/api/diagnostico-vista-previa/pdf");
    const llaveRegistrar = entradas.find(([k]) => k.includes("registrar"))![0];
    expect(cubre(llaveRegistrar, rutaUrl)).toBe(true);
    expect(cubre(llaveRegistrar, rutaUrl.replace("registrar", "solicitar-subida"))).toBe(false);
  });
  it("1a-1c-3b: la llave del chat coincide con la ruta REAL del chat (con `*`, sin corchetes) y no cubre rutas ajenas; ambas rutas llevan la MISMA lista", () => {
    const llaveChat = entradas.find(([k]) => k.includes("/chat/"))![0];
    expect(llaveChat).toBe("/api/moddulo/chat/*");
    expect(existsSync(join(RAIZ, "app/api/moddulo/chat/[phaseId]/route.ts"))).toBe(true);
    expect(cubre(llaveChat, "/api/moddulo/chat/exploracion")).toBe(true);
    expect(cubre(llaveChat, "/api/moddulo/chat/proposito")).toBe(true);
    expect(cubre(llaveChat, "/api/moddulo/f2/generate-m1-express")).toBe(false);
    expect(cubre(llaveChat, "/api/fontana/chat")).toBe(false);
    expect(incluye[llaveChat]).toEqual(incluye[entradas.find(([k]) => k.includes("registrar"))![0]]);
    expect(readFileSync(join(RAIZ, "app/api/moddulo/chat/[phaseId]/route.ts"), "utf8")).toMatch(/leerAdjuntosDelChat\(attachments, \{ uid:/);
  });
  it("las llaves NO llevan corchetes (en un glob son una clase de caracteres y no coinciden con el texto «[projectId]»)", () => {
    for (const [k] of entradas) expect(k).not.toMatch(/[\[\]]/);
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
