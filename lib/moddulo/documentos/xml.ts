// lib/moddulo/documentos/xml.ts
// Tokenizador XML mínimo y ENDURECIDO para las partes de OOXML (archivos NO confiables), en streaming. SOLO SERVIDOR (StringDecoder).
//  • DOCTYPE: se RECHAZA (ninguna parte de un DOCX/XLSX legítimo lo trae) → «billion laughs» y entidades externas no existen.
//  • Entidades: solo las cinco predefinidas y las numéricas con un código válido de XML; lo demás NO se expande y queda como texto literal.
//    Una sola pasada, sin recursión: una entidad nunca produce otra.
//  • Un token (etiqueta, comentario, CDATA) que no se cierra no puede crecer más de `TOKEN_XML_MAX`.
import { StringDecoder } from "node:string_decoder";
import { PARTE_PEQUENA_MAX, TOKEN_XML_MAX } from "./constantes";
import { trozos, type EntradaZip } from "./zipSeguro";
import type { Guardia } from "./guardiaTiempo";

export class XmlRechazado extends Error {
  constructor(public motivo: string = "xml_no_admitido") {
    super(motivo);
    this.name = "XmlRechazado";
  }
}

const PREDEFINIDAS: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** Un carácter válido de XML 1.0 (https://www.w3.org/TR/xml/#charsets). */
function esCaracterXml(c: number): boolean {
  return c === 0x9 || c === 0xa || c === 0xd || (c >= 0x20 && c <= 0xd7ff) || (c >= 0xe000 && c <= 0xfffd) || (c >= 0x10000 && c <= 0x10ffff);
}
/** Decodifica entidades en UNA pasada. Lo que no es una entidad válida se deja tal cual (literal). */
export function decodificar(s: string): string {
  if (s.indexOf("&") < 0) return s;
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/g, (todo, e: string) => {
    if (e[0] !== "#") return PREDEFINIDAS[e];
    const c = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return esCaracterXml(c) ? String.fromCodePoint(c) : todo;
  });
}
export function atributo(attrs: string, nombre: string): string | undefined {
  const m = new RegExp(`(?:^|\\s)${nombre.replace(/[:.]/g, "\\$&")}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs);
  return m ? decodificar(m[1] ?? m[2] ?? "") : undefined;
}

export type AlEtiqueta = (nombre: string, cierre: boolean, autocierre: boolean, attrs: string) => void;
export class Tokenizador {
  private resto = "";
  private dec = new StringDecoder("utf8");
  constructor(private etiqueta: AlEtiqueta, private texto: (t: string) => void) {}

  push(chunk: Buffer, fin = false): void {
    this.resto += fin ? this.dec.end(chunk) : this.dec.write(chunk);
    const s = this.resto;
    let i = 0;
    for (;;) {
      const lt = s.indexOf("<", i);
      if (lt < 0) {
        // Texto sin etiqueta siguiente: se entrega, salvo una posible entidad cortada al final (se completa con el siguiente trozo).
        let corte = s.length;
        const amp = s.lastIndexOf("&");
        if (!fin && amp >= i && s.length - amp < 12 && s.indexOf(";", amp) < 0) corte = amp;
        if (corte > i) this.texto(decodificar(s.slice(i, corte)));
        this.resto = s.slice(corte);
        return;
      }
      if (lt > i) this.texto(decodificar(s.slice(i, lt)));
      if (s.startsWith("<!DOCTYPE", lt) || s.startsWith("<!ENTITY", lt) || s.startsWith("<!ELEMENT", lt) || s.startsWith("<!ATTLIST", lt)) throw new XmlRechazado("xml_doctype");
      if (s.startsWith("<!--", lt)) {
        const f = s.indexOf("-->", lt);
        if (f < 0) return this.guarda(s, lt);
        i = f + 3;
        continue;
      }
      if (s.startsWith("<![CDATA[", lt)) {
        const f = s.indexOf("]]>", lt);
        if (f < 0) return this.guarda(s, lt);
        this.texto(s.slice(lt + 9, f));
        i = f + 3;
        continue;
      }
      // Un `<!` o `<` incompleto al final del trozo puede ser el comienzo de un DOCTYPE cortado: se espera al siguiente trozo.
      const gt = s.indexOf(">", lt);
      if (gt < 0) return this.guarda(s, lt);
      const cuerpo = s.slice(lt + 1, gt);
      i = gt + 1;
      if (cuerpo[0] === "?" || cuerpo[0] === "!") continue;
      const cierre = cuerpo[0] === "/";
      const autocierre = cuerpo.endsWith("/");
      const m = /^\/?\s*([^\s/>]+)([\s\S]*?)\/?$/.exec(cuerpo);
      if (m) this.etiqueta(m[1], cierre, autocierre, m[2]);
    }
  }
  private guarda(s: string, desde: number): void {
    this.resto = s.slice(desde);
    if (this.resto.length > TOKEN_XML_MAX) throw new XmlRechazado("xml_token_excede");
  }
}

/** Recorre una parte del ZIP con el tokenizador, sobre `trozos()` (la única extracción). */
export async function recorrerParte(b: Buffer, e: EntradaZip, tk: Tokenizador, op: { tope?: number; guardia?: Guardia } = {}): Promise<void> {
  for await (const c of trozos(b, e, { tope: op.tope, guardia: op.guardia })) tk.push(c);
  tk.push(Buffer.alloc(0), true);
}

/** ¿La parte contiene algún texto no vacío dentro de las etiquetas `etiquetaTexto`? Para avisar de partes que NO se leen (notas, encabezados…). */
export async function parteTieneTexto(b: Buffer, e: EntradaZip, etiquetaTexto: string, guardia?: Guardia): Promise<boolean> {
  if (e.desc > PARTE_PEQUENA_MAX) return true; // demasiado grande para inspeccionarla: se avisa por precaución
  let dentro = false;
  let hay = false;
  const tk = new Tokenizador(
    (n, cierre, auto) => {
      if (n === etiquetaTexto) dentro = !cierre && !auto;
    },
    (t) => {
      if (dentro && t.trim() !== "") hay = true;
    }
  );
  try {
    await recorrerParte(b, e, tk, { tope: PARTE_PEQUENA_MAX, guardia });
  } catch (err) {
    if (err instanceof XmlRechazado || (err as { motivo?: string })?.motivo !== undefined) return true; // no se pudo inspeccionar: se avisa
    throw err;
  }
  return hay;
}
