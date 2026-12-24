// lib/moddulo/documentos/nombres.test.ts
import { describe, expect, it } from "vitest";
import { CLAVE_INCLUYE_EXTENSION, NOMBRE_MAX } from "./constantes";
import { nombreClave, nombreParaMostrar } from "./nombres";

describe("nombreParaMostrar", () => {
  it("conserva un nombre normal", () => expect(nombreParaMostrar("Informe 2026.pdf")).toBe("Informe 2026.pdf"));
  it("quita las carpetas (ruta de Windows o de Unix) y deja solo el archivo", () => {
    expect(nombreParaMostrar("C:\\Users\\ana\\Informe.pdf")).toBe("Informe.pdf");
    expect(nombreParaMostrar("../../etc/passwd")).toBe("passwd");
    expect(nombreParaMostrar("a/b/c.txt")).toBe("c.txt");
  });
  it("no deja separadores de ruta en ninguna parte del resultado", () => {
    for (const x of ["a/b", "a\\b", "/", "\\\\", "..\\..\\x", "x/"]) expect(nombreParaMostrar(x)).not.toMatch(/[\\/]/);
  });
  it("quita caracteres de control y los que cambian la dirección del texto (disfrazan extensiones)", () => {
    expect(nombreParaMostrar("a\u0000b\u0007c.txt")).toBe("a b c.txt");
    expect(nombreParaMostrar("foto\u202egpj.exe")).not.toMatch(/\u202e/);
    expect(nombreParaMostrar("x\u200by.txt")).toBe("x y.txt");
  });
  it("colapsa espacios y recorta", () => expect(nombreParaMostrar("  a \t  b\n\nc  ")).toBe("a b c"));
  it("usa la forma NFC (macOS guarda los acentos descompuestos)", () => {
    const nfd = "Presentacio\u0301n.pdf";
    expect(nombreParaMostrar(nfd)).toBe("Presentación.pdf");
    expect(nombreParaMostrar(nfd)).toBe(nfd.normalize("NFC"));
  });
  it("nunca queda vacío", () => {
    for (const x of ["", "   ", ".", "..", "/", "\u0000"]) expect(nombreParaMostrar(x)).toBe("documento");
  });
  it("respeta el largo máximo y conserva la extensión al recortar", () => {
    const r = nombreParaMostrar("a".repeat(500) + ".pdf");
    expect(Array.from(r).length).toBe(NOMBRE_MAX);
    expect(r.endsWith(".pdf")).toBe(true);
  });
  it("sin extensión aprovechable recorta como texto; cuenta caracteres, no unidades UTF-16", () => {
    expect(Array.from(nombreParaMostrar("ñ".repeat(500))).length).toBe(NOMBRE_MAX);
    expect(Array.from(nombreParaMostrar("😀".repeat(500) + ".x")).length).toBeLessThanOrEqual(NOMBRE_MAX);
    expect(nombreParaMostrar("a".repeat(130) + "." + "b".repeat(100))).toHaveLength(NOMBRE_MAX);
  });
  it("un valor que no es texto no rompe", () => expect(nombreParaMostrar(undefined as unknown as string)).toBe("documento"));
});

describe("nombreClave", () => {
  it("el valor provisional vigente es el documentado en constantes.ts", () => expect(CLAVE_INCLUYE_EXTENSION).toBe(true));
  it("ignora mayúsculas, acentos (también descompuestos) y espacios repetidos", () => {
    const k = nombreClave("Informe  Final.PDF");
    expect(nombreClave("informe final.pdf")).toBe(k);
    expect(nombreClave("Presentacio\u0301n.pdf")).toBe(nombreClave("presentacion.pdf"));
  });
  it("la «ñ» es una letra distinta de «n»: año.pdf ≠ ano.pdf; mayúsculas y NFD/NFC dan la misma clave", () => {
    expect(nombreClave("año.pdf")).not.toBe(nombreClave("ano.pdf"));
    expect(nombreClave("AÑO.PDF")).toBe(nombreClave("año.pdf"));
    expect(nombreClave("an\u0303o.pdf")).toBe(nombreClave("a\u00f1o.pdf"));
    expect(nombreClave("AN\u0303O.pdf")).toBe(nombreClave("año.pdf"));
    expect(nombreClave("Niño Muñoz.pdf")).not.toBe(nombreClave("Nino Munoz.pdf"));
  });
  it("los demás acentos siguen quitándose: José.pdf = jose.pdf (también ü y ç)", () => {
    expect(nombreClave("José.pdf")).toBe(nombreClave("jose.pdf"));
    expect(nombreClave("Pingüino çá.pdf")).toBe(nombreClave("pinguino ca.pdf"));
  });
  it("con extensión (provisional): Informe.pdf e Informe.docx son documentos distintos", () => {
    expect(nombreClave("Informe.pdf", true)).not.toBe(nombreClave("Informe.docx", true));
  });
  it("sin extensión: son el MISMO documento (es el único lugar donde cambia la decisión)", () => {
    expect(nombreClave("Informe.pdf", false)).toBe(nombreClave("Informe.docx", false));
    expect(nombreClave("Informe.pdf", false)).toBe("informe");
  });
  it("con la constante por omisión usa CLAVE_INCLUYE_EXTENSION", () => {
    expect(nombreClave("a.pdf")).toBe(nombreClave("a.pdf", CLAVE_INCLUYE_EXTENSION));
  });
  it("una carpeta en el nombre no cambia la clave", () => expect(nombreClave("C:\\x\\Informe.pdf")).toBe(nombreClave("Informe.pdf")));
  it("un nombre sin extensión y un archivo oculto (.env) no se parten mal", () => {
    expect(nombreClave("LEEME", false)).toBe("leeme");
    expect(nombreClave(".gitignore", false)).toBe(".gitignore");
    expect(nombreClave("archivo.", false)).toBe("archivo.");
  });
  it("la clave NO se recorta al largo de mostrar (dos nombres largos distintos no chocan)", () => {
    expect(nombreClave("a".repeat(300) + "1.pdf")).not.toBe(nombreClave("a".repeat(300) + "2.pdf"));
  });
});
