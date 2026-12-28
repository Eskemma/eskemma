// app/api/moddulo/chat/[phaseId]/route.pdf.test.ts
// 1a-1c-3b: el chat lee los PDF por la lectura compartida (lector aislado + semáforo + freno). Cuando la lectura RECHAZA o está ocupada: NO se llama al modelo, NO se hace ninguna
// llamada de visión (no se gasta autorización), NADA se escribe en el historial del chat y los archivos subidos se borran; la respuesta lleva el texto (y `Retry-After`) tal cual.
// La lectura compartida se simula (sus reglas se prueban en `lecturaCompartida.test.ts`); aquí se prueba el CABLEADO con el chat real. Ninguna llamada de pago.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModduloProject } from "@/types/moddulo.types";

vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb, createMockAdminStorage } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb(), adminStorage: createMockAdminStorage([], { conMetadatosYBorrado: true }) };
});
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => "FIELD_DELETE", arrayUnion: () => "ARRAY_UNION" },
}));
vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/moddulo/project", () => ({ getProject: vi.fn(), appendChatMessage: vi.fn(async () => undefined) }));
vi.mock("@/lib/moddulo/attachments", () => ({
  extractTextPerFile: vi.fn(async () => "texto"),
  prepararAdjunto: vi.fn(),
  completarConVision: vi.fn(async () => "visión"),
  isExtractionError: vi.fn(() => false),
}));
const leerPdfsDeMensaje = vi.fn();
vi.mock("@/lib/moddulo/documentos/pdf/lecturaCompartida", () => ({ leerPdfsDeMensaje: (...a: unknown[]) => leerPdfsDeMensaje(...a) }));
vi.mock("@/lib/moddulo/knowledge-injector", () => ({ buildPhaseContext: vi.fn(async () => "") }));
vi.mock("@/lib/ai/phases/prompts", () => ({ getPhaseSystemPrompt: vi.fn(() => "system prompt") }));
vi.mock("@/lib/ai/claude", () => ({ CLAUDE_MODEL: "test-model", anthropic: { messages: { stream: vi.fn(), create: vi.fn() } } }));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { appendChatMessage, getProject } from "@/lib/moddulo/project";
import { completarConVision, prepararAdjunto } from "@/lib/moddulo/attachments";
import { adminStorage } from "@/lib/firebase-admin";
import { anthropic } from "@/lib/ai/claude";
import { maxDuration, POST } from "./route";
import { mockSessionPayload } from "@/lib/moddulo/__tests__/fixtures/adminMocks";

