// app/api/moddulo/chat/[phaseId]/route.adjuntos.test.ts
// Corte de adjuntos. Invierte, caso por caso, la caracterización escrita sobre 92c6bf8 (copia en eskemma-local/c4c-adjuntos/base/):
// autorización exigida (409) ANTES de leer nada, topes que RECHAZAN (número, tamaño, páginas, texto) antes de la llamada al modelo,
// archivos subidos borrados cuando se rechaza, marca de adjunto persistida y F1 que guarda el mensaje y usa su texto.
// Modelo y lectura de archivos mockeados en todo: ninguna llamada de pago.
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
  prepararAdjunto: vi.fn(async () => ({ tipo: "texto", texto: "texto" })),
  completarConVision: vi.fn(async () => "visión"),
  isExtractionError: vi.fn(() => false),
}));
vi.mock("@/lib/moddulo/knowledge-injector", () => ({ buildPhaseContext: vi.fn(async () => "") }));
vi.mock("@/lib/ai/phases/prompts", () => ({ getPhaseSystemPrompt: vi.fn(() => "system prompt") }));
vi.mock("@/lib/ai/claude", () => ({
  CLAUDE_MODEL: "test-model",
  anthropic: { messages: { stream: vi.fn(), create: vi.fn() } },
}));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { appendChatMessage, getProject } from "@/lib/moddulo/project";
import { completarConVision, prepararAdjunto } from "@/lib/moddulo/attachments";
import { adminStorage } from "@/lib/firebase-admin";
import { anthropic } from "@/lib/ai/claude";
import { LIMITES_ADJUNTOS } from "@/lib/moddulo/adjuntosChat";
import { POST } from "./route";
import { mockSessionPayload } from "@/lib/moddulo/__tests__/fixtures/adminMocks";

const UID = "uidA";
const PID = "projA";
const mockStream = vi.mocked(anthropic.messages.stream);
const mockCreate = vi.mocked(anthropic.messages.create);
const mockGetProject = vi.mocked(getProject);
const mockAppend = vi.mocked(appendChatMessage);

const peticion = (fase: string, body: unknown) =>
  new Request(`http://localhost/api/moddulo/chat/${fase}`, { method: "POST", body: JSON.stringify(body) }) as unknown as Parameters<typeof POST>[0];
const ctx = (phaseId: string) => ({ params: Promise.resolve({ phaseId }) });
const streamDe = (text: string) => ({
  async *[Symbol.asyncIterator]() {
    yield { type: "content_block_delta", delta: { type: "text_delta", text } };
  },
});
const msg = (role: string, content: unknown, id = Math.random().toString()) => ({ id, role, content, timestamp: "t" });
const proyecto = (chat: unknown[] = []) =>
  ({ type: "electoral", phases: { exploracion: { chatHistory: chat }, proposito: { chatHistory: chat }, investigacion: { chatHistory: chat } } }) as unknown as ModduloProject;
const mensajesAlModelo = () => (mockStream.mock.calls[0][0] as { messages: { role: string; content: string }[] }).messages;
const largo = (n: number) => "a".repeat(n);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSessionFromRequest).mockResolvedValue(mockSessionPayload({ uid: UID }));
  mockGetProject.mockResolvedValue(proyecto());
  mockAppend.mockResolvedValue(undefined);
  mockStream.mockReturnValue(streamDe("Respuesta.") as unknown as ReturnType<typeof anthropic.messages.stream>);
});


const almacen = adminStorage as unknown as { reset: () => void; setSize: (p: string, n: number) => void; deleted: () => string[] };
const mockPreparar = vi.mocked(prepararAdjunto);
const mockVision = vi.mocked(completarConVision);
const ruta = (fase: string, n = "d.txt") => `moddulo/${UID}/${PID}/fases/${fase}/attachments/u-${n}`;
const adj = (fase: string, n = "d.txt", tipo = "text/plain") => ({ nombre: n, url: "https://secreta/" + n, tipo, storagePath: ruta(fase, n) });
const cuerpoAdj = (fase: string, extra: Record<string, unknown> = {}, adjuntos = [adj(fase)]) =>
  ({ message: "hola", projectId: PID, attachments: adjuntos, autorizarIA: true, ...extra });
