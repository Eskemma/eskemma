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
  // docs-1b-B3b (0.3): se revisa TODA llamada `console.log|warn|error|info|debug(...)` de la zona (antes solo las que llevaban «[documentos]» o un único identificador). Se recogen TODAS las que incumplen y se
  // reportan juntas (archivo:línea, sin contenido). Se ignoran las menciones dentro de comentarios.
  const ZONAS = ["lib/moddulo/documentos", "app/api/moddulo/projects/[projectId]/documentos", "app/moddulo/proyecto/[projectId]/documentos", "app/components/shared/documentos", "lib/documentos-cliente"];
  /** ¿Lo que hay ANTES de la llamada, en su misma línea, es un comentario REAL? («//» fuera de comillas, o una línea que empieza con «*» o «/*»). Un «//» dentro de una cadena (p. ej. «http://») NO lo es. */
  function hayComentarioAntes(prefijo: string): boolean {
    if (/^\s*(\*|\/\*)/.test(prefijo)) return true;
    let comilla = "";
    for (let k = 0; k < prefijo.length; k++) {
      const c = prefijo[k];
      if (comilla) {
        if (c === "\\") k++;
        else if (c === comilla) comilla = "";
      } else if (c === '"' || c === "'" || c === "`") comilla = c;
      else if (c === "/" && prefijo[k + 1] === "/") return true;
    }
    return false;
  }
  /** Llamadas `console.*` de un texto: argumentos de primer nivel y si concatena con «+». */
  function llamadasConsola(src: string): Array<{ linea: number; args: number; plus: boolean }> {
    const salida: Array<{ linea: number; args: number; plus: boolean }> = [];
    for (let i = src.indexOf("console."); i !== -1; i = src.indexOf("console.", i + 8)) {
      const inicioLinea = src.lastIndexOf("\n", i) + 1;
      if (hayComentarioAntes(src.slice(inicioLinea, i))) continue;
      const m = /^console\.(log|warn|error|info|debug)\(/.exec(src.slice(i, i + 20));
      if (!m) continue;
      let nivel = 1;
      let j = i + m[0].length;
      let comas = 0;
      let plus = false;
      let comilla = "";
      let hayAlgo = false;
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
        } else if (c === '"' || c === "'" || c === "`") {
          comilla = c;
          hayAlgo = true;
        } else if (c === "(" || c === "[" || c === "{") nivel++;
        else if (c === ")" || c === "]" || c === "}") nivel--;
        else if (nivel === 1 && c === ",") comas++;
        else if (nivel === 1 && c === "+") plus = true;
        else if (nivel >= 1 && !/\s/.test(c)) hayAlgo = true;
      }
      const conComaFinal = /,\s*\)$/.test(src.slice(i, j).trim());
      salida.push({ linea: src.slice(0, i).split("\n").length, args: hayAlgo ? comas - (conComaFinal ? 1 : 0) + 1 : 0, plus });
    }
    return salida;
  }
  it("el revisor de llamadas console.* detecta un segundo argumento, una concatenación con «+» y las ignora dentro de comentarios (prueba del propio revisor)", () => {
    expect(llamadasConsola('console.warn("a", nombre);')).toEqual([{ linea: 1, args: 2, plus: false }]);
    expect(llamadasConsola('console.error("a" + nombre);')).toEqual([{ linea: 1, args: 1, plus: true }]);
    expect(llamadasConsola("console.error(`x ${a.b(1, 2)}`);")).toEqual([{ linea: 1, args: 1, plus: false }]);
    expect(llamadasConsola("// console.log(a, b)\n  * console.log(a, b)")).toEqual([]);
    // B3c: un «//» dentro de una cadena NO es un comentario: la llamada que viene después SÍ se revisa; uno real, antes o después de código, sí se ignora.
    expect(llamadasConsola('const u = "http://x"; console.warn("a", nombre);')).toEqual([{ linea: 1, args: 2, plus: false }]);
    expect(llamadasConsola("const u = `https://x`; console.error(a, b);")).toEqual([{ linea: 1, args: 2, plus: false }]);
    expect(llamadasConsola("const x = 1; // console.log(a, b)")).toEqual([]);
  });
  it("ninguna llamada a console.* de la zona de documentos lleva más de un argumento ni concatena texto con «+» (un segundo argumento podría ser un nombre, una ruta o un id)", () => {
    let revisadas = 0;
    const incumplen: string[] = [];
    for (const f of [...archivos("app"), ...archivos("lib")]) {
      if (!ZONAS.some((z) => f.split("\\").join("/").startsWith(z))) continue;
      for (const l of llamadasConsola(readFileSync(f, "utf8"))) {
        revisadas++;
        if (l.args > 1 || l.plus) incumplen.push(`${f.split("\\").join("/")}:${l.linea}`);
      }
    }
    expect(incumplen, "llamadas con más de un argumento o con «+»").toEqual([]);
    expect(revisadas).toBeGreaterThan(5);
  });
  // docs-1b-C1 (pregunta 11): el revisor sigue el estado de las comillas SOLO dentro de cada línea. Una plantilla de varias líneas que contuviera «console.» lo confundiría; en la zona no hay ninguna.
  // Esta alarma (un recorrido corto del archivo, NO el analizador completo) avisa si ese hueco llegara a abrirse: sigue plantillas con `${}` anidadas, cadenas y comentarios.
  function plantillasMultilinea(src: string): string[] {
    const salida: string[] = [];
    const pila: Array<{ t: "plantilla"; ini: number } | { t: "expr"; llaves: number }> = [];
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      const d = src[i + 1];
      const tope = pila[pila.length - 1];
      if (tope?.t === "plantilla") {
        if (c === "\\") i += 2;
        else if (c === "`") {
          pila.pop();
          const texto = src.slice(tope.ini, i + 1);
          if (texto.includes("\n")) salida.push(texto);
          i++;
        } else if (c === "$" && d === "{") {
          pila.push({ t: "expr", llaves: 0 });
          i += 2;
        } else i++;
        continue;
      }
      if (c === "/" && d === "/") {
        const f = src.indexOf("\n", i);
        i = f < 0 ? src.length : f;
      } else if (c === "/" && d === "*") {
        const f = src.indexOf("*/", i + 2);
        i = f < 0 ? src.length : f + 2;
      } else if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < src.length && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
        i = j + 1;
      } else if (c === "`") {
        pila.push({ t: "plantilla", ini: i });
        i++;
      } else {
        if (tope?.t === "expr") {
          if (c === "{") tope.llaves++;
          else if (c === "}") {
            if (tope.llaves === 0) pila.pop();
            else tope.llaves--;
          }
        }
        i++;
      }
    }
    return salida;
  }
  it("la alarma detecta una plantilla de varias líneas con «console.», ignora las de una línea, las anidadas y los comentarios (prueba de la propia alarma)", () => {
    expect(plantillasMultilinea("const a = `una\nlinea console.log(x)`;")[0]).toContain("console.log");
    expect(plantillasMultilinea("const a = `una sola linea ${f(`x`)}`;\nconsole.log(1);")).toEqual([]);
    expect(plantillasMultilinea("// un ` en un comentario\nconsole.log(1);\n/* otro ` */ const b = 'x';")).toEqual([]);
    expect(plantillasMultilinea('const u = "http://x`"; const t = `a ${b ? `c` : "d"}\ne`;')).toHaveLength(1);
  });
  it("ninguna plantilla de VARIAS líneas de la zona de documentos contiene «console.» (alarma del hueco conocido del revisor)", () => {
    for (const f of [...archivos("app"), ...archivos("lib")]) {
      if (!ZONAS.some((z) => f.split("\\").join("/").startsWith(z))) continue;
      for (const m of plantillasMultilinea(readFileSync(f, "utf8"))) expect(m, f).not.toContain("console.");
    }
  });
  it("la línea de ingesta con CADA resultado del vocabulario cerrado no contiene nombres de muestra, ids ni «subidas/»", () => {
    // Mayúsculas/minúsculas EXACTAS y sin «Escaneo» a secas: `resultado=escaneo_pendiente` es texto FIJO del vocabulario y un grep sin distinguir mayúsculas lo marcaba como «coincidencia».
    const sospechoso = /Informe con|Escaneo sint|Extension eng|Demasiado grande|Nota \d{2}|d_[0-9a-f]{24}|subidas\/|c4c-prueba/;
    for (const r of [...RESULTADOS_REGISTRO, "error:RangeError"]) for (const tipo of ["pdf", "docx", "texto", "desconocido", "ninguno", "duplicado"]) {
      expect(lineaDeIngesta({ tipo, bytes: 1234, ms: 12, rssMB: 300, resultado: r }), `${tipo}/${r}`).not.toMatch(sospechoso);
    }
  });
});
