// lib/moddulo/documentos/extraerDocx.ts
// Texto de un DOCX con lector PROPIO en streaming sobre `zipSeguro.trozos()` (sin mammoth). SOLO SERVIDOR.
//
// QUÉ SE LEE (el cuerpo, `word/document.xml`):
//  • párrafos (cada uno termina en salto de línea), tabulaciones y saltos de línea, tablas (el texto de sus celdas, párrafo por párrafo), listas
//    (el texto de cada elemento; los NÚMEROS o viñetas de la lista no son texto del documento y no se leen), hipervínculos, campos (el resultado, no
//    el código), controles de contenido, y cuadros de texto del cuerpo.
//  • control de cambios: el texto FINAL (lo insertado se lee; lo eliminado y lo movido de su sitio original, no).
//  • contenido alternativo duplicado (`mc:AlternateContent`): solo `mc:Choice` (el `mc:Fallback` es la misma cosa en otro formato).
// QUÉ NO SE LEE y SE AVISA (nunca en silencio): notas al pie y al final, encabezados y pies de página, comentarios, gráficos y diagramas.
// LÍMITES: se asume el prefijo `w:` (el que usan Word, LibreOffice y Google Docs); otro prefijo produce 0 caracteres → `sin_texto`.
import { CAPACIDAD_CARACTERES, HOLGURA_CONTEO, PARTE_XML_MAX } from "./constantes";
import { aviso } from "./avisos";
import { parteTieneTexto, recorrerParte, Tokenizador, XmlRechazado } from "./xml";
import { ZipError, type EntradaZip } from "./zipSeguro";
import { TiempoExcedido, type Guardia } from "./guardiaTiempo";
import type { Aviso, ResultadoExtraccion } from "./tipos";

export interface OpcionesDocx {
  capacidad?: number;
  parteXmlMax?: number;
  guardia?: Guardia;
}
class TopeCaracteres extends Error {}

export function motivoDeError(err: unknown): string | null {
  if (err instanceof TopeCaracteres) return "tope_caracteres";
  if (err instanceof TiempoExcedido) return "tiempo_excedido";
  if (err instanceof ZipError) return err.motivo;
  if (err instanceof XmlRechazado) return err.motivo;
  return null;
}

export async function extraerDocx(b: Buffer, zip: Map<string, EntradaZip>, op: OpcionesDocx = {}): Promise<ResultadoExtraccion> {
  const capacidad = op.capacidad ?? CAPACIDAD_CARACTERES;
  const parteMax = op.parteXmlMax ?? PARTE_XML_MAX;
  const e = zip.get("word/document.xml");
  if (!e) return { ok: false, motivo: "formato_no_admitido" };
  if (e.desc > parteMax) return { ok: false, motivo: "parte_xml_excede" };
  const salida: string[] = [];
  let n = 0;
  let enT = false;
  let saltar = 0; // profundidad dentro de lo que no se lee (texto eliminado, contenido alternativo de respaldo)
  const anade = (s: string) => {
    salida.push(s);
    n += s.length;
    if (n > capacidad + HOLGURA_CONTEO) throw new TopeCaracteres();
  };
  const abre = (nombre: string, cierre: boolean, auto: boolean) => !cierre && !auto && nombre.length > 0;
  const tk = new Tokenizador(
    (nombre, cierre, auto) => {
      // Lo que se salta: texto eliminado por el control de cambios y el respaldo del contenido alternativo.
      if (nombre === "w:del" || nombre === "w:moveFrom" || nombre === "mc:Fallback") {
        if (!auto) saltar += cierre ? -1 : 1;
        if (saltar < 0) saltar = 0;
        return;
      }
      if (saltar > 0) return;
      if (nombre === "w:t") enT = abre(nombre, cierre, auto);
      else if (nombre === "w:p" && cierre) anade("\n");
      else if ((nombre === "w:tab" || nombre === "w:ptab") && !cierre) anade("\t");
      else if ((nombre === "w:br" || nombre === "w:cr") && !cierre) anade("\n");
      else if (nombre === "w:noBreakHyphen" && !cierre) anade("-");
    },
    (t) => {
      if (enT && saltar === 0 && t) anade(t);
    }
  );
  try {
    await recorrerParte(b, e, tk, { tope: parteMax, guardia: op.guardia });
  } catch (err) {
    const m = motivoDeError(err);
    if (m) return { ok: false, motivo: m };
    throw err;
  }
  const texto = salida.join("").trim();
  if (texto.length === 0) return { ok: false, motivo: "sin_texto" };
  if (texto.length > capacidad) return { ok: false, motivo: "tope_caracteres" };
  let avisos: Aviso[];
  try {
    avisos = await avisosDeDocx(b, zip, op.guardia);
  } catch (err) {
    const m = motivoDeError(err);
    if (m) return { ok: false, motivo: m };
    throw err;
  }
  return { ok: true, texto, avisos };
}

/** Partes con texto que este lector NO cubre. Una parte que no se puede inspeccionar se avisa por precaución. */
async function avisosDeDocx(b: Buffer, zip: Map<string, EntradaZip>, guardia?: Guardia): Promise<Aviso[]> {
  const avisos: Aviso[] = [];
  const conTexto = async (nombres: string[]) => {
    for (const nombre of nombres) {
      const e = zip.get(nombre);
      if (e && (await parteTieneTexto(b, e, "w:t", guardia))) return true;
    }
    return false;
  };
  const nombresQue = (re: RegExp) => [...zip.keys()].filter((k) => re.test(k));
  if (await conTexto(["word/footnotes.xml"])) avisos.push(aviso("notas_al_pie"));
  if (await conTexto(["word/endnotes.xml"])) avisos.push(aviso("notas_al_final"));
  if (await conTexto(nombresQue(/^word\/(header|footer)\d*\.xml$/))) avisos.push(aviso("encabezados_pies"));
  if (await conTexto(["word/comments.xml"])) avisos.push(aviso("comentarios"));
  if (nombresQue(/^word\/(charts|diagrams)\//).length > 0) avisos.push(aviso("graficos_diagramas"));
  return avisos;
}
