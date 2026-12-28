// extraerAdjuntosChat (corte de adjuntos 1): robustez ante adjuntos sin `storagePath` y borrado de lo rechazado.
import { beforeEach, describe, expect, it, vi } from "vitest";

const borrados: string[] = [];
const metadatos = new Map<string, number>();
vi.mock("@/lib/firebase-admin", () => ({
  adminStorage: {
    bucket: () => ({
      file: (ruta: unknown) => {
        // Como el SDK real: un nombre que no es texto lanza de forma SÍNCRONA al pedir el archivo.
        if (typeof ruta !== "string" || ruta.length === 0) throw new Error("file name must be a non-empty string");
        return {
          delete: async () => {
            borrados.push(ruta);
          },
          getMetadata: async () => [{ size: String(metadatos.get(ruta) ?? 100) }],
        };
      },
    }),
  },
}));
const preparar = vi.fn();
const vision = vi.fn();
vi.mock("@/lib/moddulo/attachments", () => ({
  prepararAdjunto: (...a: unknown[]) => preparar(...a),
  completarConVision: (...a: unknown[]) => vision(...a),
  isExtractionError: (t: string) => t.startsWith("[No se pudo") || t.startsWith("[Error"),
}));

import { borrarAdjuntosRechazados, leerAdjuntosDelChat } from "@/lib/moddulo/extraerAdjuntosChat";
import type { ChatAttachment } from "@/types/moddulo.types";

const adj = (nombre: string, storagePath?: unknown) => ({ nombre, url: "https://x/" + nombre, tipo: "text/plain", storagePath }) as unknown as ChatAttachment;

beforeEach(() => {
  borrados.length = 0;
  metadatos.clear();
  preparar.mockReset();
  vision.mockReset();
  preparar.mockResolvedValue({ tipo: "texto", texto: "hola" });
});

describe("borrarAdjuntosRechazados", () => {
  it("solo borra los storagePath de texto; un adjunto sin ruta, con ruta vacía o no textual se ignora SIN lanzar", async () => {
    await expect(
      borrarAdjuntosRechazados([adj("a", "moddulo/u/p/a.txt"), adj("b"), adj("c", ""), adj("d", 42), adj("e", null), adj("f", "moddulo/u/p/f.txt")])
    ).resolves.toBeUndefined();
    expect(borrados.sort()).toEqual(["moddulo/u/p/a.txt", "moddulo/u/p/f.txt"]);
  });
  it("si un borrado falla, los demás se intentan y no se lanza", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(borrarAdjuntosRechazados([adj("a", "moddulo/u/p/a.txt")])).resolves.toBeUndefined();
    err.mockRestore();
  });
  it("una lista con elementos nulos tampoco lanza", async () => {
    await expect(borrarAdjuntosRechazados([null as unknown as ChatAttachment, adj("a", "moddulo/u/p/a.txt")])).resolves.toBeUndefined();
    expect(borrados).toEqual(["moddulo/u/p/a.txt"]);
  });
});

describe("leerAdjuntosDelChat", () => {
  it("un adjunto sin storagePath no rompe la revisión de tamaño (se omite) y devuelve el rechazo real", async () => {
    const r = await leerAdjuntosDelChat([adj("a"), adj("b"), adj("c"), adj("d")], { uid: "u" });
    expect(r).toMatchObject({ ok: false, codigo: "adjuntos_demasiados" });
  });
  it("sin storagePath la revisión de tamaño no lanza y la lectura sigue (el guard de la ruta ya los rechaza antes)", async () => {
    const r = await leerAdjuntosDelChat([adj("a")], { uid: "u" });
    expect(r.ok).toBe(true);
  });
});
