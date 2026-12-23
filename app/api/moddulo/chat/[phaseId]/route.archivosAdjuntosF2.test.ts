// app/api/moddulo/chat/[phaseId]/route.archivosAdjuntosF2.test.ts
// H-V154. Antes, cada envío con archivos en F2 agregaba sus entradas a `phases.exploracion.archivosAdjuntos` con `arrayUnion` y cada
// entrada traía `url` y `cargadoEn` distintos: un reintento duplicaba el archivo y Express / PESTEL recibían el duplicado. Ahora se
// agrega solo lo que no está (por huella del extracto), en una transacción. El mock de documento es FIEL en lo que importa: la lista se
// LEE del documento y lo escrito se expande como Firestore (`expandirFirestore`) antes del siguiente envío. Modelo y lectura de archivos
// mockeados: ninguna llamada de pago.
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
import { getProject } from "@/lib/moddulo/project";
import { prepararAdjunto } from "@/lib/moddulo/attachments";
import { adminDb } from "@/lib/firebase-admin";
import { anthropic } from "@/lib/ai/claude";
import { POST } from "./route";
import { mockSessionPayload } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { expandirFirestore } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";

const UID = "uidA";
const PID = "projA";
const RUTA_DOC = `moddulo_projects/${PID}`;
const SECRETO = "sk-ant-api03-SECRETO-NO-DEBE-SALIR";

type Doc = Record<string, unknown>;
const db = adminDb as unknown as {
  seed: (p: string, d: unknown) => void;
  reset: (estado?: Record<string, unknown>) => void;
  snapshot: () => Record<string, unknown>;
  rechazarUndefined: (a?: boolean) => void;
  runTransaction: ReturnType<typeof vi.fn>;
};
const mockPreparar = vi.mocked(prepararAdjunto);
const mockStream = vi.mocked(anthropic.messages.stream);

const peticion = (fase: string, body: unknown) =>
  new Request(`http://localhost/api/moddulo/chat/${fase}`, { method: "POST", body: JSON.stringify(body) }) as unknown as Parameters<typeof POST>[0];
const ctx = (phaseId: string) => ({ params: Promise.resolve({ phaseId }) });
const proyecto = () =>
  ({ type: "electoral", phases: { exploracion: { chatHistory: [] }, proposito: { chatHistory: [] }, investigacion: { chatHistory: [] } } }) as unknown as ModduloProject;
const adj = (n: string, fase = "exploracion", sub = "u1") => ({
  nombre: n,
  url: `https://secreta/${sub}/${n}`,
  tipo: "text/plain",
  storagePath: `moddulo/${UID}/${PID}/fases/${fase}/attachments/${sub}-${n}`,
});
const cuerpo = (adjuntos: ReturnType<typeof adj>[]) => ({ message: "hola", projectId: PID, attachments: adjuntos, autorizarIA: true });

async function enviar(fase: string, adjuntos: ReturnType<typeof adj>[], textos: string[]) {
  textos.forEach((t) => mockPreparar.mockResolvedValueOnce({ tipo: "texto", texto: t }));
  const res = await POST(peticion(fase, cuerpo(adjuntos)), ctx(fase));
  if (res.body) {
    const lector = res.body.getReader();
    for (;;) if ((await lector.read()).done) break;
  }
  await new Promise((r) => setTimeout(r, 0)); // la escritura de la lista es fire-and-forget
  return res;
}
/** Lo que dejaría Firestore: claves con puntos expandidas (el mock las guarda literales). */
function consolidar() {
  const estado = { ...db.snapshot() };
  estado[RUTA_DOC] = expandirFirestore(estado[RUTA_DOC] as Doc);
  db.reset(estado);
}
const lista = (): Array<Record<string, unknown>> => {
  const doc = expandirFirestore((db.snapshot()[RUTA_DOC] ?? {}) as Doc) as { phases?: { exploracion?: { archivosAdjuntos?: Array<Record<string, unknown>> } } };
  return doc.phases?.exploracion?.archivosAdjuntos ?? [];
};

let errores: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  db.reset();
  db.rechazarUndefined(true);
  db.seed(RUTA_DOC, { phases: { exploracion: {} } });
  errores = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(getSessionFromRequest).mockResolvedValue(mockSessionPayload({ uid: UID }));
  vi.mocked(getProject).mockResolvedValue(proyecto());
  mockStream.mockReturnValue({
    async *[Symbol.asyncIterator]() {
      yield { type: "content_block_delta", delta: { type: "text_delta", text: "Respuesta." } };
    },
  } as unknown as ReturnType<typeof anthropic.messages.stream>);
});

