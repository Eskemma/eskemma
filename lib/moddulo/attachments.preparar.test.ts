// `prepararAdjunto` / `leerPdfSinModelo` (corte de adjuntos 1): lectura SIN modelo de PDF con pdf-parse v2 (la instalada). Modelo mockeado.
import { beforeEach, describe, expect, it, vi } from "vitest";

const descarga = vi.fn();
vi.mock("@/lib/firebase-admin", () => ({
  adminStorage: { bucket: () => ({ file: () => ({ download: (...a: unknown[]) => descarga(...a) }) }) },
}));
const crear = vi.fn();
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: (...a: unknown[]) => crear(...a) } } }));

import { UMBRAL_TEXTO_PDF, leerPdfSinModelo, prepararAdjunto } from "@/lib/moddulo/attachments";

/** PDF mínimo válido con una página por cada elemento de `paginas` (texto, o null = página sin contenido). */
function pdf(paginas: (string | null)[]): Buffer {
  const objs: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", ""];
  const kids: number[] = [];
  paginas.forEach((t, i) => {
    const contenido = t === null ? "" : `BT /F1 12 Tf 20 100 Td (${t}) Tj ET`;
    const pagina = 3 + i * 2;
    kids.push(pagina);
    objs[pagina - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 4000 200] /Contents ${pagina + 1} 0 R /Resources << /Font << /F1 ${3 + paginas.length * 2} 0 R >> >> >>`;
    objs[pagina] = `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`;
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${paginas.length} >>`;
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}
const adj = (nombre: string, tipo: string) => ({ nombre, url: "https://x/" + nombre, tipo, storagePath: `moddulo/u/p/fases/x/attachments/${nombre}` });

beforeEach(() => {
  descarga.mockReset();
  crear.mockReset();
});

describe("leerPdfSinModelo", () => {
  it("devuelve el texto de las páginas SIN los marcadores «-- n of N --» y el número de páginas", async () => {
    const r = await leerPdfSinModelo(pdf(["hola mundo prueba"]));
    expect(r).toEqual({ texto: "hola mundo prueba", paginas: 1 });
  });
  it("un PDF de 20 páginas sin texto da texto vacío (los marcadores no cuentan) y 20 páginas", async () => {
    const r = await leerPdfSinModelo(pdf(Array(20).fill(null)));
    expect(r).toEqual({ texto: "", paginas: 20 });
  });
  it("basura que no es un PDF → null", async () => {
    expect(await leerPdfSinModelo(Buffer.from("no soy un pdf"))).toBeNull();
  });
});

describe("prepararAdjunto", () => {
  it("el umbral es UNA constante (120) usada en las dos lecturas de PDF", async () => {
    expect(UMBRAL_TEXTO_PDF).toBe(120);
    const src = (await import("node:fs")).readFileSync("lib/moddulo/attachments.ts", "utf8");
    expect(src).not.toMatch(/>= 120/);
    expect(src.match(/UMBRAL_TEXTO_PDF/g)!.length).toBe(3);
  });
  it("PDF con texto (≥ 120): texto sin llamar al modelo (a diferencia de extractTextPerFile, H-V147)", async () => {
    descarga.mockResolvedValue([pdf(["palabra ".repeat(25).trim()])]);
    const r = await prepararAdjunto(adj("a.pdf", "application/pdf"));
    expect(r.tipo).toBe("texto");
    expect(r.tipo === "texto" && r.texto.startsWith("[Archivo: a.pdf]\n")).toBe(true);
    expect(crear).not.toHaveBeenCalled();
  });
  it("119 caracteres → visión con su número de páginas; 120 → texto", async () => {
    descarga.mockResolvedValue([pdf(["x".repeat(119)])]);
    expect(await prepararAdjunto(adj("b.pdf", "application/pdf"))).toMatchObject({ tipo: "vision", paginas: 1 });
    descarga.mockResolvedValue([pdf(["x".repeat(120)])]);
    expect((await prepararAdjunto(adj("c.pdf", "application/pdf"))).tipo).toBe("texto");
  });
  it("PDF sin texto de 3 páginas → visión con paginas 3 (todavía SIN llamar al modelo)", async () => {
    descarga.mockResolvedValue([pdf([null, null, null])]);
    const r = await prepararAdjunto(adj("d.pdf", "application/pdf"));
    expect(r).toMatchObject({ tipo: "vision", nombre: "d.pdf", mimeType: "application/pdf", paginas: 3 });
    expect(crear).not.toHaveBeenCalled();
  });
  it("PDF ilegible → visión con paginas null (el servidor lo rechaza)", async () => {
    descarga.mockResolvedValue([Buffer.from("basura")]);
    expect(await prepararAdjunto(adj("e.pdf", "application/pdf"))).toMatchObject({ tipo: "vision", paginas: null });
  });
  it("imagen → visión sin llamar al modelo todavía; texto plano → texto; inaccesible → texto de error", async () => {
    descarga.mockResolvedValue([Buffer.from("png")]);
    expect(await prepararAdjunto(adj("f.png", "image/png"))).toMatchObject({ tipo: "vision", paginas: null });
    descarga.mockResolvedValue([Buffer.from("hola")]);
    expect(await prepararAdjunto(adj("g.txt", "text/plain"))).toEqual({ tipo: "texto", texto: "[Archivo: g.txt]\nhola" });
    descarga.mockRejectedValue(new Error("x"));
    expect(await prepararAdjunto(adj("h.pdf", "application/pdf"))).toEqual({ tipo: "texto", texto: "[No se pudo acceder a h.pdf]" });
    expect(crear).not.toHaveBeenCalled();
  });
});

describe("leerPdfSinModelo: un fallo al CARGAR la librería no se confunde con un PDF dañado (solo la clase del error en el registro)", () => {
  it("PDF dañado → null y línea «pdf ilegible clase=…», sin «no se pudo cargar»", async () => {
    const w = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const e = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await leerPdfSinModelo(Buffer.from("secreto-del-usuario"))).toBeNull();
    expect(w.mock.calls.map((c) => String(c[0])).join("\n")).toMatch(/^\[adjuntos\] pdf ilegible clase=\w+$/m);
    expect(e).not.toHaveBeenCalled();
    expect(JSON.stringify([...w.mock.calls, ...e.mock.calls])).not.toContain("secreto-del-usuario");
    w.mockRestore();
    e.mockRestore();
  });
  it("la librería no carga → null y línea «pdf-parse no se pudo cargar clase=…» (error, no warn), sin contenido", async () => {
    vi.resetModules();
    vi.doMock("pdf-parse", () => {
      throw new TypeError("DOMMatrix is not defined contenido-secreto");
    });
    const w = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const e = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { leerPdfSinModelo: leer } = await import("@/lib/moddulo/attachments");
    expect(await leer(Buffer.from("x"))).toBeNull();
    // (vitest envuelve el error de la fábrica en un Error propio: lo que se fija es la forma de la línea, la clase y que no hay texto del error)
    const lineas = e.mock.calls.map((c) => String(c[0]));
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toMatch(/^\[adjuntos\] pdf-parse no se pudo cargar clase=\w+$/);
    expect(JSON.stringify(e.mock.calls)).not.toMatch(/DOMMatrix|contenido-secreto/);
    expect(w).not.toHaveBeenCalled();
    w.mockRestore();
    e.mockRestore();
    vi.doUnmock("pdf-parse");
    vi.resetModules();
  });
});
