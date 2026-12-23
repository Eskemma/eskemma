// app/api/moddulo/chat/[phaseId]/route.falloModelo.test.ts
// H-V150. Antes (92c6bf8 y 4dc87e2 →, mismo defecto): el `for await` del modelo corría dentro de `start()` SIN try/catch, así que un
// fallo del modelo rechazaba el `start`, Next imprimía «failed to pipe response», el navegador veía «Failed to fetch» y no había
// ninguna línea `[chat/route]`. Ahora: evento `error` + una línea de registro con la clase, y el flujo SIEMPRE se cierra.
// Modelo y archivos mockeados: ninguna llamada al proveedor, ni siquiera con clave falsa.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { adminDb, adminStorage } from "@/lib/firebase-admin";
import { anthropic } from "@/lib/ai/claude";
import { TEXTO_FALLO_CON_ARCHIVOS } from "@/lib/moddulo/falloModeloChat";
import { POST } from "./route";
import { mockSessionPayload } from "@/lib/moddulo/__tests__/fixtures/adminMocks";

const UID = "uidA";
const PID = "projA";
const SECRETO = "sk-ant-api03-SECRETO-NO-DEBE-SALIR";
const REQ = "req_011Ci9pEuAgmxXzT8BUL2Wns";
const GENERICO =
  "No pude completar la respuesta por un problema temporal con el servicio de inteligencia artificial. Tu texto sigue en el cuadro; inténtalo de nuevo en unos minutos.";

class ErrorProveedor extends Error {
  error: unknown;
  constructor(public status: number, tipo = "api_error") {
    super(`${status} {"type":"error","error":{"type":"${tipo}","message":"invalid x-api-key ${SECRETO}"},"request_id":"${REQ}"}`);
    this.name = "APIError";
    this.error = { type: "error", error: { type: tipo, message: "invalid x-api-key" }, request_id: REQ };
  }
}

const mockStream = vi.mocked(anthropic.messages.stream);
const mockCreate = vi.mocked(anthropic.messages.create);
const mockGetProject = vi.mocked(getProject);
const mockAppend = vi.mocked(appendChatMessage);
const almacen = adminStorage as unknown as { reset: () => void; deleted: () => string[] };
const db = adminDb as unknown as { updates: () => Array<{ path: string; data: Record<string, unknown> }> };

const peticion = (fase: string, body: unknown) =>
  new Request(`http://localhost/api/moddulo/chat/${fase}`, { method: "POST", body: JSON.stringify(body) }) as unknown as Parameters<typeof POST>[0];
const ctx = (phaseId: string) => ({ params: Promise.resolve({ phaseId }) });
const proyecto = () =>
  ({ type: "electoral", phases: { exploracion: { chatHistory: [] }, proposito: { chatHistory: [] }, investigacion: { chatHistory: [] } } }) as unknown as ModduloProject;

/** Flujo del modelo que emite `textos` y luego lanza `fallo` (si lo hay). */
const flujo = (textos: string[], fallo?: unknown) => ({
  async *[Symbol.asyncIterator]() {
    for (const t of textos) yield { type: "content_block_delta", delta: { type: "text_delta", text: t } };
    if (fallo) throw fallo;
  },
});
const modeloDevuelve = (f: unknown) => mockStream.mockReturnValue(f as unknown as ReturnType<typeof anthropic.messages.stream>);

interface Lectura {
  eventos: Array<Record<string, unknown>>;
  /** El lector llegó a `done: true` (el flujo se cerró). Si el flujo quedara abierto la prueba agota su tiempo. */
  cerro: boolean;
  texto: string;
}
async function leerHastaElFinal(res: Response): Promise<Lectura> {
  const lector = res.body!.getReader();
  const dec = new TextDecoder();
  let texto = "";
  let cerro = false;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) {
      cerro = true;
      break;
    }
    texto += dec.decode(value);
  }
  const eventos = texto
    .split("\n")
    .filter((l) => l.startsWith("data: "))
    .map((l) => JSON.parse(l.slice(6)));
  return { eventos, cerro, texto };
}

let errores: ReturnType<typeof vi.spyOn>;
let avisos: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  almacen.reset();
  errores = vi.spyOn(console, "error").mockImplementation(() => undefined);
  avisos = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.mocked(getSessionFromRequest).mockResolvedValue(mockSessionPayload({ uid: UID }));
  mockGetProject.mockResolvedValue(proyecto());
  mockAppend.mockResolvedValue(undefined);
});
afterEach(() => {
  errores.mockRestore();
  avisos.mockRestore();
});

