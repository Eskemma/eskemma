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
  // docs-1b-B3 (6.1): lista EXACTA de «archivo :: expresión» permitidas (antes eran patrones amplios como `s.\w+`, `r.\w+`). Agregar una interpolación nueva exige agregarla aquí a propósito.
  const CLASE = '(e as { name?: string } | null)?.name ?? "desconocida"';
  const PERMITIDAS = new Set<string>([
    `app/api/moddulo/projects/[projectId]/documentos/[docId]/route.ts :: ${CLASE}`,
    `app/api/moddulo/projects/[projectId]/documentos/registrar/route.ts :: ${CLASE}`,
    `app/api/moddulo/projects/[projectId]/documentos/route.ts :: ${CLASE}`,
    `app/api/moddulo/projects/[projectId]/documentos/solicitar-subida/route.ts :: ${CLASE}`,
    `app/moddulo/proyecto/[projectId]/documentos/useDocumentosProyecto.ts :: ${CLASE}`,
    "app/moddulo/proyecto/[projectId]/documentos/useSubidaDocumentos.ts :: clase",
    `lib/moddulo/documentos/barridoHuerfanos.ts :: ${CLASE}`,
    `lib/moddulo/documentos/barridoSubidas.ts :: ${CLASE}`,
    "lib/moddulo/documentos/eliminarDocumento.ts :: resultado",
    "lib/moddulo/documentos/extraerPdf.ts :: claseDe(e)",
    "lib/moddulo/documentos/extraerPdf.ts :: m.clase ?? claseDe(e)",
    "lib/moddulo/documentos/gestionDocumentos.ts :: accion",
    "lib/moddulo/documentos/gestionDocumentos.ts :: claseDe(e)",
    "lib/moddulo/documentos/gestionDocumentos.ts :: resultado",
    "lib/moddulo/documentos/ingerir.ts :: Math.round(d.ms)",
    "lib/moddulo/documentos/ingerir.ts :: Math.round(d.rssMB)",
    "lib/moddulo/documentos/ingerir.ts :: bytes",
    "lib/moddulo/documentos/ingerir.ts :: d.resultado",
    "lib/moddulo/documentos/ingerir.ts :: d.tipo",
    "lib/moddulo/documentos/pdf/leerPdfAislado.ts :: Math.round(s.ms)",
    "lib/moddulo/documentos/pdf/leerPdfAislado.ts :: Math.round(s.picoMb)",
    "lib/moddulo/documentos/pdf/leerPdfAislado.ts :: intento",
    "lib/moddulo/documentos/pdf/leerPdfAislado.ts :: maximo",
    "lib/moddulo/documentos/pdf/leerPdfAislado.ts :: t.origen",
    "lib/moddulo/documentos/pdf/leerPdfAislado.ts :: t.topeMb",
    "lib/moddulo/documentos/pdf/leerPdfAislado.ts :: tope.topeMb",
    "lib/moddulo/documentos/zipSeguro.ts :: version",
  ]);
  it("las interpolaciones permitidas son EXACTAMENTE las de la lista revisada (por archivo), ni más ni menos", () => {
    const halladas = new Set(todas.map(({ archivo, expr }) => `${archivo.split("\\").join("/")} :: ${expr}`));
    expect([...halladas].filter((x) => !PERMITIDAS.has(x)).sort(), "interpolación NUEVA sin revisar").toEqual([]);
    expect([...PERMITIDAS].filter((x) => !halladas.has(x)).sort(), "entrada de la lista que ya no existe").toEqual([]);
  });
  it("ninguna llamada a console.* de la zona de documentos lleva más de un argumento ni concatena texto con «+» (un segundo argumento podría ser un nombre, una ruta o un id)", () => {
    const zonas = ["lib/moddulo/documentos", "app/api/moddulo/projects/[projectId]/documentos", "app/moddulo/proyecto/[projectId]/documentos", "app/components/shared/documentos", "lib/documentos-cliente"];
    let revisadas = 0;
    for (const f of [...archivos("app"), ...archivos("lib")]) {
      if (!zonas.some((z) => f.split("\\").join("/").startsWith(z))) continue;
      const src = readFileSync(f, "utf8");
      for (let i = src.indexOf("console."); i !== -1; i = src.indexOf("console.", i + 8)) {
        const abre = src.indexOf("(", i);
        if (abre === -1) break;
        // Argumentos de primer nivel: se recorre con cuidado de plantillas, comillas y paréntesis anidados.
        let nivel = 1;
        let j = abre + 1;
        let comas = 0;
        let plus = false;
        let comilla = "";
        for (; j < src.length && nivel > 0; j++) {
          const c = src[j];
          if (comilla) {
            if (c === "\\") j++;
            else if (comilla === "`" && c === "$" && src[j + 1] === "{") {
              let n = 1;
              j += 2;
              while (j < src.length && n > 0) n += src[j] === "{" ? 1 : src[j] === "}" ? -1 : 0, j++;
              j--;
            } else if (c === comilla) comilla = "";
          } else if (c === '"' || c === "'" || c === "`") comilla = c;
          else if (c === "(" || c === "[" || c === "{") nivel++;
          else if (c === ")" || c === "]" || c === "}") nivel--;
          else if (nivel === 1 && c === ",") comas++;
          else if (nivel === 1 && c === "+") plus = true;
        }
        const llamada = src.slice(i, j);
        if (!/\[documentos\]/.test(llamada) && !/^console\.\w+\(\s*\w+\s*\)/.test(llamada)) continue;
        revisadas++;
        const conComaFinal = /,\s*\)$/.test(llamada.trim());
        expect(comas - (conComaFinal ? 1 : 0), `${f}: ${llamada.slice(0, 80)}`).toBe(0);
        expect(plus, `${f}: ${llamada.slice(0, 80)}`).toBe(false);
      }
    }
    expect(revisadas).toBeGreaterThan(5);
  });
  it("la línea de ingesta con CADA resultado del vocabulario cerrado no contiene nombres de muestra, ids ni «subidas/»", () => {
    // Mayúsculas/minúsculas EXACTAS y sin «Escaneo» a secas: `resultado=escaneo_pendiente` es texto FIJO del vocabulario y un grep sin distinguir mayúsculas lo marcaba como «coincidencia».
    const sospechoso = /Informe con|Escaneo sint|Extension eng|Demasiado grande|Nota \d{2}|d_[0-9a-f]{24}|subidas\/|c4c-prueba/;
    for (const r of [...RESULTADOS_REGISTRO, "error:RangeError"]) for (const tipo of ["pdf", "docx", "texto", "desconocido", "ninguno", "duplicado"]) {
      expect(lineaDeIngesta({ tipo, bytes: 1234, ms: 12, rssMB: 300, resultado: r }), `${tipo}/${r}`).not.toMatch(sospechoso);
    }
  });
});
