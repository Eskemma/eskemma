// lib/moddulo/documentos/extraerXlsx.test.ts
import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { detectar } from "./detectar";
import { extraerXlsx, serialAFecha } from "./extraerXlsx";
import { crearGuardia } from "./guardiaTiempo";
import { CT, celda as c, fila as f, xlsx, type HojaPrueba } from "./__tests__/fixtures/ooxmlPrueba";
import { crearZip, type EntradaCrear } from "./__tests__/fixtures/zipPrueba";

async function leer(b: Buffer, op: Parameters<typeof extraerXlsx>[2] = {}) {
  const d = detectar(b);
  if (!d.ok || d.tipo !== "xlsx") throw new Error("no es xlsx: " + JSON.stringify(d));
  return extraerXlsx(b, d.zip!, op);
}
const texto = async (b: Buffer, op?: Parameters<typeof extraerXlsx>[2]) => {
  const r = await leer(b, op);
  return r.ok ? r.texto : `RECHAZO:${r.motivo}`;
};
const avisosDe = async (b: Buffer) => {
  const r = await leer(b);
  return r.ok ? r.avisos.map((a) => a.codigo + (a.cantidad ? `:${a.cantidad}` : "")) : [`RECHAZO:${r.motivo}`];
};
const hoja = (nombre: string, filas: string, estado?: HojaPrueba["estado"]): HojaPrueba => ({ nombre, filas, estado });
const extra = (nombre: string, xml: string): EntradaCrear => ({ nombre, datos: Buffer.from(xml) });

describe("extraerXlsx — cómo guarda Excel", () => {
  it("cadenas compartidas: se resuelven esté la tabla ANTES o DESPUÉS de las hojas (Excel la guarda después)", async () => {
    const cadenas = ["<t>Pregunta</t>", "<t>Respuesta</t>", "<t>Uno</t>"];
    const filas = f(1, c("A1", "0", "s") + c("B1", "1", "s")) + f(2, c("A2", "2", "s") + c("B2", "42"));
    for (const antes of [false, true]) expect(await texto(xlsx([hoja("Hoja1", filas)], { cadenas, sharedStringsAntes: antes }))).toBe("# Hoja1\nPregunta\tRespuesta\nUno\t42");
  });
  it("texto enriquecido (se unen sus partes) y fonética (se omite)", async () => {
    const cadenas = ["<r><t>Texto </t></r><r><rPr><b/></rPr><t>enriquecido</t></r><rPh><t>FONETICA</t></rPh>"];
    expect(await texto(xlsx([hoja("H", f(1, c("A1", "0", "s")))], { cadenas }))).toBe("# H\nTexto enriquecido");
  });
  it("texto en línea con entidades, y valores de fórmulas (guardados) tanto numéricos como de texto", async () => {
    const filas = f(1, '<c r="A1" t="inlineStr"><is><t>a &amp; &lt;b&gt;</t></is></c>' + '<c r="B1"><f>1+1</f><v>2</v></c>' + '<c r="C1" t="str"><f>"a"&amp;"b"</f><v>ab</v></c>' + '<c r="D1"><f>NOW()</f></c>');
    expect(await texto(xlsx([hoja("H", filas)]))).toBe("# H\na & <b>\t2\tab");
  });
  it("booleanos, errores y números", async () => {
    const filas = f(1, c("A1", "1", "b") + c("B1", "0", "b") + c("C1", "#DIV/0!", "e") + c("D1", "3.14159") + c("E1", "007"));
    expect(await texto(xlsx([hoja("H", filas)]))).toBe("# H\nVERDADERO\tFALSO\t#DIV/0!\t3.14159\t007");
  });
  it("fechas: formato incorporado, personalizado, con hora y sistema 1904; un número con formato normal no se toca", async () => {
    const estilos = '<styleSheet><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs></styleSheet>';
    const filas = f(1, c("A1", "45292", undefined, 1) + c("B1", "45292", undefined, 2) + c("C1", "45292.5", undefined, 1) + c("D1", "45292", undefined, 3) + c("E1", "45292", undefined, 0));
    expect(await texto(xlsx([hoja("H", filas)], { estilos }))).toBe("# H\n2024-01-01\t2024-01-01\t2024-01-01 12:00\t45292\t45292");
    expect(await texto(xlsx([hoja("H", f(1, c("A1", "0", undefined, 1)))], { estilos, date1904: true }))).toBe("# H\n1904-01-01");
    expect(serialAFecha(1e15, false)).toBe("1000000000000000"); // un serial imposible no rompe: queda como número
  });
  it("hojas en el orden del libro, cada una con su encabezado, separadas por una línea vacía", async () => {
    const b = xlsx([hoja("Primera", f(1, c("A1", "1"))), hoja("Segunda", f(1, c("A1", "2")))]);
    expect(await texto(b)).toBe("# Primera\n1\n\n# Segunda\n2");
  });
  it("una hoja sin valores no deja ni encabezado", async () => {
    expect(await texto(xlsx([hoja("Vacía", f(1, '<c r="A1"/>')), hoja("Con datos", f(1, c("A1", "1")))]))).toBe("# Con datos\n1");
  });
  it("huecos de columnas y filas sueltas: las celdas ausentes quedan vacías; las filas sin valores no se escriben", async () => {
    const filas = f(1, c("A1", "1") + c("C1", "3")) + f(2, '<c r="A2"/><c r="B2"/>') + f(5, c("B5", "5"));
    expect(await texto(xlsx([hoja("H", filas)]))).toBe("# H\n1\t\t3\n\t5");
  });
  it("tabuladores y saltos de línea dentro de una celda se cambian por un espacio (no rompen la fila)", async () => {
    const cadenas = ["<t>línea 1\nlínea 2\tcon tab</t>"];
    expect(await texto(xlsx([hoja("H", f(1, c("A1", "0", "s") + c("B1", "x", "str")))], { cadenas }))).toBe("# H\nlínea 1 línea 2 con tab\tx");
  });
  it("celdas combinadas: solo la celda de origen (las demás quedan vacías)", async () => {
    const filas = f(1, c("A1", "0", "s") + '<c r="B1"/>') + f(2, c("A2", "1"));
    const b = xlsx([hoja("H", filas)], { cadenas: ["<t>Título combinado</t>"], extras: [] });
    expect(await texto(b)).toBe("# H\nTítulo combinado\n1");
  });
  it("referencias de columna fuera de A..XFD y un índice de cadena inexistente no rompen nada", async () => {
    const filas = f(1, c("ZZZZ1", "x", "str") + c("A1", "9", "s") + c("B1", "ok", "str"));
    expect(await texto(xlsx([hoja("H", filas)], { cadenas: ["<t>solo una</t>"] }))).toBe("# H\n\tok");
  });
});

