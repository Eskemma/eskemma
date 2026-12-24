// lib/moddulo/documentos/extraerXlsx.ts
// Texto de un XLSX con lector PROPIO en streaming sobre `zipSeguro.trozos()` (sin exceljs, que no lee bien un Excel real en streaming y descomprime
// con otro lector). SOLO SERVIDOR.
//
// FORMATO DEL TEXTO (el MISMO que queda en `texto.txt`, y el que se cuenta contra `CAPACIDAD_CARACTERES`):
//   «# NombreDeHoja\n» + una línea por fila con algún valor (celdas separadas por tabulador; huecos = celdas vacías) + «\n\n» entre hojas.
// QUÉ SE LEE: cadenas compartidas (la tabla se lee PRIMERO por acceso directo, esté donde esté en el ZIP), texto en línea, números, fórmulas (su valor ya
//   calculado; sin valor guardado, vacío), booleanos (VERDADERO/FALSO), errores (el texto del error), fechas (AAAA-MM-DD, con hora si la hay, según el
//   estilo de la celda; sistema 1900 o 1904). Celdas combinadas: solo la celda de origen (las demás quedan vacías). Tabuladores y saltos de línea dentro
//   de una celda se cambian por un espacio. Referencias de columna fuera de A..XFD se ignoran.
// QUÉ NO SE LEE y SE AVISA: hojas ocultas (excluidas con aviso; `incluirOcultas` las incluye), comentarios, gráficos, cuadros de texto de dibujos.
import { CADENAS_XML_MAX, CAPACIDAD_CARACTERES, COLUMNAS_MAX, HOLGURA_CONTEO, PARTE_PEQUENA_MAX, PARTE_XML_MAX } from "./constantes";
import { aviso } from "./avisos";
import { atributo, parteTieneTexto, recorrerParte, Tokenizador } from "./xml";
import type { EntradaZip } from "./zipSeguro";
import type { Guardia } from "./guardiaTiempo";
import type { Aviso, ResultadoExtraccion } from "./tipos";
import { motivoDeError } from "./extraerDocx";

export interface OpcionesXlsx {
  capacidad?: number;
  parteXmlMax?: number;
  cadenasXmlMax?: number;
  guardia?: Guardia;
  incluirOcultas?: boolean;
}
class TopeCaracteres extends Error {}

const colIdx = (ref: string): number => {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
    if (n > COLUMNAS_MAX) return COLUMNAS_MAX + 1;
  }
  return n;
};
/** Formatos de fecha incorporados de Excel y los personalizados que contienen y/m/d/h/s fuera de comillas y corchetes. */
function esFormatoFecha(id: number, codigo?: string): boolean {
  if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return true;
  if (!codigo || /^general$/i.test(codigo)) return false;
  return /[ymdhs]/i.test(codigo.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""));
}
export function serialAFecha(v: number, d1904: boolean): string {
  const base = d1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const f = new Date(base + Math.round(v * 86400000));
  if (Number.isNaN(f.getTime())) return String(v);
  const iso = f.toISOString();
  return Number.isInteger(v) ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
}
/** Ruta de una relación (relativa a `xl/`, o absoluta con «/»), sin salir del paquete. */
function rutaRelativa(target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const partes = `xl/${target}`.split("/");
  const out: string[] = [];
  for (const p of partes) {
    if (p === "..") out.pop();
    else if (p !== "." && p !== "") out.push(p);
  }
  return out.join("/");
}
const limpiaCelda = (s: string) => s.replace(/[\t\r\n]+/g, " ");

