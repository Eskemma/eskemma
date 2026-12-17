import { describe, expect, it } from "vitest";
import {
  LIMITES_ADJUNTOS,
  evaluarTopesTexto,
  textoAvisoAdjuntos,
  validarArchivosElegidos,
} from "./adjuntosChat";
import { cuerpoRequiereAutorizacionIA } from "./autorizacionIA";

const f = (name: string, size = 1000, type = "text/plain") => ({ name, size, type });

describe("topes al ELEGIR el archivo", () => {
  it("acepta hasta 3 en total (contando los ya pendientes) y avisa del resto", () => {
    const r = validarArchivosElegidos([f("a")], [f("b"), f("c"), f("d")]);
    expect(r.aceptados.map((x) => x.name)).toEqual(["b", "c"]);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toContain("«d»");
    expect(r.avisos[0]).toContain("3 archivos");
  });
  it("10 MB exactos pasan; un byte más se rechaza con el tamaño en MB", () => {
    expect(validarArchivosElegidos([], [f("ok", LIMITES_ADJUNTOS.maxBytesArchivo)]).aceptados).toHaveLength(1);
    const r = validarArchivosElegidos([], [f("grande", LIMITES_ADJUNTOS.maxBytesArchivo + 1)]);
    expect(r.aceptados).toEqual([]);
    expect(r.avisos[0]).toContain("«grande»");
    expect(r.avisos[0]).toContain("10 MB");
  });
  it("un archivo grande no ocupa un lugar del cupo", () => {
    const r = validarArchivosElegidos([], [f("g", LIMITES_ADJUNTOS.maxBytesArchivo + 1), f("a"), f("b"), f("c")]);
    expect(r.aceptados.map((x) => x.name)).toEqual(["a", "b", "c"]);
  });
  it("sin nada nuevo no hay avisos", () => {
    expect(validarArchivosElegidos([f("a")], [])).toEqual({ aceptados: [], avisos: [] });
  });
});

describe("aviso de autorización (PROVISIONAL)", () => {
  it("siempre dice que se leerá con IA, que cuesta, qué recuerda después y cómo evitarlo", () => {
    const t = textoAvisoAdjuntos([f("a.txt")]);
    expect(t).toContain("el archivo");
    expect(t).toContain("inteligencia artificial");
    expect(t).toContain("costo");
    expect(t).toContain("unos centavos de dólar");
    expect(t).toContain("en los siguientes ya no tendrá el archivo");
    expect(t).toContain("vuelve a adjuntarlo");
    expect(t).toContain("quítalos antes de enviar");
  });
  it("cuenta los archivos", () => {
    expect(textoAvisoAdjuntos([f("a"), f("b")])).toContain("los 2 archivos");
  });
  it("las variantes de imagen y PDF solo aparecen cuando hay imágenes o PDF", () => {
    expect(textoAvisoAdjuntos([f("a.txt")])).not.toContain("imágenes");
    expect(textoAvisoAdjuntos([f("a.txt")])).not.toContain("escaneado");
    expect(textoAvisoAdjuntos([f("x.png", 1, "image/png")])).toContain("hasta unos 2 centavos de dólar cada una");
    expect(textoAvisoAdjuntos([f("x.PDF", 1, "")])).toContain("hasta 12 centavos de dólar por cada 10 páginas");
  });
});

describe("tope de texto: por archivo y total, rechazo y nunca recorte", () => {
  const a = (texto: string, valido = true) => ({ nombre: "n", texto, valido });
  it("30 000 pasa y 30 001 no, con el texto de cómo dividir", () => {
    expect(evaluarTopesTexto([a("x".repeat(30_000))])).toBeNull();
    const r = evaluarTopesTexto([a("x".repeat(30_001))]);
    expect(r?.codigo).toBe("adjuntos_texto_excedido");
    expect(r?.mensaje).toContain("Divide el archivo");
  });
  it("60 000 en total pasa y 60 001 no", () => {
    expect(evaluarTopesTexto([a("x".repeat(30_000)), a("y".repeat(30_000))])).toBeNull();
    const r = evaluarTopesTexto([a("x".repeat(30_000)), a("y".repeat(30_000)), a("z")]);
    expect(r?.mensaje).toContain("Adjunta menos archivos");
  });
  it("los textos de error de extracción no cuentan", () => {
    expect(evaluarTopesTexto([a("x".repeat(99_999), false)])).toBeNull();
  });
});

describe("variante del patrón de autorización", () => {
  it("el 409 reutiliza el código de autorizacionIA y agrega solo el motivo", () => {
    expect(cuerpoRequiereAutorizacionIA("m", "adjuntos")).toEqual({ error: "requiere_autorizacion_ia", motivo: "adjuntos", mensaje: "m" });
    expect(cuerpoRequiereAutorizacionIA("m")).toEqual({ error: "requiere_autorizacion_ia", mensaje: "m" });
  });
});