const usuarioPersistido = () => mockAppend.mock.calls.map((c) => c[2]).find((m) => (m as { role: string }).role === "user") as Record<string, unknown> | undefined;
const nadaGastado = () => {
  expect(mockStream).not.toHaveBeenCalled();
  expect(mockCreate).not.toHaveBeenCalled();
  expect(mockVision).not.toHaveBeenCalled();
  expect(mockAppend).not.toHaveBeenCalled();
};

beforeEach(() => {
  almacen.reset();
  mockPreparar.mockReset();
  mockPreparar.mockResolvedValue({ tipo: "texto", texto: "contenido del archivo" } as never);
  mockVision.mockReset();
  mockVision.mockResolvedValue("[Imagen: x.png]\nprueba C4C");
});

describe("autorización (antes: sin bandera el servidor leía y llamaba al modelo → ahora: 409 antes de todo)", () => {
  it("ahora: sin autorizarIA → 409 requiere_autorizacion_ia con motivo «adjuntos»; no se descarga, lee, guarda ni llama al modelo", async () => {
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", { autorizarIA: undefined })), ctx("exploracion"));
    expect(res.status).toBe(409);
    const c = await res.json();
    expect(c).toMatchObject({ error: "requiere_autorizacion_ia", motivo: "adjuntos" });
    expect(c.mensaje).toContain("recarga la página");
    expect(mockPreparar).not.toHaveBeenCalled();
    expect(mockGetProject).not.toHaveBeenCalled();
    nadaGastado();
  });
  it.each([["\"true\"", "true"], ["1", 1], ["{}", {}]])("ahora: solo el booleano true autoriza (%s no)", async (_n, valor) => {
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", { autorizarIA: valor })), ctx("exploracion"));
    expect(res.status).toBe(409);
    expect(mockPreparar).not.toHaveBeenCalled();
  });
  it("ahora: en F1 también (antes entraba directo a la extracción con el modelo)", async () => {
    const res = await POST(peticion("proposito", cuerpoAdj("proposito", { autorizarIA: undefined })), ctx("proposito"));
    expect(res.status).toBe(409);
    nadaGastado();
  });
  it("ahora: sin archivos no se pide autorización (el chat normal no cambia)", async () => {
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
    expect(usuarioPersistido()).not.toHaveProperty("adjuntos");
  });
});

describe("archivos ya subidos cuando el servidor rechaza (antes: quedaban huérfanos en Storage → ahora: se borran)", () => {
  it("ahora: el 409 por falta de autorización borra los archivos del propio usuario", async () => {
    await POST(peticion("exploracion", cuerpoAdj("exploracion", { autorizarIA: undefined }, [adj("exploracion", "a.txt"), adj("exploracion", "b.txt")])), ctx("exploracion"));
    expect(almacen.deleted().sort()).toEqual([ruta("exploracion", "a.txt"), ruta("exploracion", "b.txt")]);
  });
  it("ahora: cada rechazo por tope también los borra (número, tamaño, texto, páginas)", async () => {
    const cuatro = ["a", "b", "c", "d"].map((n) => adj("exploracion", n + ".txt"));
    await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, cuatro)), ctx("exploracion"));
    expect(almacen.deleted()).toHaveLength(4);
    almacen.reset();
    almacen.setSize(ruta("exploracion"), LIMITES_ADJUNTOS.maxBytesArchivo + 1);
    await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    expect(almacen.deleted()).toEqual([ruta("exploracion")]);
    almacen.reset();
    mockPreparar.mockResolvedValue({ tipo: "texto", texto: "x".repeat(30_001) } as never);
    await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    expect(almacen.deleted()).toEqual([ruta("exploracion")]);
    almacen.reset();
    mockPreparar.mockResolvedValue({ tipo: "vision", nombre: "e.pdf", mimeType: "application/pdf", buffer: Buffer.from("x"), paginas: 21 } as never);
    await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion", "e.pdf", "application/pdf")])), ctx("exploracion"));
    expect(almacen.deleted()).toEqual([ruta("exploracion", "e.pdf")]);
  });
  it("ahora: proyecto inexistente (404) con archivos propios: también se borran", async () => {
    mockGetProject.mockResolvedValueOnce(null);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    expect(res.status).toBe(404);
    expect(almacen.deleted()).toEqual([ruta("exploracion")]);
  });
  it("NUNCA se borra un archivo ajeno: el 403 de pertenencia responde antes y no toca Storage", async () => {
    const ajeno = { ...adj("exploracion"), storagePath: `moddulo/otroUid/${PID}/fases/exploracion/attachments/u-d.txt` };
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", { autorizarIA: undefined }, [ajeno])), ctx("exploracion"));
    expect(res.status).toBe(403);
    expect(almacen.deleted()).toEqual([]);
  });
  it("un envío aceptado NO borra nada", async () => {
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    await res.text();
    expect(almacen.deleted()).toEqual([]);
  });
  it("si el borrado falla, la respuesta sigue siendo la del rechazo", async () => {
    const del = vi.spyOn(console, "error").mockImplementation(() => undefined);
    (adminStorage.bucket as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce({ file: () => ({ delete: async () => { throw new Error("x"); } }) });
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", { autorizarIA: undefined })), ctx("exploracion"));
    expect(res.status).toBe(409);
    del.mockRestore();
  });
});