describe("extraerXlsx — hojas ocultas y lo que no se lee", () => {
  const dos = [hoja("Visible", f(1, c("A1", "1"))), hoja("Auxiliar", f(1, c("A1", "2")), "hidden"), hoja("Muy oculta", f(1, c("A1", "3")), "veryHidden")];
  it("las hojas ocultas NO se leen y se avisa cuántas (hidden y veryHidden)", async () => {
    const r = await leer(xlsx(dos));
    expect(r.ok && r.texto).toBe("# Visible\n1");
    expect(r.ok && r.avisos).toEqual([{ codigo: "hojas_ocultas", cantidad: 2, texto: "2 hojas ocultas no se leyeron." }]);
    const una = await leer(xlsx([dos[0], dos[1]]));
    expect(una.ok && una.avisos[0].texto).toBe("Una hoja oculta no se leyó.");
  });
  it("con `incluirOcultas` se leen todas y no hay aviso", async () => {
    const r = await leer(xlsx(dos), { incluirOcultas: true });
    expect(r.ok && r.texto).toBe("# Visible\n1\n\n# Auxiliar\n2\n\n# Muy oculta\n3");
    expect(r.ok && r.avisos).toEqual([]);
  });
  it("comentarios, gráficos y cuadros de texto de dibujos se avisan", async () => {
    const base = [hoja("H", f(1, c("A1", "1")))];
    expect(await avisosDe(xlsx(base, { extras: [extra("xl/comments1.xml", "<comments/>")] }))).toEqual(["comentarios"]);
    expect(await avisosDe(xlsx(base, { extras: [extra("xl/charts/chart1.xml", "<c/>")] }))).toEqual(["graficos_diagramas"]);
    expect(await avisosDe(xlsx(base, { extras: [extra("xl/drawings/drawing1.xml", "<xdr><a:t>texto en un cuadro</a:t></xdr>")] }))).toEqual(["cuadros_de_texto"]);
    expect(await avisosDe(xlsx(base, { extras: [extra("xl/drawings/drawing1.xml", "<xdr><a:t></a:t></xdr>")] }))).toEqual([]);
  });
});

