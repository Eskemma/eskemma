// docs-1b-B2 (1.1) — Higiene de los registros `[documentos]`: NINGUNA línea (servidor ni cliente) puede interpolar nombre de archivo, ruta, docId, uid, id de subida ni id de proyecto.
// Se leen TODOS los archivos de app/ y lib/ (sin pruebas): cada plantilla con «[documentos]» solo puede interpolar cosas de una lista corta y revisada (clase del error, contadores, vocabulario cerrado).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lineaDeIngesta } from "./ingerir";
import { RESULTADOS_REGISTRO } from "./registrarDocumento";

function archivos(dir: string, salida: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n.startsWith(".")) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) archivos(p, salida);
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) && !p.includes("__tests__") && !p.includes("__fixtures__")) salida.push(p);
  }
  return salida;
}
/** Contenido de cada `${...}` de una plantilla (con llaves anidadas). */
function extraer(plantilla: string): string[] {
  const salida: string[] = [];
  for (let i = plantilla.indexOf("${"); i !== -1; i = plantilla.indexOf("${", i + 2)) {
    let nivel = 1;
    let j = i + 2;
    for (; j < plantilla.length && nivel > 0; j++) nivel += plantilla[j] === "{" ? 1 : plantilla[j] === "}" ? -1 : 0;
    salida.push(plantilla.slice(i + 2, j - 1).trim());
  }
  return salida;
}
/** Interpolaciones `${...}` de cada plantilla de texto que contiene «[documentos]». */
function interpolaciones(): Array<{ archivo: string; expr: string }> {
  const salida: Array<{ archivo: string; expr: string }> = [];
  for (const f of [...archivos("app"), ...archivos("lib")]) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/`([^`]*\[documentos\][^`]*)`/g)) for (const expr of extraer(m[1])) salida.push({ archivo: f, expr });
  }
  return salida;
}
const PROHIBIDO = /nombre|ruta|path|docId|uid|subidaId|proyecto|projectId|archivo|\bfile\b|huella|texto\b|cuerpo|body/i;

describe("registros [documentos]", () => {
  it("el falso positivo de la verificación: `resultado=escaneo_pendiente` coincide con «escaneo» sin distinguir mayúsculas, pero NO con el patrón exacto", () => {
    const linea = lineaDeIngesta({ tipo: "pdf", bytes: 987, ms: 5, rssMB: 300, resultado: "escaneo_pendiente" });
    expect(linea).toMatch(/escaneo/i);
    expect(linea).not.toMatch(/Escaneo sint|Informe con|d_[0-9a-f]{24}|subidas\//);
  });
  const todas = interpolaciones();
  it("se encontraron las plantillas conocidas (la búsqueda no quedó vacía)", () => expect(todas.length).toBeGreaterThan(20));
  it("ninguna interpolación puede ser un nombre, una ruta ni un identificador", () => {
    for (const { archivo, expr } of todas) expect(expr, `${archivo}: ${expr}`).not.toMatch(PROHIBIDO);
  });
  it("las interpolaciones permitidas son solo clases de error, contadores, mediciones y vocabulario cerrado", () => {
    const OK = /^(\(e as \{ name\?: string \} \| null\)\?\.name \?\? "desconocida"|claseDe\(e\)|m\.clase \?\? claseDe\(e\)|clase|version|accion|resultado|d\.(tipo|ms|resultado)|bytes|Math\.round\([\w.]+\)|intento|t\.topeMb|maximo|t\.origen|tope\.topeMb|s\.\w+|opciones?\.\w+|r\.\w+|[\w.]+\.clase|[\w.]+\.causa|[\w.]+\.infra|[\w.]+\.senal|[\w.]+\.resultado|resultado\w*)$/;
    for (const { archivo, expr } of todas) expect(expr, `${archivo}: ${expr}`).toMatch(OK);
  });
  it("la línea de ingesta con CADA resultado del vocabulario cerrado no contiene nombres de muestra, ids ni «subidas/»", () => {
    // Mayúsculas/minúsculas EXACTAS y sin «Escaneo» a secas: `resultado=escaneo_pendiente` es texto FIJO del vocabulario y un grep sin distinguir mayúsculas lo marcaba como «coincidencia».
    const sospechoso = /Informe con|Escaneo sint|Extension eng|Demasiado grande|Nota \d{2}|d_[0-9a-f]{24}|subidas\/|c4c-prueba/;
    for (const r of [...RESULTADOS_REGISTRO, "error:RangeError"]) for (const tipo of ["pdf", "docx", "texto", "desconocido", "ninguno", "duplicado"]) {
      expect(lineaDeIngesta({ tipo, bytes: 1234, ms: 12, rssMB: 300, resultado: r }), `${tipo}/${r}`).not.toMatch(sospechoso);
    }
  });
});
