// lib/moddulo/documentos/extraerDocx.test.ts
import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { detectar } from "./detectar";
import { extraerDocx } from "./extraerDocx";
import { crearGuardia } from "./guardiaTiempo";
import { crearZip } from "./__tests__/fixtures/zipPrueba";
import { CT, docx, p, parteWord } from "./__tests__/fixtures/ooxmlPrueba";

async function leer(b: Buffer, op: Parameters<typeof extraerDocx>[2] = {}) {
  const d = detectar(b);
  if (!d.ok || d.tipo !== "docx") throw new Error("no es docx: " + JSON.stringify(d));
  return extraerDocx(b, d.zip!, op);
}
const texto = async (b: Buffer, op?: Parameters<typeof extraerDocx>[2]) => {
  const r = await leer(b, op);
  return r.ok ? r.texto : `RECHAZO:${r.motivo}`;
};
const avisosDe = async (b: Buffer) => {
  const r = await leer(b);
  return r.ok ? r.avisos.map((a) => a.codigo) : [`RECHAZO:${r.motivo}`];
};

describe("extraerDocx — qué se lee", () => {
  it("párrafos, entidades, tabulaciones y saltos de línea", async () => {
    const b = docx(p("Hola &amp; adiós") + '<w:p><w:r><w:t>uno</w:t><w:tab/><w:t>dos</w:t><w:br/><w:t>tres</w:t></w:r></w:p>');
    expect(await texto(b)).toBe("Hola & adiós\nuno\tdos\ntres");
  });
  it("tablas: el texto de las celdas, párrafo por párrafo", async () => {
    const celdas = ["A1", "B1"].map((t) => `<w:tc>${p(t)}</w:tc>`).join("");
    expect(await texto(docx(`<w:tbl><w:tr>${celdas}</w:tr></w:tbl>` + p("después")))).toBe("A1\nB1\ndespués");
  });
  it("listas: el texto del elemento; los números o viñetas no son texto del documento y no se leen", async () => {
    const li = (t: string) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
    expect(await texto(docx(li("uno") + li("dos")))).toBe("uno\ndos");
  });
  it("hipervínculos, campos (el resultado, no el código) y controles de contenido", async () => {
    const hip = '<w:p><w:hyperlink r:id="rId5"><w:r><w:t>enlace</w:t></w:r></w:hyperlink></w:p>';
    const campo = '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>7</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
    const simple = '<w:p><w:fldSimple w:instr=" DATE "><w:r><w:t>hoy</w:t></w:r></w:fldSimple></w:p>';
    const sdt = `<w:sdt><w:sdtPr><w:alias w:val="oculto"/></w:sdtPr><w:sdtContent>${p("dentro del control")}</w:sdtContent></w:sdt>`;
    expect(await texto(docx(hip + campo + simple + sdt))).toBe("enlace\n7\nhoy\ndentro del control");
  });
  it("control de cambios: se lee el texto FINAL (lo insertado sí; lo eliminado y lo movido de su lugar original, no)", async () => {
    const cuerpo =
      '<w:p><w:r><w:t>base </w:t></w:r><w:ins w:id="1"><w:r><w:t>nuevo </w:t></w:r></w:ins>' +
      '<w:del w:id="2"><w:r><w:delText>borrado </w:delText></w:r></w:del>' +
      '<w:del w:id="3"><w:r><w:t>borrado-con-t </w:t></w:r></w:del>' +
      '<w:moveFrom w:id="4"><w:r><w:t>movido-origen </w:t></w:r></w:moveFrom><w:moveTo w:id="5"><w:r><w:t>movido-destino</w:t></w:r></w:moveTo></w:p>';
    expect(await texto(docx(cuerpo))).toBe("base nuevo movido-destino");
  });
  it("`w:del` AUTOCERRADO dentro de las propiedades de un párrafo no desactiva la lectura", async () => {
    expect(await texto(docx('<w:p><w:pPr><w:rPr><w:del w:id="9"/></w:rPr></w:pPr><w:r><w:t>sigue</w:t></w:r></w:p>' + p("y esto")))).toBe("sigue\ny esto");
  });
  it("contenido alternativo: solo `mc:Choice` (el respaldo `mc:Fallback` es lo mismo en otro formato) y el cuadro de texto se lee UNA vez", async () => {
    const caja = (t: string) => `<w:txbxContent>${p(t)}</w:txbxContent>`;
    const alt = `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx>${caja("texto de la caja")}</wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:textbox>${caja("texto de la caja")}</v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`;
    expect(await texto(docx(p("antes") + alt + p("después")))).toBe("antes\ntexto de la caja\n\ndespués");
  });
  it("un cuadro de texto antiguo (VML, sin contenido alternativo) también se lee una vez", async () => {
    expect(await texto(docx(`<w:p><w:r><w:pict><v:textbox><w:txbxContent>${p("caja vieja")}</w:txbxContent></v:textbox></w:pict></w:r></w:p>`))).toBe("caja vieja");
  });
  it("Unicode: ñ, acentos y emoji; y texto partido en varios `w:t`", async () => {
    expect(await texto(docx('<w:p><w:r><w:t>aña</w:t></w:r><w:r><w:t>dir 😀 México</w:t></w:r></w:p>'))).toBe("añadir 😀 México");
  });
  it("guiones sin salto y espacios conservados con xml:space", async () => {
    expect(await texto(docx('<w:p><w:r><w:t xml:space="preserve">a </w:t><w:noBreakHyphen/><w:t xml:space="preserve"> b</w:t></w:r></w:p>'))).toBe("a - b");
  });
});