describe("extraerXlsx — límites y rechazos", () => {
  it("el conteo es el MISMO que queda en texto.txt: con la capacidad exacta pasa y con uno menos se rechaza", async () => {
    const b = xlsx([hoja("H", f(1, c("A1", "abc", "str") + c("B1", "de", "str")) + f(2, c("A2", "1")))]);
    const r = await leer(b);
    if (!r.ok) throw new Error("debía leerse");
    const n = r.texto.length;
    expect(await texto(b, { capacidad: n })).toBe(r.texto);
    expect(await texto(b, { capacidad: n - 1 })).toBe("RECHAZO:tope_caracteres");
  });
  it("una hoja enorme se corta al pasar la capacidad más la holgura sin leerla toda", async () => {
    const muchas = Array.from({ length: 5000 }, (_, i) => f(i + 1, c(`A${i + 1}`, "x".repeat(50), "str"))).join("");
    expect(await texto(xlsx([hoja("H", muchas)]), { capacidad: 5000 })).toBe("RECHAZO:tope_caracteres");
  });
  it("sin ningún valor → sin_texto", async () => {
    expect(await texto(xlsx([hoja("H", f(1, '<c r="A1"/>'))]))).toBe("RECHAZO:sin_texto");
  });
  it("la tabla de cadenas pasa de su límite → parte_xml_excede; la hoja pasa del límite de parte → parte_xml_excede", async () => {
    const b = xlsx([hoja("H", f(1, c("A1", "0", "s")))], { cadenas: ["<t>x</t>"] });
    expect(await texto(b, { cadenasXmlMax: 10 })).toBe("RECHAZO:parte_xml_excede");
    expect(await texto(b, { parteXmlMax: 10 })).toBe("RECHAZO:parte_xml_excede");
  });
  it("DOCTYPE en una hoja → xml_doctype", async () => {
    const b = xlsx([hoja("H", "")], { extras: [] });
    const roto = xlsx([{ nombre: "H", filas: '<!DOCTYPE x [<!ENTITY a "b">]>' }]);
    expect(await texto(b)).toBe("RECHAZO:sin_texto");
    expect(await texto(roto)).toBe("RECHAZO:xml_doctype");
  });
  it("la guardia de tiempo aborta como tiempo_excedido", async () => {
    let t = 0;
    const g = crearGuardia(1000, () => t);
    t = 9999;
    expect(await texto(xlsx([hoja("H", f(1, c("A1", "1")))]), { guardia: g })).toBe("RECHAZO:tiempo_excedido");
  });
  it("la tabla de cadenas con miles de entradas pequeñas se lee completa y las referencias caen donde deben", async () => {
    const cadenas = Array.from({ length: 5000 }, (_, i) => `<t>c${i}</t>`);
    expect(await texto(xlsx([hoja("H", f(1, c("A1", "4999", "s") + c("B1", "0", "s")))], { cadenas }))).toBe("# H\nc4999\tc0");
  });
  it("un libro cuya relación apunta a una hoja que no existe en el archivo → rechazo sin_texto (no se inventa nada)", async () => {
    const wb = `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="H" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/noexiste.xml"/></Relationships>`;
    const b = crearZip([
      { nombre: "[Content_Types].xml", datos: Buffer.from(CT) },
      { nombre: "xl/workbook.xml", datos: Buffer.from(wb) },
      { nombre: "xl/_rels/workbook.xml.rels", datos: Buffer.from(rels) },
    ]).buf;
    expect(await texto(b)).toBe("RECHAZO:sin_texto");
  });
});

describe("extraerXlsx — el corte por capacidad es temprano (protege tiempo y trabajo, no solo el resultado)", () => {
  // La guardia se invoca una vez por cada trozo descomprimido que se consume: contarla mide cuánto se leyó antes de cortar.
  const contadora = () => {
    const g = { n: 0, revisar() { g.n++; } };
    return g;
  };
  const relleno = () => randomBytes(900).toString("base64"); // incompresible: genera muchos trozos sin disparar la razón de compresión
  it("con una capacidad pequeña se rechaza leyendo una fracción de la hoja, no la hoja completa", async () => {
    const filas = Array.from({ length: 6000 }, (_, i) => f(i + 1, c(`A${i + 1}`, relleno(), "str"))).join("");
    const b = xlsx([hoja("H", filas)]);
    const completa = contadora();
    expect(await texto(b, { capacidad: 1e9, guardia: completa })).toMatch(/^# H\n/); // sin tope: la lee entera
    const corta = contadora();
    expect(await texto(b, { capacidad: 5000, guardia: corta })).toBe("RECHAZO:tope_caracteres");
    expect(completa.n).toBeGreaterThan(200);
    expect(corta.n).toBeLessThan(completa.n / 10);
  });
});
