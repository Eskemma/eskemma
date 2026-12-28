// lib/moddulo/documentos/pdf/seguridad.estatico.test.ts
// Reglas que se vigilan LEYENDO el código (1a-1c-1): el hijo no tiene números de dominio ni secretos, el padre no abre PDF, y esto NO está cableado todavía.
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AVISOS_NUCLEO, CAMPOS_CONFIG, CAUSAS_MUERTE, MENSAJE, MOTIVOS_INFRA, MOTIVOS_NUCLEO } from "./protocoloPdf.mjs";
import { CAPACIDAD_CARACTERES, PDF_HABILITADO, PDF_HIJO_ARRANQUE_MAX_MS, PDF_HIJO_MARGEN_MB, PDF_HIJO_RSS_MAX_MB, PDF_HIJO_RSS_PISO_MB, PDF_HIJO_SALIDA_MAX_BYTES, PDF_HIJO_SCRIPT, PDF_HIJO_SONDEO_MS, PDF_HIJO_TIEMPO_MAX_MS, PDF_HIJO_USAR_PERMISOS } from "../constantes";
import { RESULTADOS_REGISTRO } from "../registrarDocumento";
import { TEXTOS_RECHAZO } from "../textos";

const aqui = __dirname;
const documentos = join(aqui, "..");
const leer = (...p: string[]) => readFileSync(join(aqui, ...p), "utf8");
const MJS = ["hijoPdf.mjs", "nucleoPdf.mjs", "protocoloPdf.mjs"];

