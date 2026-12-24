// lib/moddulo/archivosAdjuntosF2.hv157.test.ts
// H-V157: un texto de FALLO («[Error procesando archivo]», «[No se pudo acceder a …]»…) no es contenido del archivo. Varios archivos ilegibles distintos
// comparten ese texto y, con la huella del texto, se descartaban como duplicados. Ahora su huella es «fallo» + el nombre normalizado.
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { PREFIJO_HUELLA_FALLO, construirEntradasAdjuntosF2, entradasNuevasAdjuntosF2, huellaDeExtracto } from "./archivosAdjuntosF2";

const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");
const adj = (nombre: string) => ({ nombre, url: `https://x/${nombre}`, tipo: "application/pdf" });
const FALLO = "[Error procesando archivo]";
const cand = (nombre: string, texto: string, ahora = "t") => construirEntradasAdjuntosF2([adj(nombre)], [texto], ahora)[0];

describe("H-V157: huella de un texto de fallo", () => {
  it("dos archivos ilegibles DISTINTOS ya no son «el mismo» (antes el segundo se descartaba)", () => {
    const nuevas = entradasNuevasAdjuntosF2([], [cand("a.pdf", FALLO), cand("b.pdf", FALLO)]);
    expect(nuevas.map((n) => n.nombre)).toEqual(["a.pdf", "b.pdf"]);
  });
  it("también contra lo que ya estaba guardado (otro envío)", () => {
    const guardado = cand("a.pdf", FALLO);
    expect(entradasNuevasAdjuntosF2([guardado], [cand("b.pdf", FALLO)]).map((n) => n.nombre)).toEqual(["b.pdf"]);
  });
  it("el MISMO archivo ilegible reintentado sí se deduplica (aunque cambie la url o la fecha)", () => {
    const primera = cand("a.pdf", FALLO, "t1");
    const reintento = { ...cand("a.pdf", FALLO, "t2"), url: "https://x/otra" };
    expect(entradasNuevasAdjuntosF2([primera], [reintento])).toEqual([]);
  });
  it("la huella es el sha-256 de «fallo|» + el nombre normalizado (con extensión, sin importar mayúsculas, acentos ni espacios)", () => {
    expect(PREFIJO_HUELLA_FALLO).toBe("fallo|");
    expect(huellaDeExtracto(FALLO, "Informe.PDF")).toBe(sha("fallo|informe.pdf"));
    expect(huellaDeExtracto(FALLO, "Presentacio\u0301n  final.pdf")).toBe(huellaDeExtracto(FALLO, "presentacion final.pdf"));
  });
  it("la extensión sí cuenta: a.pdf y a.docx ilegibles son dos archivos", () => {
    expect(huellaDeExtracto(FALLO, "a.pdf")).not.toBe(huellaDeExtracto(FALLO, "a.docx"));
  });
  it("los otros dos textos de fallo (los que ya traen el nombre) también usan el nombre", () => {
    for (const t of ["[No se pudo acceder a a.pdf]", "[Archivo no soportado: a.xyz]"]) {
      expect(huellaDeExtracto(t, "a.pdf")).toBe(sha("fallo|a.pdf"));
    }
  });
  it("una entrada anterior (sin huella guardada) con texto de fallo se compara por su NOMBRE, no por el texto", () => {
    const vieja = { nombre: "a.pdf", url: "u", tipo: "t", cargadoEn: "t0", textoExtraido: FALLO };
    expect(entradasNuevasAdjuntosF2([vieja], [cand("b.pdf", FALLO)]).map((n) => n.nombre)).toEqual(["b.pdf"]);
    expect(entradasNuevasAdjuntosF2([vieja], [cand("a.pdf", FALLO)])).toEqual([]);
  });
});

describe("H-V157: nada más cambia", () => {
  it("un texto normal sigue con la huella del contenido (el nombre no cuenta)", () => {
    expect(huellaDeExtracto("contenido A")).toBe(sha("contenido A"));
    expect(huellaDeExtracto("contenido A", "a.txt")).toBe(sha("contenido A"));
    expect(entradasNuevasAdjuntosF2([cand("a.txt", "igual")], [cand("copia.txt", "igual")])).toEqual([]);
  });
  it("un documento que SOLO empieza con corchetes no es un fallo", () => {
    expect(huellaDeExtracto("[Anexo 1] el presupuesto del año", "a.txt")).toBe(sha("[Anexo 1] el presupuesto del año"));
  });
  it("sin texto sigue sin huella y sin la clave `huella`", () => {
    expect(huellaDeExtracto("", "a.png")).toBeNull();
    expect("huella" in cand("a.png", "")).toBe(false);
  });
  it("sin nombre, un texto de fallo conserva la huella de siempre (compatibilidad con quien llame sin nombre)", () => {
    expect(huellaDeExtracto(FALLO)).toBe(sha(FALLO));
  });
});
