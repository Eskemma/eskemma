// lib/moddulo/documentos/pdf/entornoHijo.test.ts — el hijo no hereda NADA del padre salvo una lista blanca mínima.
import { describe, expect, it } from "vitest";
import { banderaPermisoNode, construirArgumentosHijo, construirEntornoHijo, VARIABLES_PERMITIDAS, VARIABLES_PROHIBIDAS } from "./entornoHijo";

describe("entorno del hijo", () => {
  const padre = {
    NODE_OPTIONS: "--require /var/runtime/hook.js",
    NODE_PATH: "/x",
    ANTHROPIC_API_KEY: "sk-sintetico-no-real",
    FIREBASE_PRIVATE_KEY: "-----BEGIN SINTETICO-----",
    INTERNAL_API_SECRET: "secreto-sintetico",
    PATH: "/usr/bin",
    HOME: "/root",
    LANG: "es_MX.UTF-8",
    TZ: "America/Mexico_City",
  };
  it("solo pasa la lista blanca y NINGÚN secreto ni NODE_OPTIONS", () => {
    const e = construirEntornoHijo(padre);
    expect(e).toEqual({ LANG: "es_MX.UTF-8", TZ: "America/Mexico_City" });
    for (const k of VARIABLES_PROHIBIDAS) expect(e).not.toHaveProperty(k);
    expect(JSON.stringify(e)).not.toMatch(/sk-|SINTETICO|secreto/i);
  });
  it("la lista blanca nunca incluye una prohibida", () => {
    for (const k of VARIABLES_PERMITIDAS) expect((VARIABLES_PROHIBIDAS as readonly string[]).includes(k)).toBe(false);
  });
  it("valores raros (largos, con símbolos) no pasan", () => {
    expect(construirEntornoHijo({ LANG: "x".repeat(65), TZ: "a b; rm -rf /" })).toEqual({});
    expect(construirEntornoHijo({ LANG: "" })).toEqual({});
  });
  it("sin variables → entorno vacío (el hijo arranca igual)", () => expect(construirEntornoHijo({})).toEqual({}));
});

describe("bandera del modelo de permisos por VERSIÓN de Node", () => {
  const tabla: [string, ReturnType<typeof banderaPermisoNode>][] = [
    ["v22.16.0", "--experimental-permission"],
    ["22.13.0", "--experimental-permission"],
    ["v22.12.9", null],
    ["v23.4.0", null],
    ["v23.5.0", "--permission"],
    ["v24.0.0", "--permission"],
    ["v24.11.1", "--permission"],
    ["v26.0.0", "--permission"],
    ["v20.19.0", null],
    ["v18.0.0", null],
    ["raro", null],
    ["", null],
  ];
  for (const [v, esperado] of tabla) it(`${v || "(vacía)"} → ${esperado ?? "ninguna"}`, () => expect(banderaPermisoNode(v)).toBe(esperado));
});

describe("argumentos del hijo", () => {
  it("tope de heap, sin código desde texto, sin avisos y el script AL FINAL", () => {
    const a = construirArgumentosHijo({ script: "/s/hijo.mjs", heapMb: 512 });
    expect(a).toEqual(["--max-old-space-size=512", "--disallow-code-generation-from-strings", "--no-warnings", "/s/hijo.mjs"]);
  });
  it("el modelo de permisos está APAGADO por omisión (con pdf.js no arranca)", () => {
    expect(construirArgumentosHijo({ script: "s", version: "v24.0.0" }).some((x) => x.includes("permission"))).toBe(false);
  });
  it("encendido, la bandera sale de la versión y con una versión sin soporte NO se pasa", () => {
    const a22 = construirArgumentosHijo({ script: "s", usarPermisos: true, version: "v22.16.0", rutasLectura: ["/a", "/b"] });
    expect(a22).toContain("--experimental-permission");
    expect(a22).toContain("--allow-fs-read=/a");
    const a24 = construirArgumentosHijo({ script: "s", usarPermisos: true, version: "v24.1.0" });
    expect(a24).toContain("--permission");
    expect(a24).not.toContain("--experimental-permission");
    const a18 = construirArgumentosHijo({ script: "s", usarPermisos: true, version: "v18.1.0", rutasLectura: ["/a"] });
    expect(a18.some((x) => x.includes("permission") || x.includes("allow-fs"))).toBe(false);
  });
  it("el hijo NUNCA recibe NODE_OPTIONS (ni como argumento)", () => {
    expect(construirArgumentosHijo({ script: "s" }).join(" ")).not.toMatch(/NODE_OPTIONS|--require|--import/);
  });
});
