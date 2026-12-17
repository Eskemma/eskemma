// Caracterización de `extractTextPerFile` (corte de adjuntos 1, ajuste 3). Escrita y VERDE sobre la base 92c6bf8 ANTES del refactor
// (copia en eskemma-local/c4c-adjuntos/base/) y verde después: lo que devuelve para PDF con texto, PDF sin texto, imagen, archivo de
// texto y archivo inaccesible no cambió. El modelo está mockeado: ninguna llamada de pago.
import { beforeEach, describe, expect, it, vi } from "vitest";

const descarga = vi.fn();
vi.mock("@/lib/firebase-admin", () => ({
  adminStorage: { bucket: () => ({ file: () => ({ download: (...a: unknown[]) => descarga(...a) }) }) },
}));
const crear = vi.fn();
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: (...a: unknown[]) => crear(...a) } } }));

import { extractTextPerFile } from "@/lib/moddulo/attachments";

/** PDF mínimo válido de una página con `texto` (o sin contenido si es null), con la tabla de referencias bien calculada. */
function pdf(texto: string | null): Buffer {
  const contenido = texto === null ? "" : `BT /F1 12 Tf 20 100 Td (${texto}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 4000 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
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
const respuestaModelo = (t: string) => ({ content: [{ type: "text", text: t }] });

beforeEach(() => {
  descarga.mockReset();
  crear.mockReset();
  crear.mockResolvedValue(respuestaModelo("TEXTO DE VISION"));
});

describe("extractTextPerFile (comportamiento que no debe cambiar)", () => {
  // HALLAZGO H-V147 (fijado aquí tal cual está): `extractTextFromBuffer` llama a pdf-parse con la API v1 (`pdfParse(buffer)`), pero
  // el paquete instalado es la v2.4.5 (clase `PDFParse`): la llamada lanza `TypeError`, se captura y TODO PDF, tenga o no capa de
  // texto, va a visión. El umbral de 120 caracteres de esa rama nunca se alcanza.
  it("PDF CON texto (199 caracteres): hoy va a visión igual (una llamada), no devuelve el texto del PDF", async () => {
    descarga.mockResolvedValue([pdf("palabra ".repeat(25).trim())]);
    const r = await extractTextPerFile(adj("a.pdf", "application/pdf"));
    expect(r).toBe("[Archivo: a.pdf]\nTEXTO DE VISION");
    expect(crear).toHaveBeenCalledTimes(1);
  });
  it("PDF con 119 o con 120 caracteres: igual, visión (el umbral no decide nada hoy)", async () => {
    for (const n of [119, 120]) {
      crear.mockClear();
      descarga.mockResolvedValue([pdf("x".repeat(n))]);
      expect(await extractTextPerFile(adj(`b${n}.pdf`, "application/pdf"))).toBe(`[Archivo: b${n}.pdf]\nTEXTO DE VISION`);
      expect(crear).toHaveBeenCalledTimes(1);
    }
  });
  it("PDF sin texto: UNA llamada de visión (documento en base64, max_tokens 2048) y su texto con el encabezado", async () => {
    descarga.mockResolvedValue([pdf(null)]);
    const r = await extractTextPerFile(adj("d.pdf", "application/pdf"));
    expect(r).toBe("[Archivo: d.pdf]\nTEXTO DE VISION");
    expect(crear).toHaveBeenCalledTimes(1);
    const arg = crear.mock.calls[0][0] as { max_tokens: number; messages: { content: { type: string }[] }[] };
    expect(arg.max_tokens).toBe(2048);
    expect(arg.messages[0].content[0].type).toBe("document");
  });
  it("imagen: SIEMPRE una llamada de visión (max_tokens 1024) con el encabezado «Imagen»", async () => {
    descarga.mockResolvedValue([Buffer.from("png")]);
    const r = await extractTextPerFile(adj("e.png", "image/png"));
    expect(r).toBe("[Imagen: e.png]\nTEXTO DE VISION");
    const arg = crear.mock.calls[0][0] as { max_tokens: number; messages: { content: { type: string; source?: { media_type: string } }[] }[] };
    expect(arg.max_tokens).toBe(1024);
    expect(arg.messages[0].content[0].type).toBe("image");
    expect(arg.messages[0].content[0].source?.media_type).toBe("image/png");
  });
  it("imagen de un tipo no admitido por el modelo se manda como jpeg (como siempre)", async () => {
    descarga.mockResolvedValue([Buffer.from("x")]);
    await extractTextPerFile(adj("f.bmp", "image/bmp"));
    const arg = crear.mock.calls[0][0] as { messages: { content: { source?: { media_type: string } }[] }[] };
    expect(arg.messages[0].content[0].source?.media_type).toBe("image/jpeg");
  });
  it("archivo de texto: su contenido, sin modelo", async () => {
    descarga.mockResolvedValue([Buffer.from("hola mundo")]);
    expect(await extractTextPerFile(adj("g.txt", "text/plain"))).toBe("[Archivo: g.txt]\nhola mundo");
    expect(crear).not.toHaveBeenCalled();
  });
  it("tipo desconocido: «[Archivo no soportado: …]»", async () => {
    descarga.mockResolvedValue([Buffer.from("x")]);
    expect(await extractTextPerFile(adj("h.zip", "application/zip"))).toBe("[Archivo no soportado: h.zip]");
  });
  it("archivo inaccesible (la descarga falla): «[No se pudo acceder a …]», sin modelo", async () => {
    descarga.mockRejectedValue(new Error("no existe"));
    expect(await extractTextPerFile(adj("i.pdf", "application/pdf"))).toBe("[No se pudo acceder a i.pdf]");
    expect(crear).not.toHaveBeenCalled();
  });
  it("sin storagePath y con una url fuera del bucket: «[No se pudo acceder a …]» (anti-SSRF), sin descargar", async () => {
    const r = await extractTextPerFile({ nombre: "j.txt", url: "http://169.254.169.254/x", tipo: "text/plain" });
    expect(r).toBe("[No se pudo acceder a j.txt]");
    expect(descarga).not.toHaveBeenCalled();
  });
});
