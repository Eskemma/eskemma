// lib/moddulo/documentos/textos.test.ts
// Exige un texto en español para CADA código que producen los lectores (se lee el CÓDIGO FUENTE, no una lista escrita a mano) y para cada aviso.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { aviso } from "./avisos";
import { TEXTO_ESCANEO_PENDIENTE, TEXTOS_RECHAZO, textoAviso, textoRechazo } from "./textos";
import type { AvisoCodigo } from "./tipos";

const dir = __dirname;
const fuentes = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
// Desde 1a-1c-1 las reglas de dominio del PDF viven en el núcleo compartido `pdf/nucleoPdf.mjs` (antes estaban en extraerPdf.ts): se siguen escaneando sus códigos.
const fuentesPdf = readdirSync(join(dir, "pdf")).filter((f) => f.endsWith(".mjs") && !f.endsWith(".test.mjs"));

/** Códigos de rechazo que aparecen en el código: `motivo: "x"`, `ZipError("x")`, `XmlRechazado("x")`, `super("x")` y las ramas de un `motivo: cond ? "a" : "b"`. */
export function codigosEnFuente(src: string): string[] {
  const out = new Set<string>();
  for (const linea of src.split("\n")) {
    if (/^\s*(\/\/|\*|\/\*)/.test(linea)) continue;
    if (!/(motivo\b|ZipError\(|XmlRechazado\(|super\()/.test(linea)) continue;
    for (const m of linea.matchAll(/"([a-z][a-z0-9]*(?:_[a-z0-9]+)*)"/g)) out.add(m[1]);
  }
  return [...out];
}

const AVISOS: AvisoCodigo[] = ["notas_al_pie", "notas_al_final", "encabezados_pies", "comentarios", "graficos_diagramas", "cuadros_de_texto", "hojas_ocultas", "paginas_sin_texto"];

describe("textos de rechazo", () => {
  const codigos = new Set<string>();
  for (const f of fuentes) for (const c of codigosEnFuente(readFileSync(join(dir, f), "utf8"))) codigos.add(c);
  for (const f of fuentesPdf) for (const c of codigosEnFuente(readFileSync(join(dir, "pdf", f), "utf8"))) codigos.add(c);
  // Lo que no es un código de rechazo (palabras entre comillas en la misma línea).
  // «rechazo» es el nombre de una decisión de versiones.ts; «lector_pdf_no_disponible» es un error NUESTRO que se lanza (ingerir lo vuelve error_interno), no un rechazo del archivo.
  for (const ruido of ["motivo", "string", "utf-8", "number", "ok", "error", "function", "rechazo", "lector_pdf_no_disponible"]) codigos.delete(ruido);

  it("el escáner encuentra los códigos que ya sabemos (prueba del propio escáner)", () => {
    for (const c of ["vacio", "tope_bytes", "formato_no_admitido", "formato_antiguo", "formato_xlsb", "protegido", "zip_danado", "xml_doctype", "tiempo_excedido", "escaneo_largo", "pdf_danado", "tope_caracteres", "sin_texto", "parte_xml_excede", "tope_visibles"]) expect(codigos.has(c)).toBe(true);
    expect(codigosEnFuente('return { ok: false, motivo: x ? "a_b" : "c_d" };')).toEqual(["a_b", "c_d"]);
    expect(codigosEnFuente("// motivo: \"no_es_codigo\"")).toEqual([]);
  });
  for (const c of [...codigos].sort()) {
    it(`«${c}» tiene su texto en español`, () => {
      expect(Object.prototype.hasOwnProperty.call(TEXTOS_RECHAZO, c)).toBe(true);
      expect(textoRechazo(c).length).toBeGreaterThan(15);
    });
  }
  it("TODOS los textos: sin jerga ni códigos, sin nombres de archivo ni cifras raras, y terminan en punto", () => {
    for (const [c, t] of [...Object.entries(TEXTOS_RECHAZO), ["escaneo_pendiente", TEXTO_ESCANEO_PENDIENTE]] as [string, string][]) {
      expect(t, c).toMatch(/[.]$/);
      expect(t, c).not.toMatch(/\b(zip|xml|crc|sha|doctype|bytes?|buffer|stream|payload|http|api|json|error \d)\b/i);
      expect(t, c).not.toMatch(/_|undefined|null|\{|\}/);
      expect(t[0], c).toBe(t[0].toUpperCase());
    }
  });
  it("el .xlsb tiene su propio texto: «guárdalo como .xlsx»", () => {
    expect(TEXTOS_RECHAZO.formato_xlsb).toMatch(/\.xlsx/);
    expect(TEXTOS_RECHAZO.formato_xlsb).not.toBe(TEXTOS_RECHAZO.formato_no_admitido);
    expect(TEXTOS_RECHAZO.formato_antiguo).not.toBe(TEXTOS_RECHAZO.formato_no_admitido);
  });
  it("un código desconocido NUNCA se muestra tal cual: cae al texto genérico (también __proto__ y constructor)", () => {
    for (const x of ["inventado", "__proto__", "constructor", "toString", ""]) expect(textoRechazo(x)).toBe(TEXTOS_RECHAZO.error_interno);
  });
});

describe("textos de aviso", () => {
  for (const a of AVISOS) {
    it(`el aviso «${a}» tiene texto y aviso() lo usa`, () => {
      expect(textoAviso(a, 3).length).toBeGreaterThan(15);
      expect(aviso(a, 3).texto).toBe(textoAviso(a, 3));
    });
  }
  it("los avisos con cantidad distinguen singular y plural", () => {
    expect(textoAviso("hojas_ocultas", 1)).toBe("Una hoja oculta no se leyó.");
    expect(textoAviso("hojas_ocultas", 4)).toBe("4 hojas ocultas no se leyeron.");
    expect(textoAviso("paginas_sin_texto", 1)).toMatch(/^Una página/);
    expect(textoAviso("paginas_sin_texto", 7)).toMatch(/^7 páginas/);
  });
  it("sin jerga ni códigos", () => {
    for (const a of AVISOS) expect(textoAviso(a, 2)).not.toMatch(/_|xml|undefined/i);
  });
  it("los textos de los avisos de 1a-0a no cambiaron (mismo texto de antes)", () => {
    expect(textoAviso("notas_al_pie")).toBe("Este documento tiene notas al pie que no se leyeron.");
    expect(textoAviso("cuadros_de_texto")).toBe("Este documento tiene cuadros de texto que no se leyeron.");
  });
});
