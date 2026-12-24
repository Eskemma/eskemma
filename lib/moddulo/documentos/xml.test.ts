// lib/moddulo/documentos/xml.test.ts
// Tokenizador XML endurecido: entidades solo las cinco y las numéricas válidas, DOCTYPE rechazado, tokens sin cierre acotados, trozos en cualquier corte.
import { describe, expect, it } from "vitest";
import { atributo, decodificar, Tokenizador, XmlRechazado } from "./xml";

function eventos(xml: string | Buffer[], fin = true): string {
  const log: string[] = [];
  const tk = new Tokenizador(
    (n, c, a, attrs) => log.push(`<${c ? "/" : ""}${n}${a ? "/" : ""}${attrs.trim() ? " " + attrs.trim() : ""}>`),
    (t) => log.push(`"${t}"`)
  );
  const trozos = typeof xml === "string" ? [Buffer.from(xml)] : xml;
  trozos.forEach((t, i) => tk.push(t, fin && i === trozos.length - 1));
  // Se unen textos contiguos (un mismo texto puede llegar en piezas según el corte).
  return log.reduce<string[]>((acc, e) => (e.startsWith('"') && acc.length && acc[acc.length - 1].startsWith('"') ? [...acc.slice(0, -1), acc[acc.length - 1].slice(0, -1) + e.slice(1)] : [...acc, e]), []).join(" ");
}
const cortes = (b: Buffer, tam: number) => Array.from({ length: Math.ceil(b.length / tam) }, (_, i) => b.subarray(i * tam, (i + 1) * tam));

describe("Tokenizador", () => {
  const doc = '<?xml version="1.0"?><a x="1" y=\'2\'><b/>hola &amp; ñandú 😀 &#65; &#x42;<![CDATA[<raw>&amp;]]><!-- c --></a>';
  const esperado = '<a x="1" y=\'2\'> <b/> "hola & ñandú 😀 A B<raw>&amp;" </a>';
  it("etiquetas, atributos, autocierre, texto, entidades, CDATA, comentarios e instrucciones", () => {
    expect(eventos(doc)).toBe(esperado);
  });
  it("el resultado es el mismo con CUALQUIER corte en trozos (incluidos cortes dentro de etiquetas, entidades, CDATA y bytes UTF-8)", () => {
    const b = Buffer.from(doc);
    for (const tam of [1, 2, 3, 5, 7, 11, 64]) expect(eventos(cortes(b, tam))).toBe(esperado);
  });
  it("atributo() lee comillas dobles y simples y decodifica", () => {
    expect(atributo(' w:val="a&amp;b" x=\'2\'', "w:val")).toBe("a&b");
    expect(atributo(' x=\'2\'', "x")).toBe("2");
    expect(atributo(' xw:val="1"', "w:val")).toBeUndefined();
  });
});

describe("entidades", () => {
  it("las cinco predefinidas y las numéricas con código válido", () => {
    expect(decodificar("&amp;&lt;&gt;&quot;&apos;&#65;&#x1F600;")).toBe("&<>\"'A😀");
  });
  it("UNA pasada: una entidad nunca produce otra (&amp;lt; es «&lt;» y no «<»)", () => {
    expect(decodificar("&amp;lt;")).toBe("&lt;");
    expect(decodificar("&amp;amp;")).toBe("&amp;");
  });
  it("referencias numéricas inválidas o enormes NO se expanden y quedan literales", () => {
    for (const mala of ["&#0;", "&#1;", "&#xD800;", "&#x110000;", "&#99999999999;", "&#xFFFFFFFFFF;", "&#-5;", "&#;", "&#xZZ;"]) expect(decodificar(mala)).toBe(mala);
  });
  it("una entidad con nombre no predefinida NO se expande (queda literal)", () => {
    expect(decodificar("&nbsp;&foo;&entidad;")).toBe("&nbsp;&foo;&entidad;");
  });
});

describe("DOCTYPE y ataques de expansión", () => {
  const billion = '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;"><!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">]><lolz>&lol3;</lolz>';
  it("«billion laughs»: se rechaza en el DOCTYPE, sin expandir nada", () => {
    expect(() => eventos(billion)).toThrow(XmlRechazado);
  });
  it("DOCTYPE con entidad externa (XXE): se rechaza", () => {
    expect(() => eventos('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><foo>&xxe;</foo>')).toThrow(XmlRechazado);
    expect(() => eventos('<!DOCTYPE foo SYSTEM "http://ejemplo.invalid/x.dtd"><foo/>')).toThrow(XmlRechazado);
  });
  it("el DOCTYPE se detecta aunque llegue partido en trozos", () => {
    const b = Buffer.from(billion);
    for (const tam of [1, 3, 10]) expect(() => eventos(cortes(b, tam))).toThrow(XmlRechazado);
  });
  it("declaraciones sueltas <!ENTITY …> / <!ELEMENT …> / <!ATTLIST …> también se rechazan", () => {
    for (const d of ['<!ENTITY a "b">', "<!ELEMENT a ANY>", "<!ATTLIST a b CDATA #IMPLIED>"]) expect(() => eventos(`<a>${d}</a>`)).toThrow(XmlRechazado);
  });
  it("el nombre de una entidad definida NO se expande aunque aparezca en el texto (sin DOCTYPE no hay definiciones)", () => {
    expect(eventos("<a>&lol;</a>")).toBe('<a> "&lol;" </a>');
  });
});

describe("tokens que no se cierran no crecen sin tope", () => {
  const MB = 1024 * 1024;
  it("una etiqueta sin `>` de más de 1 MB se rechaza", () => {
    const tk = new Tokenizador(() => undefined, () => undefined);
    expect(() => {
      tk.push(Buffer.from("<a "));
      for (let i = 0; i < 40; i++) tk.push(Buffer.alloc(64 * 1024, 120)); // 2,5 MB de atributo sin cerrar
    }).toThrow(XmlRechazado);
  });
  it("un comentario y un CDATA sin cierre también", () => {
    for (const abre of ["<!--", "<![CDATA["]) {
      const tk = new Tokenizador(() => undefined, () => undefined);
      expect(() => {
        tk.push(Buffer.from(abre));
        for (let i = 0; i < 40; i++) tk.push(Buffer.alloc(64 * 1024, 120));
      }).toThrow(XmlRechazado);
    }
  });
  it("un texto enorme SIN etiquetas no acumula: se entrega por piezas", () => {
    let largo = 0;
    const tk = new Tokenizador(() => undefined, (t) => (largo += t.length));
    for (let i = 0; i < 40; i++) tk.push(Buffer.alloc(64 * 1024, 120));
    tk.push(Buffer.alloc(0), true);
    expect(largo).toBe(40 * 64 * 1024);
    expect(largo).toBeGreaterThan(MB);
  });
});