const todoLoRegistrado = () => JSON.stringify([...errores.mock.calls, ...avisos.mock.calls]);
const lineasFallo = () => errores.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("fallo_modelo"));
const respuestasDelAsistente = () => mockAppend.mock.calls.filter((c) => (c[2] as { role: string }).role === "assistant");
const sinEscrituraDeExtraccion = () => expect(db.updates().filter((u) => u.path.startsWith("moddulo_projects/"))).toEqual([]);

describe("fallo del modelo ANTES del primer chunk (el caso real: clave inválida)", () => {
  it.each([
    [401, "otro", 1, GENERICO],
    [403, "otro", 1, GENERICO],
    [429, "limite", 0, "El servicio de inteligencia artificial está recibiendo demasiadas solicitudes. Espera unos minutos y reintenta. Tu texto sigue en el cuadro."],
    [529, "sobrecarga", 0, "El servicio de inteligencia artificial está saturado en este momento. Espera unos minutos y reintenta. Tu texto sigue en el cuadro."],
  ])("%i → evento error (causa %s), flujo cerrado, una línea de registro y ninguna respuesta del asistente guardada", async (status, causa, credencial, mensaje) => {
    modeloDevuelve(flujo([], new ErrorProveedor(status)));
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    expect(res.status).toBe(200);
    const { eventos, cerro } = await leerHastaElFinal(res);
    expect(cerro).toBe(true);
    expect(eventos).toEqual([{ type: "error", causa, mensaje, parcial: false }]);
    // sin `done`: el cliente no debe tratar nada como respuesta del asistente
    expect(eventos.some((e) => e.type === "done" || e.type === "text")).toBe(false);
    const l = lineasFallo();
    expect(l).toEqual([`[chat/route] fallo_modelo causa=${causa} credencial=${credencial} clase=APIError status=${status} fase=exploracion momento=antes_del_primer_chunk`]);
    // el mensaje de la persona ya estaba guardado (H-V127); la respuesta del asistente NO
    expect(mockAppend.mock.calls.map((c) => (c[2] as { role: string }).role)).toEqual(["user"]);
    sinEscrituraDeExtraccion();
  });

  it("el registro no contiene el mensaje, el cuerpo, el request_id ni la clave (ni en el evento)", async () => {
    modeloDevuelve(flujo([], new ErrorProveedor(401, "authentication_error")));
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const { texto } = await leerHastaElFinal(res);
    for (const salida of [todoLoRegistrado(), texto]) {
      expect(salida).not.toContain(SECRETO);
      expect(salida).not.toContain(REQ);
      expect(salida).not.toContain("invalid x-api-key");
      expect(salida).not.toContain("authentication_error");
    }
    // una sola llamada a console.error, y su único argumento es la línea (nada de objetos de error)
    expect(errores.mock.calls).toHaveLength(1);
    expect(errores.mock.calls[0]).toHaveLength(1);
    expect(typeof errores.mock.calls[0][0]).toBe("string");
  });

  it("cualquier fase (F1, F2, F3) con el modelo fallando cierra el flujo con el evento", async () => {
    for (const fase of ["proposito", "exploracion", "investigacion"]) {
      modeloDevuelve(flujo([], new ErrorProveedor(529)));
      const res = await POST(peticion(fase, { message: "hola", projectId: PID }), ctx(fase));
      const { eventos, cerro } = await leerHastaElFinal(res);
      expect(cerro).toBe(true);
      expect(eventos[0]).toMatchObject({ type: "error", causa: "sobrecarga" });
      expect(lineasFallo().pop()).toContain(`fase=${fase}`);
    }
  });

  it("un error sin status ni clase de proveedor (p. ej. red) también cierra con el genérico", async () => {
    modeloDevuelve(flujo([], new TypeError("fetch failed ECONNRESET")));
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const { eventos, cerro } = await leerHastaElFinal(res);
    expect(cerro).toBe(true);
    expect(eventos).toEqual([{ type: "error", causa: "otro", mensaje: GENERICO, parcial: false }]);
    expect(lineasFallo()[0]).toContain("clase=TypeError status=n/a");
    expect(todoLoRegistrado()).not.toContain("ECONNRESET");
  });
});