describe("topes (antes: ninguno → ahora: rechazo antes de la llamada al modelo, sin recortar)", () => {
  it("ahora: 4 archivos → 400 adjuntos_demasiados; no se descargan", async () => {
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, ["a", "b", "c", "d"].map((n) => adj("exploracion", n + ".txt")))), ctx("exploracion"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("adjuntos_demasiados");
    expect(mockPreparar).not.toHaveBeenCalled();
    nadaGastado();
  });
  it("ahora: exactamente 3 archivos SÍ pasan (tope inclusivo)", async () => {
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, ["a", "b", "c"].map((n) => adj("exploracion", n + ".txt")))), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
    expect(mockPreparar).toHaveBeenCalledTimes(3);
  });
  it("ahora: un archivo de más de 10 MB → 400 adjunto_demasiado_grande por los METADATOS, sin descargarlo", async () => {
    almacen.setSize(ruta("exploracion"), LIMITES_ADJUNTOS.maxBytesArchivo + 1);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    expect(res.status).toBe(400);
    const c = await res.json();
    expect(c.error).toBe("adjunto_demasiado_grande");
    expect(c.mensaje).toContain("10 MB");
    expect(mockPreparar).not.toHaveBeenCalled();
    nadaGastado();
  });
  it("ahora: exactamente 10 MB SÍ pasa", async () => {
    almacen.setSize(ruta("exploracion"), LIMITES_ADJUNTOS.maxBytesArchivo);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
  });
  it("ahora: texto de 30 001 caracteres en un archivo → 400 adjuntos_texto_excedido que dice cómo dividirlo; sin modelo", async () => {
    mockPreparar.mockResolvedValue({ tipo: "texto", texto: "x".repeat(30_001) } as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    expect(res.status).toBe(400);
    const c = await res.json();
    expect(c.error).toBe("adjuntos_texto_excedido");
    expect(c.mensaje).toContain("Divide el archivo");
    expect(c.mensaje).toContain("30,000");
    nadaGastado();
  });
  it("ahora: exactamente 30 000 caracteres SÍ pasan y llegan ÍNTEGROS al modelo (nada se recorta)", async () => {
    mockPreparar.mockResolvedValue({ tipo: "texto", texto: "y".repeat(30_000) } as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    await res.text();
    expect(mensajesAlModelo().at(-1)!.content).toContain("y".repeat(30_000));
  });
  it("ahora: 3 archivos de 25 000 suman 75 000 → 400 por el total (60 000)", async () => {
    mockPreparar.mockResolvedValue({ tipo: "texto", texto: "x".repeat(25_000) } as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, ["a", "b", "c"].map((n) => adj("exploracion", n + ".txt")))), ctx("exploracion"));
    expect(res.status).toBe(400);
    expect((await res.json()).mensaje).toContain("60,000");
    nadaGastado();
  });
  it("ahora: un texto de error de extracción no cuenta para el tope", async () => {
    mockPreparar.mockResolvedValue({ tipo: "texto", texto: "[No se pudo acceder a d.txt]" } as never);
    const { isExtractionError } = await import("@/lib/moddulo/attachments");
    vi.mocked(isExtractionError).mockReturnValue(true);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
    vi.mocked(isExtractionError).mockReturnValue(false);
  });
  it("ahora: PDF sin texto de 21 páginas → 400 adjunto_demasiadas_paginas y la visión NO se llama (no hay gasto)", async () => {
    mockPreparar.mockResolvedValue({ tipo: "vision", nombre: "e.pdf", mimeType: "application/pdf", buffer: Buffer.from("x"), paginas: 21 } as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion", "e.pdf", "application/pdf")])), ctx("exploracion"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("adjunto_demasiadas_paginas");
    nadaGastado();
  });
  it("ahora: exactamente 20 páginas SÍ se analizan por visión", async () => {
    mockPreparar.mockResolvedValue({ tipo: "vision", nombre: "e.pdf", mimeType: "application/pdf", buffer: Buffer.from("x"), paginas: 20 } as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion", "e.pdf", "application/pdf")])), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
    expect(mockVision).toHaveBeenCalledTimes(1);
  });
  it("ahora: un PDF sin texto cuyas páginas no se pueden contar → 400 adjunto_no_legible, sin visión", async () => {
    mockPreparar.mockResolvedValue({ tipo: "vision", nombre: "e.pdf", mimeType: "application/pdf", buffer: Buffer.from("x"), paginas: null } as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion", "e.pdf", "application/pdf")])), ctx("exploracion"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("adjunto_no_legible");
    nadaGastado();
  });
  it("ahora: una imagen no tiene tope de páginas y se analiza por visión", async () => {
    mockPreparar.mockResolvedValue({ tipo: "vision", nombre: "x.png", mimeType: "image/png", buffer: Buffer.from("x"), paginas: null } as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion", "x.png", "image/png")])), ctx("exploracion"));
    await res.text();
    expect(mockVision).toHaveBeenCalledTimes(1);
    expect(mensajesAlModelo().at(-1)!.content).toContain("prueba C4C");
  });
  it("ahora: ORDEN — si el texto sin modelo ya excede el tope, la visión de otro archivo NO se llama", async () => {
    mockPreparar
      .mockResolvedValueOnce({ tipo: "texto", texto: "x".repeat(30_001) } as never)
      .mockResolvedValueOnce({ tipo: "vision", nombre: "x.png", mimeType: "image/png", buffer: Buffer.from("x"), paginas: null } as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion", "a.txt"), adj("exploracion", "x.png", "image/png")])), ctx("exploracion"));
    expect(res.status).toBe(400);
    expect(mockVision).not.toHaveBeenCalled();
  });
  it("ahora: el texto que devuelve la visión también cuenta para el tope total", async () => {
    mockPreparar.mockResolvedValue({ tipo: "vision", nombre: "x.png", mimeType: "image/png", buffer: Buffer.from("x"), paginas: null } as never);
    mockVision.mockResolvedValue("z".repeat(30_001));
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion", "x.png", "image/png")])), ctx("exploracion"));
    expect(res.status).toBe(400);
    expect(mockStream).not.toHaveBeenCalled();
  });
});

describe("adjunto sin storagePath (solo `url`)", () => {
  it("el guard de pertenencia lo rechaza con 403 ANTES de la autorización, la lectura y el borrado (storagePath.ts: sonAdjuntosDeUsuario exige string)", async () => {
    const soloUrl = { nombre: "x.txt", url: "https://x/x.txt", tipo: "text/plain" };
    for (const autorizarIA of [true, undefined]) {
      const res = await POST(peticion("exploracion", { message: "hola", projectId: PID, attachments: [soloUrl], autorizarIA }), ctx("exploracion"));
      expect(res.status).toBe(403);
    }
    expect(mockPreparar).not.toHaveBeenCalled();
    expect(almacen.deleted()).toEqual([]);
    nadaGastado();
  });
  it("también si solo UNO del lote no trae ruta, o la trae vacía o que no es texto", async () => {
    for (const storagePath of [undefined, "", 42, null]) {
      const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion"), { ...adj("exploracion", "o.txt"), storagePath } as never])), ctx("exploracion"));
      expect(res.status).toBe(403);
    }
    expect(almacen.deleted()).toEqual([]);
  });
});

describe("gasto antes de rechazar por el total (la visión no se paga si el total ya no cabe)", () => {
  const texto = (n: number) => ({ tipo: "texto", texto: "t".repeat(n) });
  const imagen = { tipo: "vision", nombre: "x.png", mimeType: "image/png", buffer: Buffer.from("x"), paginas: null };
  const pdfEscaneado = { tipo: "vision", nombre: "e.pdf", mimeType: "application/pdf", buffer: Buffer.from("x"), paginas: 5 };
  const tres = (...n: string[]) => n.map((x) => adj("exploracion", x));
  it("56 000 caracteres de texto + una imagen (reserva 4 096): se rechaza SIN llamar a la visión", async () => {
    mockPreparar.mockResolvedValueOnce(texto(28_000) as never).mockResolvedValueOnce(texto(28_000) as never).mockResolvedValueOnce(imagen as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, tres("a.txt", "b.txt", "x.png"))), ctx("exploracion"));
    expect(res.status).toBe(400);
    const c = await res.json();
    expect(c.error).toBe("adjuntos_texto_excedido");
    expect(c.mensaje).toContain("reservar");
    expect(mockVision).not.toHaveBeenCalled();
    nadaGastado();
  });
  it("52 000 de texto + un PDF escaneado (reserva 8 192): también se rechaza sin visión", async () => {
    mockPreparar.mockResolvedValueOnce(texto(26_000) as never).mockResolvedValueOnce(texto(26_000) as never).mockResolvedValueOnce(pdfEscaneado as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, tres("a.txt", "b.txt", "e.pdf"))), ctx("exploracion"));
    expect(res.status).toBe(400);
    expect(mockVision).not.toHaveBeenCalled();
  });
  it("54 000 + una imagen (54 000 + 4 096 ≤ 60 000): SÍ pasa y se analiza", async () => {
    mockPreparar.mockResolvedValueOnce(texto(27_000) as never).mockResolvedValueOnce(texto(27_000) as never).mockResolvedValueOnce(imagen as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, tres("a.txt", "b.txt", "x.png"))), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
    expect(mockVision).toHaveBeenCalledTimes(1);
  });
  it("sin archivos de visión la reserva no entra en juego (60 000 exactos de texto pasan)", async () => {
    mockPreparar.mockResolvedValue(texto(30_000) as never);
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, tres("a.txt", "b.txt"))), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
  });
});

