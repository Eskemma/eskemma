// lib/moddulo/attachments.pdfParseFalla.test.ts
// H-V180 (1a-1c-3b, revisión): `extractTextFromBuffer` (que usan Fontana `adjunto`, F3 y `import-moddulo-attachments`) llama a pdf-parse con `require("pdf-parse")` dentro de un `try`.
// Tras 1a-1c-3b esas rutas ya no rastrean la librería, así que en Vercel ese `require` puede fallar. Se FIJA que, si falla, el PDF termina en el camino de VISIÓN (como siempre
// termina hoy, porque la llamada con la API v1 lanza) y NO lanza. Además se fija que ese fallo NO deja ninguna línea de registro (attachments.ts, `catch` silencioso del `try`).
import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const crear = vi.fn();
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: (...a: unknown[]) => crear(...a) } } }));
vi.mock("@/lib/firebase-admin", () => ({ adminStorage: { bucket: () => ({ file: () => ({ download: async () => [Buffer.from("x")] }) }) } }));

import { extractTextFromBuffer } from "@/lib/moddulo/attachments";

const Module = createRequire(import.meta.url)("node:module") as { _load: (request: string, ...rest: unknown[]) => unknown };
const original = Module._load;
const PDF = Buffer.from("%PDF-1.4 sintetico");

beforeEach(() => {
  crear.mockReset();
  crear.mockResolvedValue({ content: [{ type: "text", text: "texto por visión" }] });
});
afterEach(() => {
  Module._load = original;
  vi.restoreAllMocks();
});

describe("H-V180: si el `require(\"pdf-parse\")` falla, el PDF cae a visión y no lanza", () => {
  for (const motivo of ["MODULE_NOT_FOUND", "otro fallo al cargar"]) {
    it(`con el require fallando (${motivo}): devuelve el texto de la visión (1 llamada al modelo), sin lanzar y SIN dejar línea de registro`, async () => {
      let intentos = 0;
      Module._load = (request: string, ...rest: unknown[]) => {
        if (request === "pdf-parse") { intentos++; throw Object.assign(new Error(motivo), { code: "MODULE_NOT_FOUND" }); }
        return original(request, ...rest);
      };
      const e = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const w = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      await expect(extractTextFromBuffer(PDF, "application/pdf", "a.pdf")).resolves.toContain("texto por visión");
      expect(intentos).toBe(1); // el `require` SÍ pasó por aquí (la prueba no es vacía)
      expect(crear).toHaveBeenCalledTimes(1);
      expect(e).not.toHaveBeenCalled();
      expect(w).not.toHaveBeenCalled();
    });
  }
  it("control: con el require funcionando (el estado de hoy), la llamada con la API v1 también lanza dentro del `try` y el camino es el mismo (visión)", async () => {
    await expect(extractTextFromBuffer(PDF, "application/pdf", "a.pdf")).resolves.toContain("texto por visión");
    expect(crear).toHaveBeenCalledTimes(1);
  });
});