export async function extraerXlsx(b: Buffer, zip: Map<string, EntradaZip>, op: OpcionesXlsx = {}): Promise<ResultadoExtraccion> {
  const capacidad = op.capacidad ?? CAPACIDAD_CARACTERES;
  const parteMax = op.parteXmlMax ?? PARTE_XML_MAX;
  const cadenasMax = op.cadenasXmlMax ?? CADENAS_XML_MAX;
  const g = op.guardia;
  const wbE = zip.get("xl/workbook.xml");
  if (!wbE) return { ok: false, motivo: "formato_no_admitido" };
  if (wbE.desc > PARTE_PEQUENA_MAX) return { ok: false, motivo: "parte_xml_excede" };
  try {
    // 1) Libro: hojas (nombre, relación, estado) y sistema de fechas.
    const hojas: { nombre: string; rid: string; oculta: boolean }[] = [];
    let d1904 = false;
    await recorrerParte(
      b,
      wbE,
      new Tokenizador((nombre, cierre, _a, attrs) => {
        if (cierre) return;
        if (nombre === "sheet") hojas.push({ nombre: atributo(attrs, "name") ?? "", rid: atributo(attrs, "r:id") ?? "", oculta: (atributo(attrs, "state") ?? "visible") !== "visible" });
        if (nombre === "workbookPr") {
          const v = atributo(attrs, "date1904");
          d1904 = v === "1" || v === "true";
        }
      }, () => undefined),
      { tope: PARTE_PEQUENA_MAX, guardia: g }
    );
    // 2) Relaciones del libro (Id → ruta de la hoja).
    const rels = new Map<string, string>();
    const relE = zip.get("xl/_rels/workbook.xml.rels");
    if (relE && relE.desc <= PARTE_PEQUENA_MAX) {
      await recorrerParte(
        b,
        relE,
        new Tokenizador((nombre, cierre, _a, attrs) => {
          if (!cierre && nombre === "Relationship") rels.set(atributo(attrs, "Id") ?? "", rutaRelativa(atributo(attrs, "Target") ?? ""));
        }, () => undefined),
        { tope: PARTE_PEQUENA_MAX, guardia: g }
      );
    }
    // 3) Estilos: solo para saber qué celdas son fechas.
    const numFmt = new Map<number, string>();
    const xfs: number[] = [];
    const stE = zip.get("xl/styles.xml");
    if (stE && stE.desc <= PARTE_PEQUENA_MAX) {
      let enXfs = false;
      await recorrerParte(
        b,
        stE,
        new Tokenizador((nombre, cierre, auto, attrs) => {
          if (nombre === "numFmt" && !cierre) numFmt.set(Number(atributo(attrs, "numFmtId")), atributo(attrs, "formatCode") ?? "");
          if (nombre === "cellXfs") enXfs = !cierre && !auto;
          if (enXfs && nombre === "xf" && !cierre) xfs.push(Number(atributo(attrs, "numFmtId") ?? 0));
        }, () => undefined),
        { tope: PARTE_PEQUENA_MAX, guardia: g }
      );
    }
    // 4) Tabla de cadenas compartidas, como la guarda Excel (texto enriquecido unido; la fonética se omite).
    const cadenas: string[] = [];
    const ssE = zip.get("xl/sharedStrings.xml");
    if (ssE) {
      if (ssE.desc > cadenasMax) return { ok: false, motivo: "parte_xml_excede" };
      let enSi = false;
      let enT = false;
      let enFon = 0;
      let acum = "";
      await recorrerParte(
        b,
        ssE,
        new Tokenizador((nombre, cierre, auto) => {
          if (nombre === "si") {
            if (!cierre) {
              enSi = !auto;
              acum = "";
              if (auto) cadenas.push("");
            } else {
              enSi = false;
              cadenas.push(acum);
            }
          } else if (nombre === "rPh") enFon += cierre ? -1 : auto ? 0 : 1;
          else if (nombre === "t") enT = enSi && !cierre && !auto && enFon === 0;
        }, (t) => {
          if (enT) acum += t;
        }),
        { tope: cadenasMax, guardia: g }
      );
    }
    // 5) Hojas, en el orden del libro.
    const salida: string[] = [];
    let total = 0;
    let ocultas = 0;
    for (const h of hojas) {
      if (h.oculta && !op.incluirOcultas) {
        ocultas++;
        continue;
      }
      const ruta = rels.get(h.rid);
      const e = ruta ? zip.get(ruta) : undefined;
      if (!e) continue;
      if (e.desc > parteMax) return { ok: false, motivo: "parte_xml_excede" };
      const encabezado = `# ${h.nombre}\n`;
      const filas: string[] = [];
      let enHoja = encabezado.length + 1;
      let fila: string[] = [];
      let hayFila = false;
      let celda: { col: number; t: string; s: number } | null = null;
      let enV = false;
      let enIs = false;
      let enT = false;
      let v = "";
      let is = "";
      const cierraCelda = () => {
        if (!celda) return;
        let val = "";
        const t = celda.t;
        if (t === "s") val = cadenas[Number(v)] ?? "";
        else if (t === "inlineStr") val = is;
        else if (t === "b") val = v === "1" ? "VERDADERO" : v === "0" ? "FALSO" : "";
        else if (t === "str" || t === "e" || t === "d") val = v;
        else if (v !== "") {
          const num = Number(v);
          const xf = xfs[celda.s] ?? 0;
          val = Number.isFinite(num) && esFormatoFecha(xf, numFmt.get(xf)) ? serialAFecha(num, d1904) : v;
        }
        if (celda.col >= 1 && celda.col <= COLUMNAS_MAX) {
          while (fila.length < celda.col - 1) fila.push("");
          fila[celda.col - 1] = limpiaCelda(val);
        }
        celda = null;
      };
      await recorrerParte(
        b,
        e,
        new Tokenizador((nombre, cierre, auto, attrs) => {
          if (nombre === "row") {
            if (!cierre) {
              fila = [];
              hayFila = !auto;
            } else if (hayFila) {
              cierraCelda();
              if (fila.some((c) => c !== undefined && c.trim() !== "")) {
                const l = fila.map((c) => c ?? "").join("\t").replace(/\t+$/, "");
                filas.push(l);
                enHoja += l.length + 1;
                if (total + enHoja > capacidad + HOLGURA_CONTEO) throw new TopeCaracteres();
              }
              hayFila = false;
            }
          } else if (nombre === "c") {
            if (!cierre) {
              cierraCelda();
              const r = atributo(attrs, "r");
              celda = { col: r ? colIdx(r) : fila.length + 1, t: atributo(attrs, "t") ?? "n", s: Number(atributo(attrs, "s") ?? 0) };
              v = "";
              is = "";
              if (auto) cierraCelda();
            } else cierraCelda();
          } else if (nombre === "v") enV = !cierre && !auto;
          else if (nombre === "is") enIs = !cierre && !auto;
          else if (nombre === "t") enT = enIs && !cierre && !auto;
        }, (t) => {
          if (enV) v += t;
          else if (enT) is += t;
        }),
        { tope: parteMax, guardia: g }
      );
      if (filas.length > 0) {
        const bloque = `${encabezado}${filas.join("\n")}\n\n`;
        salida.push(bloque);
        total += bloque.length;
        if (total > capacidad + HOLGURA_CONTEO) throw new TopeCaracteres();
      }
    }
    const texto = salida.join("").trim();
    if (texto.length === 0) return { ok: false, motivo: "sin_texto" };
    if (texto.length > capacidad) return { ok: false, motivo: "tope_caracteres" };
    const avisos: Aviso[] = [];
    if (ocultas > 0) avisos.push(aviso("hojas_ocultas", ocultas));
    const nombres = [...zip.keys()];
    const comentarios = nombres.filter((k) => /^xl\/(comments\d*|threadedComments\/[^/]+)\.xml$/.test(k));
    if (comentarios.length > 0) avisos.push(aviso("comentarios"));
    if (nombres.some((k) => /^xl\/charts\//.test(k))) avisos.push(aviso("graficos_diagramas"));
    const dibujos = nombres.filter((k) => /^xl\/drawings\/drawing\d*\.xml$/.test(k)).slice(0, 20);
    for (const d of dibujos) {
      if (await parteTieneTexto(b, zip.get(d)!, "a:t", g)) {
        avisos.push(aviso("cuadros_de_texto"));
        break;
      }
    }
    return { ok: true, texto, avisos };
  } catch (err) {
    if (err instanceof TopeCaracteres) return { ok: false, motivo: "tope_caracteres" };
    const m = motivoDeError(err);
    if (m) return { ok: false, motivo: m };
    throw err;
  }
}
