// docs-1a-2a — POST de una operación sobre un documento (la ruta): sesión, cuerpo, traducción de {status, body}, 404 igual y error sin filtrar nada. La lógica se prueba en gestionDocumentos.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import { mockSessionPayload, type createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { POST } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const P = "moddulo_projects/p1";
const DOC = `d_${"a".repeat(24)}`;
const sesion = (uid: string | null) => (getSessionFromRequest as ReturnType<typeof vi.fn>).mockResolvedValue(uid ? mockSessionPayload({ uid }) : null);
const pedir = (cuerpo: unknown, projectId = "p1", docId = DOC) =>
  POST(new Request("http://x/api", { method: "POST", body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }) as never, { params: Promise.resolve({ projectId, docId }) });

beforeEach(() => {
  vi.restoreAllMocks();
  db.reset({
    [P]: { collaborators: [{ uid: "owner", role: "owner" }, { uid: "anal", role: "analyst" }], userId: "owner" },
    [`${P}/documentos/${DOC}`]: { docId: DOC, nombre: "A", nombreClave: "a", version: 1, estado: "vigente", tieneTexto: true, creadoEnMs: 1 },
    [`${P}/documentosResumen/actual`]: { visibles: 1, total: 1 },
  });
  db.atomico(true);
});

describe("POST documentos/[docId]", () => {
  it("401 sin sesión", async () => {
    sesion(null);
    expect((await pedir({ accion: "quitar" })).status).toBe(401);
  });
  it("200: quitar cambia el documento y el resumen; repetir da ya:true", async () => {
    sesion("owner");
    const r = await pedir({ accion: "quitar" });
    expect([r.status, (await r.json()).estado]).toEqual([200, "quitado"]);
    expect((db.snapshot() as any)[`${P}/documentosResumen/actual`]).toEqual({ visibles: 0, total: 1 });
    expect((await (await pedir({ accion: "quitar" })).json()).ya).toBe(true);
  });
  it("200: usar con booleano", async () => {
    sesion("owner");
    const r = await pedir({ accion: "usar", usar: false });
    expect([r.status, (await r.json()).usar]).toEqual([200, false]);
  });
  it("cuerpo que no es JSON, sin objeto, sin acción o con acción desconocida → 400 solicitud_invalida (eliminar ya es una acción real desde 1a-2b: ver route.eliminar.test.ts)", async () => {
    sesion("owner");
    for (const c of ["no es json", "null", {}, { accion: "borrar" }, { accion: "usar" }]) {
      const r = await pedir(c);
      expect([r.status, (await r.json()).error], JSON.stringify(c)).toEqual([400, "solicitud_invalida"]);
    }
    expect((await pedir({ accion: "quitar" }, "a/b")).status).toBe(400);
    expect((await pedir({ accion: "quitar" }, "p1", "malo")).status).toBe(400);
  });
  it("analista y proyecto inexistente: el MISMO 404 «Proyecto no encontrado»", async () => {
    sesion("anal");
    const a = await pedir({ accion: "quitar" });
    sesion("owner");
    const b = await pedir({ accion: "quitar" }, "no-existe");
    expect([a.status, await a.json()]).toEqual([404, { error: "Proyecto no encontrado" }]);
    expect([b.status, await b.json()]).toEqual([404, { error: "Proyecto no encontrado" }]);
  });
  it("un fallo inesperado → 500 con el texto de «no pudimos confirmar» y solo la clase en el registro", async () => {
    sesion("owner");
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    db.collection.mockImplementationOnce(() => { throw Object.assign(new Error("falla en moddulo_projects/p1 de owner"), { name: "ErrorDeLectura" }); });
    const r = await pedir({ accion: "quitar" });
    expect(r.status).toBe(500);
    expect((await r.json()).texto).toContain("CONFIRMAR");
    expect(err.mock.calls).toEqual([["[documentos] gestionar error clase=ErrorDeLectura"]]);
    expect(info).not.toHaveBeenCalled();
  });
});