describe("F2: la lista de adjuntos no se duplica (H-V154)", () => {
  it("el primer envío guarda una entrada con su extracto y su huella", async () => {
    await enviar("exploracion", [adj("a.txt")], ["contenido A"]);
    const l = lista();
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ nombre: "a.txt", tipo: "text/plain", textoExtraido: "contenido A" });
    expect(String(l[0].huella)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("un REINTENTO con el mismo archivo (otra subida: otra url) no lo duplica", async () => {
    await enviar("exploracion", [adj("a.txt", "exploracion", "u1")], ["contenido A"]);
    consolidar();
    await enviar("exploracion", [adj("a.txt", "exploracion", "u2")], ["contenido A"]);
    expect(lista()).toHaveLength(1);
  });

  it("dos reintentos seguidos tampoco", async () => {
    for (const sub of ["u1", "u2", "u3"]) {
      await enviar("exploracion", [adj("a.txt", "exploracion", sub)], ["contenido A"]);
      consolidar();
    }
    expect(lista()).toHaveLength(1);
  });

  it("un archivo distinto sí se agrega, conservando el primero", async () => {
    await enviar("exploracion", [adj("a.txt")], ["contenido A"]);
    consolidar();
    await enviar("exploracion", [adj("b.txt", "exploracion", "u2")], ["contenido B"]);
    expect(lista().map((e) => e.nombre)).toEqual(["a.txt", "b.txt"]);
  });

  it("el mismo archivo dos veces en UN envío se guarda una vez", async () => {
    await enviar("exploracion", [adj("a.txt", "exploracion", "u1"), adj("a.txt", "exploracion", "u2")], ["contenido A", "contenido A"]);
    expect(lista()).toHaveLength(1);
  });

  it("una entrada ANTERIOR a H-V154 (sin huella) tampoco se duplica", async () => {
    db.seed(RUTA_DOC, {
      phases: { exploracion: { archivosAdjuntos: [{ nombre: "a.txt", url: "https://viejo", tipo: "text/plain", cargadoEn: "t0", textoExtraido: "contenido A" }] } },
    });
    await enviar("exploracion", [adj("a.txt")], ["contenido A"]);
    expect(lista()).toHaveLength(1);
    expect(lista()[0].url).toBe("https://viejo");
  });

  it("lo que se agrega se sigue leyendo por Express e import-moddulo-attachments: mismas claves de siempre", async () => {
    await enviar("exploracion", [adj("a.txt")], ["contenido A"]);
    expect(Object.keys(lista()[0]).sort()).toEqual(["cargadoEn", "huella", "nombre", "textoExtraido", "tipo", "url"]);
  });

  it("el extracto se guarda recortado a 4 000 caracteres", async () => {
    await enviar("exploracion", [adj("a.txt")], ["a".repeat(4000) + "b".repeat(100)]);
    expect(String(lista()[0].textoExtraido)).toHaveLength(4000);
  });

  it("un archivo SIN texto no rompe la escritura (la clave `huella` se omite, nunca `undefined`)", async () => {
    await enviar("exploracion", [adj("vacio.txt")], [""]);
    const l = lista();
    expect(l).toHaveLength(1);
    expect("huella" in l[0]).toBe(false);
  });

  it("F1 y F3 con archivos NO tocan `archivosAdjuntos`", async () => {
    await enviar("investigacion", [adj("a.txt", "investigacion")], ["contenido A"]);
    expect(db.runTransaction).not.toHaveBeenCalled();
    expect(lista()).toHaveLength(0);
  });

  it("sin archivos no hay transacción", async () => {
    const res = await POST(peticion("exploracion", { message: "hola", projectId: PID }), ctx("exploracion"));
    const lector = res.body!.getReader();
    for (;;) if ((await lector.read()).done) break;
    expect(db.runTransaction).not.toHaveBeenCalled();
  });
});

describe("el fallo del guardado de la lista se registra solo con la clase (H-V155)", () => {
  it("un error con un secreto en el mensaje: el registro lleva clase y estado, nunca el mensaje ni el objeto", async () => {
    class ErrorProveedor extends Error {
      status = 503;
      constructor() {
        super(`falló ${SECRETO}`);
        this.name = "FirestoreError";
      }
    }
    db.runTransaction.mockRejectedValueOnce(new ErrorProveedor());
    const res = await enviar("exploracion", [adj("a.txt")], ["contenido A"]);
    expect(res.status).toBe(200); // un fallo al guardar la lista no detiene el turno
    const impreso = errores.mock.calls.map((c) => c.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")).join("\n");
    expect(impreso).toContain("[chat/route] error_guardando_adjuntos_f2 clase=FirestoreError status=503");
    expect(impreso).not.toContain(SECRETO);
    // Nunca se pasa el objeto del error como segundo argumento de console.error.
    const llamada = errores.mock.calls.find((c) => String(c[0]).includes("error_guardando_adjuntos_f2"));
    expect(llamada).toHaveLength(1);
  });
});
