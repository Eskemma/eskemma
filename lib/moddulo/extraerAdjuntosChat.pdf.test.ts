// lib/moddulo/extraerAdjuntosChat.pdf.test.ts
// 1a-1c-3b: cómo se integran los PDF leídos por la lectura compartida con el resto de los adjuntos de un mensaje (orden, topes, visión). La lectura se inyecta (`ctx.deps.leerPdf`) y
// la base es un mock: no se lanza ningún hijo. El modelo de visión está mockeado.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";

vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb: crear } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: crear(), adminStorage: { bucket: () => ({ file: () => ({ getMetadata: async () => [{ size: "100" }], delete: async () => undefined }) }) } };
});
const preparar = vi.fn();
const vision = vi.fn();
vi.mock("@/lib/moddulo/attachments", () => ({
  prepararAdjunto: (...a: unknown[]) => preparar(...a),
  completarConVision: (...a: unknown[]) => vision(...a),
  isExtractionError: (t: string) => t.startsWith("[No se pudo") || t.startsWith("[Error"),
}));

import { leerAdjuntosDelChat } from "@/lib/moddulo/extraerAdjuntosChat";
import type { ChatAttachment } from "@/types/moddulo.types";

const adj = (nombre: string) => ({ nombre, url: "https://x/" + nombre, tipo: "application/pdf", storagePath: `moddulo/u/p/fases/x/attachments/${nombre}` }) as unknown as ChatAttachment;
const pdf = (nombre: string) => ({ tipo: "pdf", nombre, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 " + nombre) });
const db = () => createMockAdminDb() as never;
const listo = (texto: string) => ({ ok: true, estado: "listo", texto, paginas: 2, avisos: [] }) as never;
const escaneo = (paginas: number) => ({ ok: true, estado: "escaneo_pendiente", texto: "", paginas, avisos: [] }) as never;

beforeEach(() => {
  preparar.mockReset();
  vision.mockReset();
  vision.mockResolvedValue("[Archivo: escaneado.pdf]\ntexto por visión");
});

describe("PDF dentro de un mensaje", () => {
  it("texto: entra como «[Archivo: nombre]» en su posición, junto a los demás adjuntos y sin llamar a la visión", async () => {
    preparar.mockImplementation(async (a: ChatAttachment) => (a.nombre === "a.pdf" ? pdf("a.pdf") : { tipo: "texto", texto: "[Archivo: t.txt]\nplano" }));
    const leerPdf = vi.fn(async () => listo("contenido del pdf"));
    const r = await leerAdjuntosDelChat([adj("t.txt"), adj("a.pdf")], { uid: "u", fase: "exploracion", deps: { db: db(), leerPdf, registrar: () => undefined } });
    expect(r).toMatchObject({ ok: true, perFileTexts: ["[Archivo: t.txt]\nplano", "[Archivo: a.pdf]\ncontenido del pdf"] });
    expect(vision).not.toHaveBeenCalled();
    expect(leerPdf).toHaveBeenCalledTimes(1);
  });
  it("escaneo_pendiente: pasa a visión con sus páginas (≤ 20); una imagen y un PDF de texto en el mismo mensaje conviven", async () => {
    preparar.mockImplementation(async (a: ChatAttachment) => (a.nombre === "i.png" ? { tipo: "vision", nombre: "i.png", mimeType: "image/png", buffer: Buffer.from("x"), paginas: null } : pdf(a.nombre)));
    const lecturas = [escaneo(7), listo("hola")]; let k = 0;
    const r = await leerAdjuntosDelChat([adj("escaneado.pdf"), adj("i.png"), adj("b.pdf")], { uid: "u", deps: { db: db(), leerPdf: async () => lecturas[k++], registrar: () => undefined } });
    expect(r.ok).toBe(true);
    expect(vision).toHaveBeenCalledTimes(2);
    expect(vision.mock.calls.map((c) => (c[0] as { nombre: string; paginas: number | null }).nombre)).toEqual(["escaneado.pdf", "i.png"]);
    expect((vision.mock.calls[0][0] as { paginas: number }).paginas).toBe(7);
  });
  it("un rechazo de la lectura (protegido) corta TODO el mensaje antes de la visión de cualquier otro archivo y conserva status y código", async () => {
    preparar.mockImplementation(async (a: ChatAttachment) => (a.nombre === "i.png" ? { tipo: "vision", nombre: "i.png", mimeType: "image/png", buffer: Buffer.from("x"), paginas: null } : pdf(a.nombre)));
    const r = await leerAdjuntosDelChat([adj("i.png"), adj("p.pdf")], { uid: "u", deps: { db: db(), leerPdf: async () => ({ ok: false, motivo: "protegido" }) as never, registrar: () => undefined } });
    expect(r).toMatchObject({ ok: false, status: 400, codigo: "pdf_protegido" });
    expect(vision).not.toHaveBeenCalled();
  });
  it("ocupado y pausa llegan con su Retry-After hasta la respuesta", async () => {
    preparar.mockImplementation(async (a: ChatAttachment) => pdf(a.nombre));
    const sem = { ejecutar: async () => { const { Ocupado } = await import("@/lib/moddulo/documentos/semaforo"); throw new Ocupado(); }, estado: () => ({ enCurso: 1, esperando: 0 }) };
    const r = await leerAdjuntosDelChat([adj("a.pdf")], { uid: "u", deps: { db: db(), semaforo: sem as never, registrar: () => undefined } });
    expect(r).toMatchObject({ ok: false, status: 503, codigo: "pdf_ocupado", headers: { "Retry-After": "5" } });
    const T = Date.now();
    const bloqueada = createMockAdminDb(); bloqueada.reset({ "documentosFreno/u": { golpes: [T - 3_000, T - 2_000, T - 1_000] } });
    const r2 = await leerAdjuntosDelChat([adj("a.pdf")], { uid: "u", deps: { db: bloqueada as never, registrar: () => undefined } });
    expect(r2).toMatchObject({ ok: false, status: 429, codigo: "pdf_pausado" });
    expect((r2 as { headers: Record<string, string> }).headers["Retry-After"]).toMatch(/^\d+$/);
  });
  it("el texto de un PDF que pasa el tope por archivo (30 000) sigue rechazándose con el tope de siempre", async () => {
    preparar.mockImplementation(async (a: ChatAttachment) => pdf(a.nombre));
    const r = await leerAdjuntosDelChat([adj("a.pdf")], { uid: "u", deps: { db: db(), leerPdf: async () => listo("x".repeat(30_001)), registrar: () => undefined } });
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect((r as { codigo: string }).codigo).toMatch(/texto/);
  });
  it("sin PDF no se pide la lectura compartida (ni se toca la base)", async () => {
    preparar.mockResolvedValue({ tipo: "texto", texto: "hola" });
    const leerPdf = vi.fn();
    const r = await leerAdjuntosDelChat([adj("t.txt")], { uid: "u", deps: { leerPdf } });
    expect(r.ok).toBe(true); expect(leerPdf).not.toHaveBeenCalled();
  });
  it("hasta 3 PDF se leen con UNA sola toma de semáforo y en serie", async () => {
    preparar.mockImplementation(async (a: ChatAttachment) => pdf(a.nombre));
    const ejecutar = vi.fn(async (f: () => Promise<unknown>) => f());
    const r = await leerAdjuntosDelChat([adj("a.pdf"), adj("b.pdf"), adj("c.pdf")], { uid: "u", deps: { db: db(), semaforo: { ejecutar, estado: () => ({ enCurso: 0, esperando: 0 }) } as never, leerPdf: async () => listo("t"), registrar: () => undefined } });
    expect(r.ok).toBe(true); expect(ejecutar).toHaveBeenCalledTimes(1);
  });
});
