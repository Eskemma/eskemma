// docs-1a-2a — GET de la lista (la ruta): sesión, 404 igual, traducción de la respuesta, sin caché, sin escrituras y error sin filtrar nada. La lógica se prueba en gestionDocumentos.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import { mockSessionPayload, type createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { GET } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const P = "moddulo_projects/p1";
const sesion = (uid: string | null) => (getSessionFromRequest as ReturnType<typeof vi.fn>).mockResolvedValue(uid ? mockSessionPayload({ uid }) : null);
const pedir = (projectId = "p1") => GET(new Request("http://x/api") as never, { params: Promise.resolve({ projectId }) });

beforeEach(() => {
  vi.restoreAllMocks();
  db.reset({
    [P]: { collaborators: [{ uid: "owner", role: "owner" }, { uid: "cli", role: "client" }], userId: "owner" },
    [`${P}/documentos/d_${"a".repeat(24)}`]: { nombre: "A", nombreClave: "a", version: 1, estado: "vigente", tieneTexto: true, creadoEnMs: 1 },
    [`${P}/documentosResumen/actual`]: { visibles: 1, total: 1 },
  });
});

describe("GET documentos (lista)", () => {
  it("401 sin sesión", async () => {
    sesion(null);
    expect((await pedir()).status).toBe(401);
  });
  it("200 con la lista, sin caché, y SIN escribir nada", async () => {
    sesion("owner");
    const antes = JSON.stringify(db.snapshot());
    const r = await pedir();
    const j = await r.json();
    expect([r.status, r.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(j.documentos).toHaveLength(1);
    expect(JSON.stringify(db.snapshot())).toBe(antes);
  });
  it("cliente y proyecto inexistente: el MISMO 404; un projectId con «/» es 400", async () => {
    sesion("cli");
    const a = await pedir();
    sesion("owner");
    const b = await pedir("no-existe");
    expect([a.status, await a.json()]).toEqual([404, { error: "Proyecto no encontrado" }]);
    expect([b.status, await b.json()]).toEqual([404, { error: "Proyecto no encontrado" }]);
    expect((await pedir("a/b")).status).toBe(400);
  });
  it("un fallo inesperado → 500 error_interno con su texto y UNA línea de registro con solo la clase", async () => {
    sesion("owner");
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    db.collection.mockImplementationOnce(() => { throw Object.assign(new Error("falla en moddulo_projects/p1 de owner"), { name: "ErrorDeLectura" }); });
    const r = await pedir();
    expect(r.status).toBe(500);
    expect((await r.json()).error).toBe("error_interno");
    expect(err.mock.calls).toEqual([["[documentos] listar error clase=ErrorDeLectura"]]);
  });
});
