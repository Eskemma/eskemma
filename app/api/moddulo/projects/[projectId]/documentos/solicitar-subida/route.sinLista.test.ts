// Proyecto SIN lista de colaboradores (antiguo): `solicitar-subida` da el 404 de siempre, incluso a su `userId`. Es lo que hace toda la app (ninguna ruta cae a `userId`).
import { describe, expect, it, vi } from "vitest";
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => undefined }));
vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb(), adminStorage: { bucket: () => ({}) } };
});
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import { mockSessionPayload, type createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { POST } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
describe("solicitar-subida: proyecto sin lista de colaboradores", () => {
  it("404 idéntico, también para el dueño por `userId`, y no crea nada", async () => {
    db.reset({ "moddulo_projects/p1": { userId: "owner", name: "Antiguo" } });
    vi.mocked(getSessionFromRequest).mockResolvedValue(mockSessionPayload({ uid: "owner" }));
    const r = await POST(new Request("http://local/x", { method: "POST", body: JSON.stringify({ nombre: "a.pdf", bytes: 10 }) }) as never, { params: Promise.resolve({ projectId: "p1" }) });
    expect([r.status, await r.json()]).toEqual([404, { error: "Proyecto no encontrado" }]);
    expect(Object.keys(db.snapshot()).filter((k) => k.includes("documentosSubidas"))).toEqual([]);
  });
});
