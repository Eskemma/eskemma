// `prepararAdjunto` (corte de adjuntos 1; reescrito en 1a-1c-3b): ya NO abre PDF en proceso (antes `leerPdfSinModelo` lo hacía con pdf-parse, sin límites: H-V171). El PDF se
// devuelve DESCARGADO y SIN leer (`tipo: "pdf"`); lo lee `leerPdfsDeMensaje` (lector aislado + semáforo + freno), cuyo mapeo se prueba en `lecturaCompartida.test.ts`
// y `extraerAdjuntosChat.pdf.test.ts`. Modelo mockeado.
import { beforeEach, describe, expect, it, vi } from "vitest";

const descarga = vi.fn();
vi.mock("@/lib/firebase-admin", () => ({
  adminStorage: { bucket: () => ({ file: () => ({ download: (...a: unknown[]) => descarga(...a) }) }) },
}));
const crear = vi.fn();
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: (...a: unknown[]) => crear(...a) } } }));
const cargaPdfParse = vi.fn();
vi.mock("pdf-parse", () => {
  cargaPdfParse();
  return { PDFParse: class { constructor() { throw new Error("no debe abrirse un PDF en proceso"); } } };
});

import { UMBRAL_TEXTO_PDF, prepararAdjunto } from "@/lib/moddulo/attachments";

const adj = (nombre: string, tipo: string) => ({ nombre, url: "https://x/" + nombre, tipo, storagePath: `moddulo/u/p/fases/x/attachments/${nombre}` });

beforeEach(() => {
  descarga.mockReset();
  crear.mockReset();
  cargaPdfParse.mockClear();
});

describe("prepararAdjunto", () => {
  it("el umbral de texto de PDF sigue siendo una constante (120) y attachments.ts ya no define lectura de PDF en proceso", async () => {
    expect(UMBRAL_TEXTO_PDF).toBe(120);
    const src = (await import("node:fs")).readFileSync("lib/moddulo/attachments.ts", "utf8");
    expect(src).not.toMatch(/leerPdfSinModelo|new PDFParse|import\("pdf-parse"\)/);
  });
  it("PDF → se descarga y se devuelve SIN leer (nada abre pdf-parse en este proceso, nada llama al modelo)", async () => {
    const bytes = Buffer.from("%PDF-1.4 sintetico");
    descarga.mockResolvedValue([bytes]);
    const r = await prepararAdjunto(adj("a.pdf", "application/pdf"));
    expect(r).toEqual({ tipo: "pdf", nombre: "a.pdf", mimeType: "application/pdf", buffer: bytes });
    expect(cargaPdfParse).not.toHaveBeenCalled();
    expect(crear).not.toHaveBeenCalled();
  });
  it("PDF inaccesible → texto de error, igual que antes", async () => {
    descarga.mockRejectedValue(new Error("x"));
    expect(await prepararAdjunto(adj("h.pdf", "application/pdf"))).toEqual({ tipo: "texto", texto: "[No se pudo acceder a h.pdf]" });
  });
  it("imagen → visión sin llamar al modelo todavía; texto plano → texto", async () => {
    descarga.mockResolvedValue([Buffer.from("png")]);
    expect(await prepararAdjunto(adj("f.png", "image/png"))).toMatchObject({ tipo: "vision", paginas: null });
    descarga.mockResolvedValue([Buffer.from("hola")]);
    expect(await prepararAdjunto(adj("g.txt", "text/plain"))).toEqual({ tipo: "texto", texto: "[Archivo: g.txt]\nhola" });
    expect(crear).not.toHaveBeenCalled();
  });
});