/** Quita comentarios y cadenas: lo que queda es código. */
function soloCodigo(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/`(?:\\.|[^`\\])*`/g, "``")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''");
}
const numeros = (codigo: string) => [...codigo.matchAll(/(?<![\w.$])(\d+(?:\.\d+)?)(?![\w.])/g)].map((m) => m[1]);

describe("el hijo NO duplica números de dominio (H-V162)", () => {
  it("el escáner encuentra números reales y no cuenta comentarios ni cadenas (prueba del propio escáner)", () => {
    expect(numeros(soloCodigo('const a = 120; // 999\nconst b = "777"; /* 555 */ f(25)'))).toEqual(["120", "25"]);
  });
  for (const f of MJS) {
    it(`${f}: ningún número fuera de 0, 1 y 2`, () => {
      expect(numeros(soloCodigo(leer(f))).filter((n) => !["0", "1", "2"].includes(n))).toEqual([]);
    });
    it(`${f}: no importa constantes.ts, no lee el entorno y no usa red ni procesos`, () => {
      const c = soloCodigo(leer(f)) + leer(f);
      expect(c).not.toMatch(/constantes/);
      expect(soloCodigo(leer(f))).not.toMatch(/process\.env|child_process|node:net|node:http|fetch\(|require\(/);
    });
  }
  it("los nombres de los mensajes del protocolo solo se escriben en protocoloPdf.mjs (el hijo los importa; el estado «listo» del núcleo es otra cosa)", () => {
    for (const f of ["hijoPdf.mjs"]) for (const v of Object.values(MENSAJE)) expect(leer(f), `${f} escribe «${v}»`).not.toContain(`"${v}"`);
  });
  it("la configuración de dominio que viaja al hijo cubre exactamente lo que el núcleo lee", () => {
    const usados = new Set([...leer("nucleoPdf.mjs").matchAll(/\bcfg\.(\w+)/g)].map((m) => m[1]));
    for (const k of usados) expect(CAMPOS_CONFIG as readonly string[], k).toContain(k);
  });
});

describe("el PADRE nunca abre un PDF ni hereda el entorno", () => {
  const prod = (dir: string) => readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.endsWith(".d.ts"));
  it("ningún módulo de producción de documentos/pdf/ importa pdf-parse ni pdfjs-dist", () => {
    for (const f of prod(aqui)) expect(readFileSync(join(aqui, f), "utf8"), f).not.toMatch(/pdf-parse|pdfjs-dist/);
  });
  it("fuera de pdf/, solo extraerPdf.ts (en proceso: pruebas y spike) menciona pdf-parse", () => {
    const con = prod(documentos).filter((f) => /["']pdf-parse["']/.test(readFileSync(join(documentos, f), "utf8")));
    expect(con).toEqual(["extraerPdf.ts"]);
  });
  it("el ejecutor y la capa de decisión no leen process.env: el entorno del hijo lo arma solo construirEntornoHijo", () => {
    for (const f of ["ejecutorHijo.ts", "leerPdfAislado.ts", "protocolo.ts", "medicion.ts"]) expect(soloCodigo(readFileSync(join(aqui, f), "utf8")), f).not.toMatch(/process\.env/);
  });
  it("el entorno que recibe spawn es SOLO el que se le pasa (nunca el del padre por omisión)", () => {
    const e = soloCodigo(readFileSync(join(aqui, "ejecutorHijo.ts"), "utf8"));
    expect(e).toMatch(/env:\s*entorno/);
    expect(e).not.toMatch(/\.\.\.process/);
  });
  it("el script del hijo existe en la ruta de la constante", () => expect(existsSync(join(aqui, "../../../..", PDF_HIJO_SCRIPT))).toBe(true));
});

describe("1a-1c-4: la ingesta usa SIEMPRE la lectura aislada y el interruptor está ENCENDIDO", () => {
  it("PDF_HABILITADO es true (se encendió en 1a-1c-4, después de V y de migrar el chat al mismo semáforo)", () => expect(PDF_HABILITADO).toBe(true));
  it("la ingesta llama a la lectura aislada; el registro solo habla con la ingesta (nunca con el ejecutor)", () => {
    expect(readFileSync(join(documentos, "ingerir.ts"), "utf8")).toMatch(/leerPdfAislado/);
    expect(readFileSync(join(documentos, "registrarDocumento.ts"), "utf8")).not.toMatch(/leerPdfAislado|ejecutorHijo/);
  });
  it("el modelo de permisos de Node sigue apagado (con pdf.js no arranca: medido el 26-12-25)", () => expect(PDF_HIJO_USAR_PERMISOS).toBe(false));
});

describe("límites: la bomba debe cortarse MUCHO antes de 2 GB y de ~20 s", () => {
  it("tiempo y memoria dentro de lo aprobado", () => {
    expect(PDF_HIJO_TIEMPO_MAX_MS).toBeLessThanOrEqual(15_000);
    expect(PDF_HIJO_RSS_MAX_MB).toBeLessThanOrEqual(1024);
    expect(PDF_HIJO_RSS_PISO_MB).toBeLessThan(PDF_HIJO_RSS_MAX_MB);
    expect(PDF_HIJO_SONDEO_MS).toBeLessThanOrEqual(250);
    expect(PDF_HIJO_ARRANQUE_MAX_MS).toBeGreaterThan(PDF_HIJO_SONDEO_MS * 10);
    expect(PDF_HIJO_MARGEN_MB).toBeGreaterThan(0);
  });
  it("la salida máxima está DERIVADA de la capacidad (6 bytes por carácter más 64 KB)", () => expect(PDF_HIJO_SALIDA_MAX_BYTES).toBe(Math.ceil(CAPACIDAD_CARACTERES * 6) + 64 * 1024));
});

describe("vocabulario cerrado del registro (H-V169 + causa=)", () => {
  it("las causas son EXACTAMENTE tiempo, memoria, salida y otro", () => expect([...CAUSAS_MUERTE]).toEqual(["tiempo", "memoria", "salida", "otro"]));
  it("los motivos de infraestructura son los seis conocidos", () => expect([...MOTIVOS_INFRA]).toEqual(["no_lanzado", "antes_de_listo", "sin_medicion", "lector_no_disponible", "arranque_lento", "sin_memoria"]));
  it("todo rechazo de dominio del núcleo y pdf_excede_limites tienen texto en español y entran al vocabulario de resultado=", () => {
    for (const m of [...MOTIVOS_NUCLEO, "pdf_excede_limites"]) {
      expect(Object.keys(TEXTOS_RECHAZO), m).toContain(m);
      expect(RESULTADOS_REGISTRO, m).toContain(m);
    }
    expect([...AVISOS_NUCLEO]).toEqual(["paginas_sin_texto"]);
  });
  it("el texto del rechazo nuevo no sale de las reglas de lenguaje (sin jerga, sin ids, termina en punto)", () => {
    const t = TEXTOS_RECHAZO.pdf_excede_limites;
    expect(t).toMatch(/[.]$/);
    expect(t).not.toMatch(/_|\b(memoria|proceso|tiempo|timeout|RSS|MB|segundos)\b/i);
  });
});
