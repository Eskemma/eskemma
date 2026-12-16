// H-V137 — el trigger solo arma el contexto Sefix (datos electorales de MÉXICO) si el país es México.
// Caracterización: México y país vacío arman el contexto como siempre; un país distinto no lo arma.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const buildSefixContext = vi.fn();
const proyecto = { current: {} as Record<string, unknown> };

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn(async () => ({ uid: "u1" })) }));
vi.mock("@/lib/sefix/sefixContext", () => ({ buildSefixContext: (...a: unknown[]) => buildSefixContext(...a) }));
vi.mock("firebase-admin/firestore", () => ({ FieldValue: { serverTimestamp: () => "TS" } }));
vi.mock("@/lib/firebase-admin", () => ({
  adminDb: {
    collection: (c: string) => ({
      doc: (id?: string) => ({
        id: id ?? "job1",
        get: async () => ({ exists: true, data: () => (c === "pestel_projects" ? proyecto.current : {}) }),
        set: async () => undefined,
      }),
    }),
  },
}));

import { POST } from "./route";

function peticion() {
  return new NextRequest("http://localhost/api/centinela/pestel/trigger", {
    method: "POST",
    body: JSON.stringify({ projectId: "p1" }),
  });
}

async function cuerpoEnviadoALaCF(): Promise<{ sefixData: unknown }> {
  const llamada = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
  return JSON.parse((llamada[1] as { body: string }).body);
}

describe("POST /pestel/trigger — contexto Sefix por país (H-V137)", () => {
  beforeEach(() => {
    buildSefixContext.mockReset();
    buildSefixContext.mockResolvedValue({ resultadosList: [{ x: 1 }], padron: { total: 1 } });
    process.env.FIREBASE_FUNCTIONS_URL = "https://cf.example.invalid";
    globalThis.fetch = vi.fn(async () => new Response("ok")) as unknown as typeof fetch;
  });

  it("México explícito: arma el contexto y lo manda a la función", async () => {
    proyecto.current = { userId: "u1", tipo: "electoral", territorio: { pais: "México", nivel: "estatal", estado: "Jalisco" } };
    expect((await POST(peticion())).status).toBe(200);
    expect(buildSefixContext).toHaveBeenCalledTimes(1);
    expect(buildSefixContext).toHaveBeenCalledWith({ tipoProyecto: "electoral", estadoNombre: "Jalisco", nivelTerritorial: "estatal" });
    expect((await cuerpoEnviadoALaCF()).sefixData).not.toBeNull();
  });

  it("país vacío o ausente (documentos antiguos) se trata como México: sin cambio", async () => {
    proyecto.current = { userId: "u1", tipo: "electoral", territorio: { nivel: "nacional" } };
    await POST(peticion());
    expect(buildSefixContext).toHaveBeenCalledTimes(1);
    expect((await cuerpoEnviadoALaCF()).sefixData).not.toBeNull();
  });

  it("nacional con país distinto de México: NO construye el contexto y manda sefixData null", async () => {
    proyecto.current = { userId: "u1", tipo: "electoral", territorio: { pais: "Chile", nivel: "nacional" } };
    expect((await POST(peticion())).status).toBe(200);
    expect(buildSefixContext).not.toHaveBeenCalled();
    expect((await cuerpoEnviadoALaCF()).sefixData).toBeNull();
  });

  it("estatal con país distinto y un estado que se llama como uno mexicano: tampoco se construye", async () => {
    proyecto.current = { userId: "u1", tipo: "electoral", territorio: { pais: "Colombia", nivel: "estatal", estado: "Durango" } };
    await POST(peticion());
    expect(buildSefixContext).not.toHaveBeenCalled();
  });
});
