// lib/moddulo/documentos/__tests__/fixtures/ooxmlPrueba.ts
// Constructores de DOCX y XLSX sintéticos SOLO PARA PRUEBAS (con la forma de lo que guarda Word o Excel). Sin red ni disco.
import { crearZip, type EntradaCrear } from "./zipPrueba";

const NS_W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
export const CT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`;
const e = (nombre: string, datos: string | Buffer): EntradaCrear => ({ nombre, datos: typeof datos === "string" ? Buffer.from(datos) : datos });

export const p = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
export function docx(cuerpo: string, extras: EntradaCrear[] = []): Buffer {
  return crearZip([
    e("[Content_Types].xml", CT),
    e("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS_W}><w:body>${cuerpo}</w:body></w:document>`),
    ...extras,
  ]).buf;
}
export const parteWord = (nombre: string, contenido: string): EntradaCrear => e(nombre, `<?xml version="1.0"?><w:root ${NS_W}>${contenido}</w:root>`);

export interface HojaPrueba {
  nombre: string;
  filas: string; // XML de <row>…
  estado?: "hidden" | "veryHidden" | "visible";
}
export interface OpcionesXlsxPrueba {
  cadenas?: string[]; // XML interior de cada <si> (ya con sus etiquetas)
  estilos?: string;
  date1904?: boolean;
  extras?: EntradaCrear[];
  sharedStringsAntes?: boolean; // por defecto DESPUÉS de las hojas, como lo guarda Excel
}
export function xlsx(hojas: HojaPrueba[], op: OpcionesXlsxPrueba = {}): Buffer {
  const wb = `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr${op.date1904 ? ' date1904="1"' : ""}/><sheets>${hojas
    .map((h, i) => `<sheet name="${h.nombre}" sheetId="${i + 1}"${h.estado ? ` state="${h.estado}"` : ""} r:id="rId${i + 1}"/>`)
    .join("")}</sheets></workbook>`;
  const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas
    .map((_, i) => `<Relationship Id="rId${i + 1}" Type="x/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join("")}</Relationships>`;
  const ss = op.cadenas ? e("xl/sharedStrings.xml", `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${op.cadenas.map((c) => `<si>${c}</si>`).join("")}</sst>`) : null;
  const hojasE = hojas.map((h, i) => e(`xl/worksheets/sheet${i + 1}.xml`, `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${h.filas}</sheetData></worksheet>`));
  return crearZip([
    e("[Content_Types].xml", CT),
    e("xl/workbook.xml", wb),
    e("xl/_rels/workbook.xml.rels", rels),
    ...(ss && op.sharedStringsAntes ? [ss] : []),
    ...hojasE,
    ...(op.estilos ? [e("xl/styles.xml", op.estilos)] : []),
    ...(ss && !op.sharedStringsAntes ? [ss] : []),
    ...(op.extras ?? []),
  ]).buf;
}
export const celda = (ref: string, valor: string, t?: string, s?: number) => `<c r="${ref}"${t ? ` t="${t}"` : ""}${s !== undefined ? ` s="${s}"` : ""}><v>${valor}</v></c>`;
export const fila = (n: number, celdas: string) => `<row r="${n}">${celdas}</row>`;
