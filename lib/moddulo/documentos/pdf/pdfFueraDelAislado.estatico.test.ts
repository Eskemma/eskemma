// lib/moddulo/documentos/pdf/pdfFueraDelAislado.estatico.test.ts
// 1a-1c-3b: (e) RATCHET — los sitios que todavía abren PDF fuera de la lectura aislada solo pueden BAJAR; (c) el semáforo es UNO y no hay reentrada: la ingesta (que ya lo tiene)
// nunca llama a la lectura de mensajes del chat, que lo toma una vez por mensaje. Se lee el código fuente de todo el repo de producción.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const RAIZ = join(__dirname, "../../../..");
function produccion(dir: string, salida: string[] = []): string[] {
  for (const nombre of readdirSync(dir)) {
    if (["node_modules", ".next", ".git", "__fixtures__", "__tests__", "functions", "docs", "scripts"].includes(nombre)) continue;
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) produccion(ruta, salida);
    else if (/\.(ts|tsx|mjs)$/.test(nombre) && !/\.test\.(ts|tsx)$/.test(nombre) && !nombre.endsWith(".d.ts") && !nombre.endsWith(".d.mts")) salida.push(ruta);
  }
  return salida;
}
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const rel = (r: string) => relative(RAIZ, r).split(sep).join("/");
const TODOS = ["lib", "app", "context", "utils"].flatMap((d) => produccion(join(RAIZ, d)));
const texto = (f: string) => sinComentarios(readFileSync(f, "utf8"));
const PDF_LIB = /["']pdf-parse["']|["']pdfjs-dist(?:\/[^"']*)?["']|\bPDFParse\b/;

/**
 * SITIOS PENDIENTES de aislar (H-V171; cada uno es un corte propio). Esta lista SOLO PUEDE ENCOGER: el test falla si aparece un sitio nuevo, y también si un sitio de la lista ya no
 * abre PDF (hay que QUITARLO de aquí: así el ratchet baja). `TOPE` documenta el máximo histórico; subirlo exige tocar esta prueba a propósito (se ve en la revisión).
 *  - compendio.ts: lee un PDF OFICIAL fijo desde Storage (no es entrada del usuario).
 *  - attachments.ts (`extractTextFromBuffer`): llamada con la API v1 de pdf-parse que no abre el PDF (H-V147); si se corrige, leería en proceso.
 *  - upload-source (PESTEL): misma llamada con la API v1.
 */
export const PENDIENTES_SIN_AISLAR = [
  "app/api/centinela/pestel/project/[projectId]/upload-source/route.ts",
  "lib/fontana/ingesta/compendio.ts",
  "lib/moddulo/attachments.ts",
] as const;
const TOPE = 3;

describe("(e) ratchet: ningún sitio nuevo abre PDF fuera de la lectura aislada, y la lista de pendientes solo baja", () => {
  const permitidos = (r: string) => r === "lib/moddulo/documentos/extraerPdf.ts" || r.startsWith("lib/moddulo/documentos/pdf/");
  const encontrados = TODOS.filter((f) => !permitidos(rel(f)) && PDF_LIB.test(texto(f))).map(rel).sort();
  it("el escáner ve el repo de verdad", () => expect(TODOS.length).toBeGreaterThan(500));
  it("los sitios encontrados SON exactamente la lista de pendientes (ni uno nuevo, ni uno que ya no abra PDF)", () => {
    expect(encontrados).toEqual([...PENDIENTES_SIN_AISLAR].sort());
  });
  it("la lista no supera su tope histórico", () => {
    expect(PENDIENTES_SIN_AISLAR.length).toBeLessThanOrEqual(TOPE);
  });
  it("el chat ya NO abre PDF en proceso: ni attachments.ts define lectura propia ni extraerAdjuntosChat/lecturaCompartida mencionan las librerías", () => {
    const c = texto(join(RAIZ, "lib/moddulo/attachments.ts"));
    expect(c).not.toMatch(/new PDFParse|import\(["']pdf-parse["']\)/);
    for (const f of ["lib/moddulo/extraerAdjuntosChat.ts", "lib/moddulo/documentos/pdf/lecturaCompartida.ts"]) expect(PDF_LIB.test(texto(join(RAIZ, f))), f).toBe(false);
  });
  it("prueba del escáner: detecta cada forma de abrir un PDF y no se confunde con comentarios", () => {
    for (const malo of ['import("pdf-parse")', 'require("pdf-parse")', 'from "pdfjs-dist/legacy/build/pdf.mjs"', "new PDFParse({})"]) expect(PDF_LIB.test(sinComentarios(malo)), malo).toBe(true);
    expect(PDF_LIB.test(sinComentarios('// import("pdf-parse")\nconst a = 1;'))).toBe(false);
  });
});

describe("(c) un solo semáforo y sin bloqueo mutuo", () => {
  const conTexto = (re: RegExp) => TODOS.filter((f) => re.test(texto(f))).map(rel).sort();
  it("`crearSemaforo(` solo se llama en semaforo.ts (el singleton `semaforoDeInstancia` es UNO)", () => {
    expect(conTexto(/\bcrearSemaforo\(/)).toEqual(["lib/moddulo/documentos/semaforo.ts"]);
  });
  it("solo ingesta, registrar, la lectura de mensajes del chat y (TEMPORAL) el diagnóstico de vistas previas usan `semaforoDeInstancia`", () => {
    expect(conTexto(/\bsemaforoDeInstancia\b/)).toEqual([
      "lib/moddulo/documentos/ingerir.ts",
      // TEMPORAL (vista-previa-diag): la ruta de diagnóstico de vistas previas mide el lector con el semáforo de instancia; se quita al eliminarla.
      "lib/moddulo/documentos/pdf/diagnostico/diagnosticoVistaPrevia.ts",
      "lib/moddulo/documentos/pdf/lecturaCompartida.ts",
      "lib/moddulo/documentos/registrarDocumento.ts",
      "lib/moddulo/documentos/semaforo.ts",
    ]);
  });
  it("`leerPdfAislado` solo lo importan ingerir.ts y lecturaCompartida.ts (fuera de pdf/)", () => {
    const im = TODOS.filter((f) => !rel(f).startsWith("lib/moddulo/documentos/pdf/") || rel(f) === "lib/moddulo/documentos/pdf/lecturaCompartida.ts").filter((f) => /\/leerPdfAislado["']/.test(texto(f))).map(rel).sort();
    expect(im).toEqual(["lib/moddulo/documentos/ingerir.ts", "lib/moddulo/documentos/pdf/lecturaCompartida.ts"]);
  });
  it("SIN REENTRADA: ni la ingesta ni registrar (que ya tienen el semáforo) importan la lectura de mensajes, que lo toma de nuevo; solo extraerAdjuntosChat la importa", () => {
    expect(conTexto(/\/lecturaCompartida["']|\bleerPdfsDeMensaje\b/)).toEqual(["lib/moddulo/documentos/pdf/lecturaCompartida.ts", "lib/moddulo/extraerAdjuntosChat.ts"]);
    for (const f of ["lib/moddulo/documentos/ingerir.ts", "lib/moddulo/documentos/registrarDocumento.ts"]) expect(texto(join(RAIZ, f)), f).not.toMatch(/lecturaCompartida|leerPdfsDeMensaje/);
  });
  it("la lectura de mensajes toma el semáforo UNA vez (una sola llamada a `semaforo.ejecutar`, fuera del bucle de PDF)", () => {
    const c = texto(join(RAIZ, "lib/moddulo/documentos/pdf/lecturaCompartida.ts"));
    expect(c.match(/semaforo\.ejecutar\(/g)).toHaveLength(1);
    expect(c.indexOf("semaforo.ejecutar(")).toBeLessThan(c.indexOf("for (const pdf of pdfs)"));
  });
});
