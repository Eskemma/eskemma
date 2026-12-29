// 1a-2b — POST {accion: "eliminar", confirmar: true} (la ruta): sesión, cuerpo, solo la persona dueña, traducción de {status, body} y el almacén armado por la ruta (solo para BORRAR).
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb(), adminStorage: { bucket: vi.fn() } };
});
const almacenFalso = vi.hoisted(() => ({ borrados: [] as string[], falla: false }));
vi.mock("@/lib/moddulo/documentos/almacen", () => ({
  almacenStorage: () => ({
    borrar: async (ruta: string) => {
      if (almacenFalso.falla) throw Object.assign(new Error("fallo"), { name: "ErrorDeAlmacen" });
      almacenFalso.borrados.push(ruta);
    },
  }),
}));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import { mockSessionPayload, type createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { TEXTOS_GESTION } from "@/lib/moddulo/documentos/textosGestion";
import { POST } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const P = "moddulo_projects/p1";
const DOC = `d_${"a".repeat(24)}`;
const sesion = (uid: string | null) => (getSessionFromRequest as ReturnType<typeof vi.fn>).mockResolvedValue(uid ? mockSessionPayload({ uid }) : null);
const pedir = (cuerpo: unknown, docId = DOC) =>
  POST(new Request("http://x/api", { method: "POST", body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }) as never, { params: Promise.resolve({ projectId: "p1", docId }) });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  almacenFalso.borrados.length = 0;
  almacenFalso.falla = false;
  db.reset({
    [P]: { collaborators: [{ uid: "owner", role: "owner" }, { uid: "coco", role: "co-consultant" }, { uid: "anal", role: "analyst" }], userId: "owner" },
    [`${P}/documentos/${DOC}`]: { docId: DOC, nombre: "A", nombreClave: "a", version: 1, estado: "vigente", tieneTexto: true, creadoEnMs: 1 },
    [`${P}/documentosResumen/actual`]: { visibles: 1, total: 1 },
  });
  db.atomico(true);
});

describe("POST documentos/[docId] — eliminar", () => {
  it("401 sin sesión", async () => {
    sesion(null);
    expect((await pedir({ accion: "eliminar", confirmar: true })).status).toBe(401);
  });
  it("200 de la persona dueña: elimina el documento, borra sus objetos por el almacén de la ruta y deja la constancia", async () => {
    sesion("owner");
    const r = await pedir({ accion: "eliminar", confirmar: true });
    expect([r.status, await r.json()]).toEqual([200, { ok: true, versiones: 1, texto: TEXTOS_GESTION.eliminado }]);
    expect(almacenFalso.borrados.sort()).toEqual([`moddulo/owner/p1/documentos/${DOC}/original`, `moddulo/owner/p1/documentos/${DOC}/texto.txt`]);
    const s = db.snapshot() as Record<string, any>;
    expect(s[`${P}/documentos/${DOC}`]).toBeUndefined();
    expect(s[`${P}/documentosEliminados/${DOC}`]).toMatchObject({ nombre: "A", version: 1 });
    expect(s[`${P}/documentosResumen/actual`]).toEqual({ visibles: 0, total: 0 });
  });
  it("403 solo_duenio para el co-consultor; el mismo 404 de siempre para el analista; nada se borra", async () => {
    sesion("coco");
    const a = await pedir({ accion: "eliminar", confirmar: true });
    expect([a.status, (await a.json()).error]).toEqual([403, "solo_duenio"]);
    sesion("anal");
    const b = await pedir({ accion: "eliminar", confirmar: true });
    expect([b.status, await b.json()]).toEqual([404, { error: "Proyecto no encontrado" }]);
    expect(almacenFalso.borrados).toEqual([]);
    expect((db.snapshot() as Record<string, any>)[`${P}/documentos/${DOC}`].estado).toBe("vigente");
  });
  it("sin confirmar → 400 falta_confirmar y no se borra nada", async () => {
    sesion("owner");
    for (const c of [{ accion: "eliminar" }, { accion: "eliminar", confirmar: false }, { accion: "eliminar", confirmar: "true" }]) {
      const r = await pedir(c);
      expect([r.status, (await r.json()).error], JSON.stringify(c)).toEqual([400, "falta_confirmar"]);
    }
    expect(almacenFalso.borrados).toEqual([]);
  });
  it("documento inexistente → 404 documento_no_encontrado; docId mal formado → 400", async () => {
    sesion("owner");
    const a = await pedir({ accion: "eliminar", confirmar: true }, `d_${"b".repeat(24)}`);
    expect([a.status, (await a.json()).error]).toEqual([404, "documento_no_encontrado"]);
    expect((await pedir({ accion: "eliminar", confirmar: true }, "malo")).status).toBe(400);
  });
  it("un fallo de Storage responde 500 eliminacion_incompleta con su texto, sin filtrar el mensaje interno; repetir lo termina (200)", async () => {
    sesion("owner");
    almacenFalso.falla = true;
    const r = await pedir({ accion: "eliminar", confirmar: true });
    const cuerpo = await r.json();
    expect([r.status, cuerpo.error, cuerpo.texto]).toEqual([500, "eliminacion_incompleta", TEXTOS_GESTION.eliminacion_incompleta]);
    expect(JSON.stringify(cuerpo)).not.toMatch(/ErrorDeAlmacen|fallo/);
    almacenFalso.falla = false;
    const ok = await pedir({ accion: "eliminar", confirmar: true });
    expect([ok.status, (await ok.json()).texto]).toEqual([200, TEXTOS_GESTION.eliminado_terminado]);
  });
  it("las otras acciones siguen yendo a la gestión de siempre (no tocan el almacén)", async () => {
    sesion("owner");
    const r = await pedir({ accion: "quitar" });
    expect([r.status, (await r.json()).estado]).toEqual([200, "quitado"]);
    expect(almacenFalso.borrados).toEqual([]);
  });
});