describe("extraerDocx — qué NO se lee y se AVISA (nunca en silencio)", () => {
  const nota = (id: number, t: string, tipo?: string) => `<w:footnote w:id="${id}"${tipo ? ` w:type="${tipo}"` : ""}>${t ? p(t) : '<w:p><w:r><w:separator/></w:r></w:p>'}</w:footnote>`;
  it("notas al pie con texto → aviso; solo los separadores de Word → sin aviso", async () => {
    expect(await avisosDe(docx(p("x"), [parteWord("word/footnotes.xml", nota(-1, "", "separator") + nota(0, "", "continuationSeparator") + nota(1, "una nota real"))]))).toEqual(["notas_al_pie"]);
    expect(await avisosDe(docx(p("x"), [parteWord("word/footnotes.xml", nota(-1, "", "separator") + nota(0, "", "continuationSeparator"))]))).toEqual([]);
  });
  it("notas al final, encabezados y pies, comentarios, gráficos y diagramas", async () => {
    const b = docx(p("x"), [
      parteWord("word/endnotes.xml", nota(1, "nota final")),
      parteWord("word/header1.xml", p("Encabezado")),
      parteWord("word/footer2.xml", p("Pie")),
      parteWord("word/comments.xml", p("un comentario")),
      parteWord("word/charts/chart1.xml", "<c:chart/>"),
    ]);
    expect(await avisosDe(b)).toEqual(["notas_al_final", "encabezados_pies", "comentarios", "graficos_diagramas"]);
    expect(await avisosDe(docx(p("x"), [parteWord("word/diagrams/data1.xml", "<d/>")]))).toEqual(["graficos_diagramas"]);
  });
  it("un encabezado vacío (sin texto) no genera aviso", async () => {
    expect(await avisosDe(docx(p("x"), [parteWord("word/header1.xml", "<w:p/>")]))).toEqual([]);
  });
  it("los avisos traen texto en español, sin jerga", async () => {
    const r = await leer(docx(p("x"), [parteWord("word/footnotes.xml", nota(1, "n"))]));
    expect(r.ok && r.avisos[0].texto).toBe("Este documento tiene notas al pie que no se leyeron.");
  });
  it("una parte auxiliar demasiado grande para inspeccionarla se avisa por precaución", async () => {
    const grande = parteWord("word/footnotes.xml", "<!--" + randomBytes(4.5 * 1024 * 1024).toString("base64") + "-->");
    expect(await avisosDe(docx(p("x"), [grande]))).toEqual(["notas_al_pie"]);
  });
});