const UID = "uidA";
const PID = "projA";
const mockStream = vi.mocked(anthropic.messages.stream);
const mockCreate = vi.mocked(anthropic.messages.create);
const mockAppend = vi.mocked(appendChatMessage);
const mockPreparar = vi.mocked(prepararAdjunto);
const mockVision = vi.mocked(completarConVision);
const almacen = adminStorage as unknown as { reset: () => void; deleted: () => string[] };
const peticion = (fase: string, body: unknown) => new Request(`http://localhost/api/moddulo/chat/${fase}`, { method: "POST", body: JSON.stringify(body) }) as unknown as Parameters<typeof POST>[0];
const ctx = (phaseId: string) => ({ params: Promise.resolve({ phaseId }) });
const streamDe = (text: string) => ({ async *[Symbol.asyncIterator]() { yield { type: "content_block_delta", delta: { type: "text_delta", text } }; } });
const proyecto = () => ({ type: "electoral", phases: { exploracion: { chatHistory: [] }, proposito: { chatHistory: [] }, investigacion: { chatHistory: [] } } }) as unknown as ModduloProject;
const ruta = (fase: string, n: string) => `moddulo/${UID}/${PID}/fases/${fase}/attachments/u-${n}`;
const adj = (fase: string, n: string) => ({ nombre: n, url: "https://secreta/" + n, tipo: "application/pdf", storagePath: ruta(fase, n) });
const cuerpo = (fase: string, nombres = ["e.pdf"]) => ({ message: "hola", projectId: PID, attachments: nombres.map((n) => adj(fase, n)), autorizarIA: true });
const pdfPendiente = (nombre: string) => ({ tipo: "pdf", nombre, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 x") });
const nadaGastado = () => {
  expect(mockStream).not.toHaveBeenCalled(); // el modelo del chat
  expect(mockCreate).not.toHaveBeenCalled();
  expect(mockVision).not.toHaveBeenCalled(); // ninguna visión: no se gasta nada
  expect(mockAppend).not.toHaveBeenCalled(); // nada en el historial
};
const rechazoDe = (status: number, codigo: string, mensaje: string, headers?: Record<string, string>) => [{ tipo: "rechazo", status, codigo, mensaje, ...(headers ? { headers } : {}) }];

beforeEach(() => {
  vi.clearAllMocks();
  almacen.reset();
  leerPdfsDeMensaje.mockReset();
  mockPreparar.mockReset();
  vi.mocked(getSessionFromRequest).mockResolvedValue(mockSessionPayload({ uid: UID }));
  vi.mocked(getProject).mockResolvedValue(proyecto());
  mockStream.mockReturnValue(streamDe("Respuesta.") as unknown as ReturnType<typeof anthropic.messages.stream>);
  mockPreparar.mockImplementation(async (a) => pdfPendiente((a as { nombre: string }).nombre) as never);
});

describe("el chat declara una duración máxima de 180 s (era 120: la espera del semáforo y la lectura suman hasta ~50 s antes del modelo)", () => {
  it("maxDuration = 180", () => expect(maxDuration).toBe(180));
});

describe("la lectura de PDF se pide con la persona y la fase correctas", () => {
  it("F2: la lectura recibe el uid de la SESIÓN, la fase y los PDF descargados (no lee nada en este proceso)", async () => {
    leerPdfsDeMensaje.mockResolvedValue([{ tipo: "texto", texto: "contenido del PDF", paginas: 2 }]);
    const res = await POST(peticion("exploracion", cuerpo("exploracion")), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
    const [pdfs, deps] = leerPdfsDeMensaje.mock.calls[0] as [{ nombre: string }[], { uid: string; fase: string }];
    expect(pdfs.map((p) => p.nombre)).toEqual(["e.pdf"]);
    expect(deps).toMatchObject({ uid: UID, fase: "exploracion" });
    expect((mockStream.mock.calls[0][0] as { messages: { content: string }[] }).messages.at(-1)!.content).toContain("[Archivo: e.pdf]\ncontenido del PDF");
  });
  it("F1: la extracción de XPCTO también pasa por la lectura compartida (fase «proposito»)", async () => {
    leerPdfsDeMensaje.mockResolvedValue(rechazoDe(503, "pdf_ocupado", "ocupado"));
    const res = await POST(peticion("proposito", cuerpo("proposito")), ctx("proposito"));
    expect(res.status).toBe(503);
    expect((leerPdfsDeMensaje.mock.calls[0][1] as { fase: string; uid: string })).toMatchObject({ fase: "proposito", uid: UID });
  });
});

describe("rechazos de la lectura de PDF: sin modelo, sin visión, sin historial, con los archivos borrados", () => {
  const CASOS: [string, number, string, string, Record<string, string> | undefined][] = [
    ["ocupado", 503, "pdf_ocupado", "Estamos leyendo otros documentos en este momento y no alcanzamos a leer el tuyo. Vuelve a enviar tu mensaje en unos segundos.", { "Retry-After": "5" }],
    ["pausa por freno", 429, "pdf_pausado", "Por ahora no podemos leer más PDF de tu cuenta.", { "Retry-After": "7200" }],
    ["PDF pesado", 400, "pdf_excede_limites", "«e.pdf» es demasiado pesado o complejo para leerlo con seguridad.", undefined],
    ["PDF protegido", 400, "pdf_protegido", "«e.pdf» está protegido con contraseña.", undefined],
    ["PDF dañado", 400, "pdf_danado", "«e.pdf» no es un PDF válido o está dañado.", undefined],
    ["demasiados PDF pesados", 400, "pdf_demasiados_pesados", "Tu mensaje trae demasiados PDF pesados. Envíalos en mensajes separados.", undefined],
    ["problema nuestro", 503, "pdf_problema_nuestro", "Hubo un problema de nuestra parte. Inténtalo en unos minutos.", undefined],
  ];
  for (const fase of ["exploracion", "proposito"] as const) {
    for (const [nombre, status, codigo, mensaje, headers] of CASOS) {
      it(`${fase}: ${nombre} → ${status} ${codigo} con su texto${headers ? " y Retry-After" : ""}; nada gastado ni escrito`, async () => {
        leerPdfsDeMensaje.mockResolvedValue(rechazoDe(status, codigo, mensaje, headers));
        const res = await POST(peticion(fase, cuerpo(fase)), ctx(fase));
        expect(res.status).toBe(status);
        expect(await res.json()).toEqual({ error: codigo, mensaje });
        if (headers) expect(res.headers.get("Retry-After")).toBe(headers["Retry-After"]);
        nadaGastado();
        expect(almacen.deleted()).toEqual([ruta(fase, "e.pdf")]);
      });
    }
  }
  it("un PDF rechazado junto a una imagen: la visión de la imagen NO se llama (el rechazo ocurre antes de gastar)", async () => {
    mockPreparar.mockImplementation(async (a) => ((a as { nombre: string }).nombre === "x.png" ? { tipo: "vision", nombre: "x.png", mimeType: "image/png", buffer: Buffer.from("x"), paginas: null } : pdfPendiente("e.pdf")) as never);
    leerPdfsDeMensaje.mockResolvedValue(rechazoDe(400, "pdf_protegido", "protegido"));
    const res = await POST(peticion("exploracion", cuerpo("exploracion", ["x.png", "e.pdf"])), ctx("exploracion"));
    expect(res.status).toBe(400);
    nadaGastado();
  });
  it("un mensaje SIN PDF no toca la lectura compartida (el chat normal y los demás adjuntos no cambian)", async () => {
    mockPreparar.mockResolvedValue({ tipo: "texto", texto: "contenido del archivo" } as never);
    const res = await POST(peticion("exploracion", { ...cuerpo("exploracion"), attachments: [{ nombre: "d.txt", url: "https://x/d.txt", tipo: "text/plain", storagePath: ruta("exploracion", "d.txt") }] }), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
    expect(leerPdfsDeMensaje).not.toHaveBeenCalled();
  });
});
