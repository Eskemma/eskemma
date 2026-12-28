// lib/moddulo/documentos/pdf/reglaTextoVsEscaneo.test.ts
// 1a-1c-3b (revisión): ¿decide lo mismo la regla que usaba el chat (texto TOTAL de todas las páginas ≥ 120 caracteres → texto; si no, visión) que la del lector aislado
// (`nucleoPdf`: texto total tras recortar cada página ≥ `UMBRAL_TEXTO_PDF` → «listo»; si no, escaneo)? El umbral por página (`UMBRAL_TEXTO_PAGINA_PDF`) solo agrega el aviso
// «páginas sin texto»: NO decide. Se mide con PDF sintéticos, con pdf-parse real EN PROCESO (solo en pruebas) y sin llamadas de pago.
import { describe, expect, it } from "vitest";
import { PDFParse } from "pdf-parse";
import { crearPdf } from "../__tests__/fixtures/pdfPrueba";
import { UMBRAL_TEXTO_PAGINA_PDF, UMBRAL_TEXTO_PDF } from "../constantes";
import { extraerPdf } from "../extraerPdf";

/** La regla de ANTES (la que tenía `leerPdfSinModelo` + `prepararAdjunto`): texto de las páginas unido con «\n\n», recortado, y umbral sobre el total. */
async function reglaVieja(b: Buffer): Promise<"texto" | "vision"> {
  const parser = new PDFParse({ data: b });
  try {
    const r = await parser.getText();
    const texto = r.pages.map((p) => p.text).join("\n\n").trim();
    return texto.length >= UMBRAL_TEXTO_PDF ? "texto" : "vision";
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
/** La regla de AHORA (el lector aislado comparte este núcleo): «listo» = texto; «escaneo_pendiente» = visión. */
async function reglaNueva(b: Buffer): Promise<"texto" | "vision" | "rechazo"> {
  const r = await extraerPdf(b);
  if (!r.ok) return "rechazo";
  return r.estado === "listo" ? "texto" : "vision";
}
const L = (n: number, c = "x") => c.repeat(n);

const CASOS: [string, string[]][] = [
  ["1 página con 119 caracteres", [L(119)]],
  ["1 página con 120 caracteres", [L(120)]],
  ["1 página con 121 caracteres", [L(121)]],
  ["3 páginas, texto (130) solo en la primera", [L(130), "", ""]],
  ["3 páginas, texto (130) solo en la del medio", ["", L(130), ""]],
  ["3 páginas, texto (130) solo en la ÚLTIMA", ["", "", L(130)]],
  ["3 páginas de 40 (120 de texto + 4 de separadores entre páginas)", [L(40), L(40), L(40)]],
  ["3 páginas de 39 (117 de texto + 4 de separadores: el separador cuenta)", [L(39), L(39), L(39)]],
  ["3 páginas de 38 (114 de texto + 4 de separadores = 118)", [L(38), L(38), L(38)]],
  ["1 página con 118 caracteres", [L(118)]],
  ["mixto: 2 páginas con texto (150 en total) y 3 escaneadas", [L(75), L(75), "", "", ""]],
  ["mixto: 1 página con texto corto (60) y 4 escaneadas", [L(60), "", "", "", ""]],
  ["20 páginas en blanco (escaneo puro)", Array(20).fill("")],
  ["página con muchos espacios al final (118 + espacios)", [L(118) + "      "]],
];

describe("regla texto vs escaneo: la del chat de antes y la del lector aislado deciden IGUAL (el umbral por página no decide)", () => {
  it("el umbral por página existe y NO es el que decide (solo agrega un aviso)", () => {
    expect(UMBRAL_TEXTO_PAGINA_PDF).toBeLessThan(UMBRAL_TEXTO_PDF);
  });
  for (const [nombre, paginas] of CASOS) {
    it(`${nombre}: misma decisión`, async () => {
      const pdf = crearPdf({ paginas });
      const vieja = await reglaVieja(pdf);
      const nueva = await reglaNueva(pdf);
      expect(nueva).toBe(vieja);
    });
  }
  it("las decisiones concretas medidas. OJO: el escritor de PDF de PRUEBA parte las líneas a los 90 caracteres y el texto extraído suma un salto de línea, así que el borde de 120 cae entre 118 y 119 caracteres escritos; los separadores «\\n\\n» entre páginas también cuentan, igual en las dos reglas", async () => {
    const d = async (p: string[]) => reglaNueva(crearPdf({ paginas: p }));
    expect(await d([L(118)])).toBe("vision");
    expect(await d([L(119)])).toBe("texto");
    expect(await d([L(130), "", ""])).toBe("texto");
    expect(await d(["", "", L(130)])).toBe("texto");
    expect(await d([L(75), L(75), "", "", ""])).toBe("texto");
    expect(await d([L(60), "", "", "", ""])).toBe("vision");
    expect(await d([L(38), L(38), L(38)])).toBe("vision");
    expect(await d([L(39), L(39), L(39)])).toBe("texto");
    expect(await d(Array(20).fill(""))).toBe("vision");
  });
  it("el aviso de páginas sin texto aparece en el mixto (la persona ve que no todo se leyó); la decisión de texto/visión no cambia", async () => {
    const r = await extraerPdf(crearPdf({ paginas: [L(75), L(75), "", "", ""] }));
    expect(r.ok && r.estado === "listo" && r.avisos.some((a) => a.codigo === "paginas_sin_texto" && a.cantidad === 3)).toBe(true);
  });
});