describe("marca de adjunto en el historial (antes: ninguna → ahora: nombre y tipo en el mensaje del usuario)", () => {
  it("ahora F2: el mensaje persistido trae el texto escrito y la marca {nombre, tipo}; nunca url, ruta ni contenido", async () => {
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion", "informe.pdf", "application/pdf")])), ctx("exploracion"));
    await res.text();
    const u = usuarioPersistido()!;
    expect(u.content).toBe("hola");
    expect(u.adjuntos).toEqual([{ nombre: "informe.pdf", tipo: "application/pdf" }]);
    const texto = JSON.stringify(u);
    expect(texto).not.toContain("secreta");
    expect(texto).not.toContain("moddulo/");
    expect(texto).not.toContain("contenido del archivo");
  });
  it("ahora: las marcas las arma el SERVIDOR; un `adjuntos` del cuerpo se ignora", async () => {
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", { adjuntos: [{ nombre: "inventado.exe", tipo: "x" }] })), ctx("exploracion"));
    await res.text();
    expect(usuarioPersistido()!.adjuntos).toEqual([{ nombre: "d.txt", tipo: "text/plain" }]);
  });
  it("ahora: el nombre se recorta a 120 caracteres", async () => {
    const largo = "n".repeat(300) + ".txt";
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", {}, [adj("exploracion", largo)])), ctx("exploracion"));
    await res.text();
    expect((usuarioPersistido()!.adjuntos as { nombre: string }[])[0].nombre).toHaveLength(120);
  });
  it("ahora: un envío solo con archivo (mensaje vacío) se acepta y se persiste con la marca", async () => {
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", { message: "" })), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
    expect(usuarioPersistido()).toMatchObject({ content: "", adjuntos: [{ nombre: "d.txt", tipo: "text/plain" }] });
  });
  it("ahora F3: igual que F2", async () => {
    const res = await POST(peticion("investigacion", cuerpoAdj("investigacion")), ctx("investigacion"));
    await res.text();
    expect(usuarioPersistido()!.adjuntos).toEqual([{ nombre: "d.txt", tipo: "text/plain" }]);
  });
  it("ahora: el mensaje se guarda ANTES de llamar al modelo (como siempre) y el texto de los archivos llega al modelo en este turno", async () => {
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion")), ctx("exploracion"));
    await res.text();
    expect(mockAppend.mock.invocationCallOrder[0]).toBeLessThan(mockStream.mock.invocationCallOrder[0]);
    expect(mensajesAlModelo().at(-1)!.content).toContain("contenido del archivo");
  });
  it("ahora: el turno SIGUIENTE ve «[Adjuntó: d.txt]» y NO el contenido del archivo (limitación declarada)", async () => {
    mockGetProject.mockResolvedValue(proyecto([
      { id: "1", role: "user", content: "mira esto", adjuntos: [{ nombre: "d.txt", tipo: "text/plain" }], timestamp: "t" },
      { id: "2", role: "assistant", content: "Visto.", timestamp: "t" },
    ]));
    const res = await POST(peticion("exploracion", { message: "¿qué decía?", projectId: PID }), ctx("exploracion"));
    await res.text();
    const m = mensajesAlModelo();
    expect(m[0].content).toBe("mira esto\n[Adjuntó: d.txt]");
    expect(JSON.stringify(m)).not.toContain("contenido del archivo");
  });
});

