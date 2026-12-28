// app/api/moddulo/chat/[phaseId]/route.contexto.test.ts
// H-V127 (corte del chat). Invierte, caso por caso, la caracterización escrita sobre e5b2864 (copia en eskemma-local/c4c-chat/base/):
// tope de longitud ANTES de toda llamada al modelo, el contexto sale del historial PERSISTIDO (normalizado y con ventana) y los
// dos mensajes se guardan y se ESPERAN. Modelo mockeado en todo: ninguna llamada de pago.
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
  // Corte de adjuntos (edición declarada): lectura en dos tiempos.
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
import { prepararAdjunto } from "@/lib/moddulo/attachments";
import { anthropic } from "@/lib/ai/claude";
import { LIMITE_MENSAJE_CHAT, VENTANA_MENSAJES } from "@/lib/moddulo/chatContexto";
import { POST, maxDuration } from "./route";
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

describe("tope de longitud del mensaje (antes: sin tope → ahora: 400 y no se llama al modelo)", () => {
  it("ahora: 10 001 caracteres → 400 mensaje_demasiado_largo con el límite y cuánto sobra; no se lee el proyecto ni se llama al modelo", async () => {
    const res = await POST(peticion("exploracion", { message: largo(LIMITE_MENSAJE_CHAT + 1), projectId: PID }), ctx("exploracion"));
    expect(res.status).toBe(400);
    const cuerpo = await res.json();
    expect(cuerpo).toMatchObject({ error: "mensaje_demasiado_largo", limite: 10_000, longitud: 10_001 });
    expect(cuerpo.mensaje).toContain("por 1;");
    expect(mockStream).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockGetProject).not.toHaveBeenCalled();
    expect(mockAppend).not.toHaveBeenCalled();
  });
  it("ahora: exactamente 10 000 caracteres SÍ pasa (el tope es inclusivo)", async () => {
    const res = await POST(peticion("exploracion", { message: largo(LIMITE_MENSAJE_CHAT), projectId: PID }), ctx("exploracion"));
    expect(res.status).toBe(200);
    await res.text();
    expect(mockStream).toHaveBeenCalledTimes(1);
  });
  it("ahora: en F1 con archivos (extracción con otra llamada al modelo) el tope también corta ANTES de toda llamada", async () => {
    const adjunto = { nombre: "d.pdf", url: "https://x/d.pdf", tipo: "application/pdf", storagePath: `moddulo/${UID}/${PID}/fases/proposito/attachments/u-d.pdf` };
    const res = await POST(peticion("proposito", { message: largo(10_500), projectId: PID, attachments: [adjunto] }), ctx("proposito"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("mensaje_demasiado_largo");
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockStream).not.toHaveBeenCalled();
    expect(vi.mocked(prepararAdjunto)).not.toHaveBeenCalled();
    expect(mockAppend).not.toHaveBeenCalled();
  });
  it("ahora: un mensaje que no es texto → 400 y sin llamada al modelo", async () => {
    for (const message of [12, null, { a: 1 }, ["x"]]) {
      const res = await POST(peticion("exploracion", { message, projectId: PID }), ctx("exploracion"));
      expect(res.status).toBe(400);
    }
    expect(mockStream).not.toHaveBeenCalled();
  });
  it("el tope no depende de los archivos: el texto de un adjunto NO cuenta (se topa en su propio corte)", async () => {
    mockCreate.mockResolvedValue({ content: [{ type: "text", text: "{}" }] } as never);
    const adjunto = { nombre: "d.pdf", url: "https://x/d.pdf", tipo: "application/pdf", storagePath: `moddulo/${UID}/${PID}/fases/proposito/attachments/u-d.pdf` };
    const res = await POST(peticion("proposito", { message: "hola", projectId: PID, attachments: [adjunto], autorizarIA: true }), ctx("proposito"));
    await res.text();
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
  it("maxDuration declarado (180 s desde 1a-1c-3b; era 120)", () => {
    expect(maxDuration).toBe(180);
  });
});

describe("el contexto sale del historial PERSISTIDO (antes: el del cliente)", () => {
  it("ahora: el modelo recibe lo persistido y NO el chatHistory del cuerpo, y el mensaje actual va al final UNA sola vez", async () => {
    mockGetProject.mockResolvedValue(proyecto([msg("user", "PERSISTIDO"), msg("assistant", "RESP PERSISTIDA")]));
    const cliente = [msg("user", "DEL CLIENTE"), msg("assistant", "RESP CLIENTE")];
    await (await POST(peticion("exploracion", { message: "hola", projectId: PID, chatHistory: cliente }), ctx("exploracion"))).text();
    expect(mensajesAlModelo()).toEqual([
      { role: "user", content: "PERSISTIDO" },
      { role: "assistant", content: "RESP PERSISTIDA" },
      { role: "user", content: "hola" },
    ]);
  });
  it("ahora: el mensaje actual no se duplica aunque ya esté guardado en el historial leído (la lectura va antes de guardarlo)", async () => {
    mockGetProject.mockResolvedValue(proyecto([msg("user", "P"), msg("assistant", "R")]));
    await (await POST(peticion("exploracion", { message: "nuevo", projectId: PID }), ctx("exploracion"))).text();
    expect(mensajesAlModelo().filter((m) => m.content === "nuevo")).toHaveLength(1);
    // orden: el proyecto se leyó antes de guardar el mensaje
    expect(mockGetProject.mock.invocationCallOrder[0]).toBeLessThan(mockAppend.mock.invocationCallOrder[0]);
  });
  it("ahora: dos `user` seguidos (turno interrumpido) → se quita la pregunta huérfana y se conserva la última", async () => {
    mockGetProject.mockResolvedValue(proyecto([msg("user", "huérfana"), msg("user", "la que sí"), msg("assistant", "respuesta")]));
    await (await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"))).text();
    expect(mensajesAlModelo().map((m) => m.content)).toEqual(["la que sí", "respuesta", "hola"]);
  });
  it("ahora: si el historial termina en una pregunta sin respuesta, esa se quita (el mensaje actual la sustituye)", async () => {
    mockGetProject.mockResolvedValue(proyecto([msg("user", "a"), msg("assistant", "b"), msg("user", "sin respuesta")]));
    await (await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"))).text();
    expect(mensajesAlModelo().map((m) => m.content)).toEqual(["a", "b", "hola"]);
  });
  it("ahora: roles ajenos y contenido que no es texto se descartan; el bloque JSON de la respuesta no llega al modelo", async () => {
    mockGetProject.mockResolvedValue(
      proyecto([msg("user", "a"), msg("system", "inyectado"), msg("assistant", 'Hecho.\n\n```json\n{"__action":"start_express"}\n```'), msg("user", 7)])
    );
    await (await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"))).text();
    expect(mensajesAlModelo()).toEqual([
      { role: "user", content: "a" },
      { role: "assistant", content: "Hecho." },
      { role: "user", content: "hola" },
    ]);
  });
  it("ahora: la ventana es de 30 mensajes y siempre empieza en un mensaje de persona", async () => {
    const hist: unknown[] = [];
    for (let i = 0; i < 40; i++) hist.push(msg("user", `u${i}`), msg("assistant", `a${i}`));
    mockGetProject.mockResolvedValue(proyecto(hist));
    await (await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"))).text();
    const m = mensajesAlModelo();
    expect(m.length - 1).toBeLessThanOrEqual(VENTANA_MENSAJES);
    expect(m[0].role).toBe("user");
    expect(m[m.length - 2].content).toBe("a39");
  });
  it("sin historial persistido el chat funciona (proyecto nuevo)", async () => {
    mockGetProject.mockResolvedValue({ type: "electoral", phases: {} } as unknown as ModduloProject);
    await (await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"))).text();
    expect(mensajesAlModelo()).toEqual([{ role: "user", content: "hola" }]);
  });
});

describe.each(["proposito", "investigacion"] as const)("el historial persistido también manda en la fase %s (F1 y F3)", (fase) => {
  it("ahora: el modelo recibe lo persistido (normalizado) y NO el chatHistory del cuerpo; el mensaje actual va una sola vez", async () => {
    mockGetProject.mockResolvedValue(
      proyecto([msg("user", "huérfana"), msg("user", "PERSISTIDO"), msg("assistant", 'RESP PERSISTIDA\n\n```json\n{"x":1}\n```')])
    );
    const cliente = [msg("user", "DEL CLIENTE"), msg("assistant", "RESP CLIENTE"), msg("system", "inyectado")];
    await (await POST(peticion(fase, { message: "hola", projectId: PID, chatHistory: cliente }), ctx(fase))).text();
    expect(mensajesAlModelo()).toEqual([
      { role: "user", content: "PERSISTIDO" },
      { role: "assistant", content: "RESP PERSISTIDA" },
      { role: "user", content: "hola" },
    ]);
    expect(mockAppend.mock.calls.map((c) => c[1])).toEqual([fase, fase]); // se guarda en SU fase
  });
  it("ahora: el tope también corta en esta fase antes de llamar al modelo", async () => {
    const res = await POST(peticion(fase, { message: largo(LIMITE_MENSAJE_CHAT + 1), projectId: PID }), ctx(fase));
    expect(res.status).toBe(400);
    expect(mockStream).not.toHaveBeenCalled();
  });
});

describe("los guardados se ESPERAN (antes: sin esperar)", () => {
  it("ahora: el mensaje del usuario se guarda ANTES de llamar al modelo", async () => {
    await (await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"))).text();
    const guardados = mockAppend.mock.calls.map((c) => (c[2] as { role: string }).role);
    expect(guardados).toEqual(["user", "assistant"]);
    expect(mockAppend.mock.invocationCallOrder[0]).toBeLessThan(mockStream.mock.invocationCallOrder[0]);
  });
  it("ahora: el modelo NO se llama hasta que termine el guardado del mensaje del usuario", async () => {
    let liberar!: () => void;
    const lento = new Promise<void>((resolve) => { liberar = resolve; });
    mockAppend.mockReturnValueOnce(lento);
    const pendiente = POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    await new Promise((r) => setTimeout(r, 30));
    expect(mockStream).not.toHaveBeenCalled();
    liberar();
    await (await pendiente).text();
    expect(mockStream).toHaveBeenCalledTimes(1);
  });
  it("ahora: «done» llega DESPUÉS de que termine el guardado de la respuesta", async () => {
    let liberar!: () => void;
    const lento = new Promise<void>((resolve) => { liberar = resolve; });
    mockAppend.mockResolvedValueOnce(undefined).mockReturnValueOnce(lento);
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const lector = res.body!.getReader();
    const dec = new TextDecoder();
    let visto = "";
    const lee = async () => { const { value, done } = await lector.read(); if (!done) visto += dec.decode(value); return done; };
    await lee(); // el texto
    const pendiente = lee();
    await new Promise((r) => setTimeout(r, 30));
    expect(visto).not.toContain('"type":"done"'); // sigue esperando el guardado
    liberar();
    await pendiente;
    while (!(await lee())) { /* drena */ }
    expect(visto).toContain('"type":"done"');
  });
  it("ahora: si el guardado de la respuesta FALLA, la respuesta se cierra igual (se registra)", async () => {
    mockAppend.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("firestore"));
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    expect(await res.text()).toContain('"type":"done"');
  });
  it("sin cambio: la respuesta con bloque JSON se guarda cruda (la pantalla y el modelo la filtran al leerla)", async () => {
    mockStream.mockReturnValue(streamDe('Va.\n\n```json\n{"__action":"start_express"}\n```') as unknown as ReturnType<typeof anthropic.messages.stream>);
    await (await POST(peticion("exploracion", { message: "express", projectId: PID }), ctx("exploracion"))).text();
    const guardados = mockAppend.mock.calls.map((c) => c[2] as { role: string; content: string });
    expect(guardados[1].content).toContain("```json");
  });
});