describe("extraerDocx — límites y rechazos", () => {
  it("capacidad: el rechazo lo decide la longitud EXACTA del texto final (no la holgura del conteo)", async () => {
    const b = docx(p("a".repeat(100)));
    expect(await texto(b, { capacidad: 100 })).toBe("a".repeat(100));
    expect(await texto(b, { capacidad: 99 })).toBe("RECHAZO:tope_caracteres");
  });
  it("un documento de muchísimos párrafos se corta en cuanto pasa la capacidad más la holgura, sin leerlo todo", async () => {
    const b = docx(p("a".repeat(2000)).repeat(500));
    expect(await texto(b, { capacidad: 10_000 })).toBe("RECHAZO:tope_caracteres");
  });
  it("sin texto (o con otro prefijo de espacio de nombres) → sin_texto", async () => {
    expect(await texto(docx("<w:p/>"))).toBe("RECHAZO:sin_texto");
    expect(await texto(docx('<x:p><x:r><x:t>hola</x:t></x:r></x:p>'))).toBe("RECHAZO:sin_texto");
  });
  it("la parte XML pasa del límite declarado → parte_xml_excede (protege TIEMPO, no memoria)", async () => {
    expect(await texto(docx(p("hola")), { parteXmlMax: 10 })).toBe("RECHAZO:parte_xml_excede");
  });
  it("DOCTYPE dentro del cuerpo → xml_doctype, sin expandir entidades", async () => {
    const b = crearZip([
      { nombre: "[Content_Types].xml", datos: Buffer.from(CT) },
      { nombre: "word/document.xml", datos: Buffer.from('<!DOCTYPE d [<!ENTITY a "bbbb">]><w:document><w:body><w:p><w:r><w:t>&a;</w:t></w:r></w:p></w:body></w:document>') },
    ]).buf;
    expect(await texto(b)).toBe("RECHAZO:xml_doctype");
  });
  it("la cabecera miente sobre el tamaño del cuerpo → zip_inconsistente (la misma extracción cuenta)", async () => {
    const b = crearZip([
      { nombre: "[Content_Types].xml", datos: Buffer.from(CT) },
      { nombre: "word/document.xml", datos: Buffer.from("<w:p><w:r><w:t>x</w:t></w:r></w:p>".repeat(100_000)), declaradoDesc: 5000 },
    ]).buf;
    expect(await texto(b)).toBe("RECHAZO:zip_inconsistente");
  });
  it("CRC32 de la parte que no coincide → zip_crc_invalido", async () => {
    const b = crearZip([
      { nombre: "[Content_Types].xml", datos: Buffer.from(CT) },
      { nombre: "word/document.xml", datos: Buffer.from("<w:document><w:body>" + p("hola") + "</w:body></w:document>"), crcDeclarado: 1 },
    ]).buf;
    expect(await texto(b)).toBe("RECHAZO:zip_crc_invalido");
  });
  it("la guardia de tiempo aborta como tiempo_excedido", async () => {
    let t = 0;
    const g = crearGuardia(1000, () => t);
    t = 5000;
    expect(await texto(docx(p("hola").repeat(1000)), { guardia: g })).toBe("RECHAZO:tiempo_excedido");
  });
  it("un token XML enorme sin cerrar → xml_token_excede", async () => {
    const b = crearZip([
      { nombre: "[Content_Types].xml", datos: Buffer.from(CT) },
      { nombre: "word/document.xml", datos: Buffer.concat([Buffer.from("<w:document><w:body><w:p w:x=\""), Buffer.from(randomBytes(2.3 * 1024 * 1024).toString("base64"))]) },
    ]).buf;
    expect(await texto(b)).toBe("RECHAZO:xml_token_excede");
  });
});

describe("extraerDocx — el corte por capacidad es temprano (protege tiempo y trabajo, no solo el resultado)", () => {
  it("con una capacidad pequeña se rechaza leyendo una fracción del documento, no el documento completo", async () => {
    const contadora = () => {
      const g = { n: 0, revisar() { g.n++; } };
      return g;
    };
    const cuerpo = Array.from({ length: 6000 }, () => p(randomBytes(900).toString("base64"))).join("");
    const b = docx(cuerpo);
    const completa = contadora();
    expect((await leer(b, { capacidad: 1e9, guardia: completa })).ok).toBe(true);
    const corta = contadora();
    expect(await texto(b, { capacidad: 5000, guardia: corta })).toBe("RECHAZO:tope_caracteres");
    expect(completa.n).toBeGreaterThan(200);
    expect(corta.n).toBeLessThan(completa.n / 10);
  });
});