describe("fallo del modelo DESPUÉS de haber emitido texto", () => {
  it("el texto ya emitido llega, luego el evento error con parcial:true; no se guarda como respuesta del asistente", async () => {
    modeloDevuelve(flujo(["Empecé a ", "responder"], new ErrorProveedor(529)));
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const { eventos, cerro } = await leerHastaElFinal(res);
    expect(cerro).toBe(true);
    expect(eventos.map((e) => e.type)).toEqual(["text", "text", "error"]);
    expect(eventos[2]).toMatchObject({ causa: "sobrecarga", parcial: true });
    expect(lineasFallo()[0]).toContain("momento=tras_texto");
    expect(respuestasDelAsistente()).toHaveLength(0);
    expect(mockAppend).toHaveBeenCalledTimes(1);
  });
  it("no corre la extracción de datos de una respuesta cortada, aunque ya trajera un bloque JSON", async () => {
    const parcial = 'Listo.\n```json\n{"xpcto.hito":"Ganar la elección 2027"}\n```\n';
    modeloDevuelve(flujo([parcial], new ErrorProveedor(500)));
    const res = await POST(peticion("proposito", { message: "mi hito es ganar", projectId: PID }), ctx("proposito"));
    const { eventos } = await leerHastaElFinal(res);
    expect(eventos.some((e) => e.type === "extracted-data")).toBe(false);
    expect(respuestasDelAsistente()).toHaveLength(0);
    sinEscrituraDeExtraccion();
  });
});

describe("con archivos (el modelo ya recibió su contenido; pudo haber costo de visión)", () => {
  const adj = { nombre: "d.txt", url: "https://x/d.txt", tipo: "text/plain", storagePath: `moddulo/${UID}/${PID}/fases/exploracion/attachments/u-d.txt` };
  it("el texto de error lo dice, NUNCA «no se envió nada», y los archivos subidos se CONSERVAN (no se borran)", async () => {
    modeloDevuelve(flujo([], new ErrorProveedor(401)));
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID, attachments: [adj], autorizarIA: true }), ctx("exploracion"));
    const { eventos, cerro } = await leerHastaElFinal(res);
    expect(cerro).toBe(true);
    expect(eventos).toEqual([{ type: "error", causa: "otro", mensaje: `${GENERICO} ${TEXTO_FALLO_CON_ARCHIVOS}`, parcial: false }]);
    expect(String(eventos[0].mensaje)).not.toMatch(/no se envi[oó] nada/i);
    expect(almacen.deleted()).toEqual([]);
    // el mensaje fallido queda guardado con su marca de adjunto y sin respuesta del asistente
    expect(mockAppend.mock.calls.map((c) => c[2])).toEqual([expect.objectContaining({ role: "user", adjuntos: [{ nombre: "d.txt", tipo: "text/plain" }] })]);
  });
  it("sin archivos el texto NO menciona archivos", async () => {
    modeloDevuelve(flujo([], new ErrorProveedor(401)));
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const { eventos } = await leerHastaElFinal(res);
    expect(String(eventos[0].mensaje)).not.toContain("archivos");
  });
  it("F1 con archivos (extracción XPCTO): el fallo del modelo cierra con el mismo evento, sin `done`, y registra solo la clase", async () => {
    mockCreate.mockRejectedValue(new ErrorProveedor(401));
    const a = { ...adj, storagePath: `moddulo/${UID}/${PID}/fases/proposito/attachments/u-d.txt` };
    const res = await POST(peticion("proposito", { message: "mira esto", projectId: PID, attachments: [a], autorizarIA: true }), ctx("proposito"));
    expect(res.status).toBe(200);
    const { eventos, cerro } = await leerHastaElFinal(res);
    expect(cerro).toBe(true);
    expect(eventos).toEqual([{ type: "error", causa: "otro", mensaje: `${GENERICO} ${TEXTO_FALLO_CON_ARCHIVOS}`, parcial: false }]);
    expect(errores.mock.calls.map((c) => String(c[0]))).toEqual([
      "[chat/route] fallo_extraccion_xpcto causa=otro credencial=1 clase=APIError status=401 fase=proposito momento=antes_del_primer_chunk",
    ]);
    expect(todoLoRegistrado()).not.toContain(SECRETO);
    expect(todoLoRegistrado()).not.toContain(REQ);
  });
  it("F1 con archivos: un fallo que NO es la llamada al modelo conserva el texto de siempre (no culpa al servicio de IA) y registra solo la clase", async () => {
    // El modelo SÍ responde, pero algo posterior (aquí, leer la respuesta) lanza un error con un secreto en el mensaje.
    mockCreate.mockResolvedValue({
      get content(): never {
        throw new Error(`falló algo interno ${SECRETO}`);
      },
    } as unknown as Awaited<ReturnType<typeof anthropic.messages.create>>);
    const a = { ...adj, storagePath: `moddulo/${UID}/${PID}/fases/proposito/attachments/u-d.txt` };
    const res = await POST(peticion("proposito", { message: "mira esto", projectId: PID, attachments: [a], autorizarIA: true }), ctx("proposito"));
    const { eventos, cerro, texto } = await leerHastaElFinal(res);
    expect(cerro).toBe(true);
    expect(eventos).toEqual([
      { type: "text", content: "Hubo un error al procesar el documento. ¿Puedes intentarlo de nuevo?" },
      { type: "done" },
    ]);
    expect(texto).not.toContain("servicio de inteligencia artificial");
    expect(texto).not.toContain("Los archivos sí se leyeron");
    expect(errores.mock.calls.map((c) => String(c[0]))).toEqual(["[chat/route] error_interno_extraccion_xpcto clase=Error status=n/a"]);
    expect(todoLoRegistrado()).not.toContain(SECRETO);
  });
});