describe("F1 con archivos (H-V141: antes ignoraba el texto escrito y no guardaba el mensaje)", () => {
  const extraccion = { content: [{ type: "text", text: JSON.stringify({ x: { resultado: "a", ambito: "b", fecha: "c", criterioVerificacion: "d", confianza: "alta" }, p: { identidad: "a", trayectoria: "b", imagenActual: "c", arquetipoEstilo: "d", fronterasEticas: "e", confianza: "alta" }, c: { financiero: "a", humano: "b", organizacional: "c", material: "d", confianza: "alta" }, t: { fechaInicio: "a", fechaHito: "b", hitosIntermedios: "c", restricciones: "d", confianza: "alta" }, o: { problemaPublico: "a", beneficiarios: "b", conexionPO: "c", criterioIntegridad: "d", confianza: "alta" } }) }] };
  it("ahora: el texto escrito viaja con los documentos a la extracción", async () => {
    mockCreate.mockResolvedValueOnce(extraccion as never);
    const res = await POST(peticion("proposito", cuerpoAdj("proposito", { message: "mi comentario importante" })), ctx("proposito"));
    await res.text();
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockCreate.mock.calls[0][0])).toContain("mi comentario importante");
    expect(JSON.stringify(mockCreate.mock.calls[0][0])).toContain("contenido del archivo");
  });
  it("ahora: el mensaje del usuario SE persiste (con la marca) antes de la llamada y después la confirmación del asistente", async () => {
    mockCreate.mockResolvedValueOnce(extraccion as never);
    const res = await POST(peticion("proposito", cuerpoAdj("proposito", { message: "mi comentario" })), ctx("proposito"));
    await res.text();
    expect(usuarioPersistido()).toMatchObject({ content: "mi comentario", adjuntos: [{ nombre: "d.txt", tipo: "text/plain" }] });
    expect(mockAppend.mock.invocationCallOrder[0]).toBeLessThan(mockCreate.mock.invocationCallOrder[0]);
    expect(mockAppend.mock.calls.map((c) => (c[2] as { role: string }).role)).toEqual(["user", "assistant"]);
  });
  it("ahora: sin comentario escrito la extracción es la de siempre (sin la nota)", async () => {
    mockCreate.mockResolvedValueOnce(extraccion as never);
    const res = await POST(peticion("proposito", cuerpoAdj("proposito", { message: "" })), ctx("proposito"));
    await res.text();
    expect(JSON.stringify(mockCreate.mock.calls[0][0])).not.toContain("Nota de la persona");
  });
  it("ahora: un rechazo por tope en F1 no persiste el mensaje ni llama al modelo", async () => {
    mockPreparar.mockResolvedValue({ tipo: "texto", texto: "x".repeat(30_001) } as never);
    const res = await POST(peticion("proposito", cuerpoAdj("proposito")), ctx("proposito"));
    expect(res.status).toBe(400);
    nadaGastado();
    expect(almacen.deleted()).toEqual([ruta("proposito")]);
  });
});

describe("autorización: es el mismo patrón de «Nuevo análisis»", () => {
  it("usa el código y el campo de autorizacionIA.ts (sin código ni bandera nuevos)", async () => {
    const { CODIGO_REQUIERE_AUTORIZACION_IA } = await import("@/lib/moddulo/autorizacionIA");
    const res = await POST(peticion("exploracion", cuerpoAdj("exploracion", { autorizarIA: false })), ctx("exploracion"));
    expect((await res.json()).error).toBe(CODIGO_REQUIERE_AUTORIZACION_IA);
  });
});