describe("el flujo SIEMPRE se cierra (el lector llega a done)", () => {
  it("un error DESPUÉS de la respuesta (no del modelo) también cierra, con el genérico y su propia línea de registro", async () => {
    modeloDevuelve(flujo(["Respuesta completa."]));
    mockAppend.mockReset();
    mockAppend.mockResolvedValueOnce(undefined); // el mensaje de la persona
    mockAppend.mockImplementationOnce(() => {
      throw new Error(`falló el guardado ${SECRETO}`);
    });
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const { eventos, cerro } = await leerHastaElFinal(res);
    expect(cerro).toBe(true);
    expect(eventos.map((e) => e.type)).toEqual(["text", "error"]);
    expect(eventos[1]).toMatchObject({ causa: "otro", mensaje: GENERICO, parcial: true });
    expect(errores.mock.calls.map((c) => String(c[0]))).toEqual(["[chat/route] error_interno clase=Error status=n/a fase=exploracion"]);
    expect(todoLoRegistrado()).not.toContain(SECRETO);
  });
  it("el camino feliz no cambia: texto y `done`, sin evento error ni línea de registro", async () => {
    modeloDevuelve(flujo(["Hola ", "mundo."]));
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const { eventos, cerro } = await leerHastaElFinal(res);
    expect(cerro).toBe(true);
    expect(eventos.map((e) => e.type)).toEqual(["text", "text", "done"]);
    expect(errores).not.toHaveBeenCalled();
    expect(respuestasDelAsistente()).toHaveLength(1);
  });
});

describe("desconexión del cliente (no es un fallo del modelo)", () => {
  /** Un modelo cuyo flujo espera a que la prueba lo libere, para poder cancelar el lector a la mitad. */
  const modeloControlable = (textos: string[], fallo?: unknown) => {
    let liberar!: () => void;
    const puerta = new Promise<void>((r) => (liberar = r));
    let termino = false;
    modeloDevuelve({
      async *[Symbol.asyncIterator]() {
        yield { type: "content_block_delta", delta: { type: "text_delta", text: textos[0] } };
        await puerta;
        for (const t of textos.slice(1)) yield { type: "content_block_delta", delta: { type: "text_delta", text: t } };
        termino = true;
        if (fallo) throw fallo;
      },
    });
    return { liberar, termino: () => termino };
  };

  it("si la persona se va a mitad del turno, el turno SIGUE hasta guardar la respuesta, sin excepción ni línea de fallo del modelo", async () => {
    const m = modeloControlable(["Primera parte. ", "Segunda parte."]);
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const lector = res.body!.getReader();
    await lector.read(); // llegó el primer chunk
    await lector.cancel(); // la persona cierra la pestaña
    m.liberar();
    await vi.waitFor(() => expect(respuestasDelAsistente()).toHaveLength(1));
    expect(m.termino()).toBe(true);
    expect((respuestasDelAsistente()[0][2] as { content: string }).content).toBe("Primera parte. Segunda parte.");
    expect(lineasFallo()).toEqual([]);
    expect(errores).not.toHaveBeenCalled();
  });

  it("una desconexión con el modelo que luego falla registra UN fallo del modelo (es real) y no relanza", async () => {
    const m = modeloControlable(["Parte. ", "Más."], new ErrorProveedor(529));
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const lector = res.body!.getReader();
    await lector.read();
    await lector.cancel();
    m.liberar();
    await vi.waitFor(() => expect(lineasFallo()).toHaveLength(1));
    expect(lineasFallo()[0]).toContain("causa=sobrecarga");
    expect(respuestasDelAsistente()).toHaveLength(0);
    expect(errores.mock.calls).toHaveLength(1);
  });

  it("cerrar un flujo ya cancelado no lanza (el `finally` no relanza)", async () => {
    const m = modeloControlable(["Solo esto."]);
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const lector = res.body!.getReader();
    await lector.read();
    await lector.cancel();
    m.liberar();
    await vi.waitFor(() => expect(respuestasDelAsistente()).toHaveLength(1));
    // dejar correr los microtasks pendientes: ninguna promesa rechazada sin manejar
    await new Promise((r) => setTimeout(r, 20));
    expect(errores).not.toHaveBeenCalled();
  });
});
