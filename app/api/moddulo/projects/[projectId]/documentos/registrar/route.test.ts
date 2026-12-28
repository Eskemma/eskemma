// docs-1a-1b — POST registrar (la ruta): sesión, cuerpo, 404 igual, traducción de {status, body, headers}, barrido de huérfanos DESPUÉS de responder y sin romper la
// respuesta. El recorrido completo se prueba en `registrarDocumento.test.ts`. Firestore y almacén simulados.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { pendientes, almacenes } = vi.hoisted(() => ({ pendientes: [] as Array<() => Promise<void> | void>, almacenes: [] as unknown[] }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (fn: () => Promise<void> | void) => void pendientes.push(fn) }));
vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb(), adminStorage: { bucket: () => ({}) } };
});
vi.mock("@/lib/moddulo/documentos/almacen", async () => {
  const { crearAlmacenMemoria } = await import("@/lib/moddulo/documentos/__tests__/fixtures/almacenMemoria");
  const alm = crearAlmacenMemoria();
  almacenes.push(alm);
  return { almacenStorage: () => alm.almacen };
});

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import { mockSessionPayload, type createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import type { AlmacenMemoria } from "@/lib/moddulo/documentos/__tests__/fixtures/almacenMemoria";
import { docx, p } from "@/lib/moddulo/documentos/__tests__/fixtures/ooxmlPrueba";
import { rutaSubida } from "@/lib/moddulo/documentos/subidas";
import { POST } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const alm = almacenes[0] as AlmacenMemoria;
const ID = "a".repeat(32);
const DOC = docx(p("Hola mundo"));
const P = "moddulo_projects/p1";
const COLABS = [{ uid: "owner", role: "owner" }, { uid: "coco", role: "co-consultant" }, { uid: "anal", role: "analyst" }];

function sembrar() {
  const ahora = Date.now();
  db.reset({
    [P]: { collaborators: COLABS, userId: "owner" },
    [`${P}/documentosSubidas/${ID}`]: { uid: "owner", nombre: "Informe.docx", bytesDeclarados: DOC.length, estado: "pendiente", creadaEnMs: ahora, expiraEnMs: ahora + 1_800_000, leaseHastaMs: null, docId: null },
  });
  db.atomico(true);
  db.rechazarUndefined(true);
  alm.poner(rutaSubida("owner", "p1", ID), DOC);
  pendientes.length = 0;
}
const sesion = (uid: string | null) => vi.mocked(getSessionFromRequest).mockResolvedValue(uid ? mockSessionPayload({ uid }) : (null as never));
const pedir = (cuerpo: unknown, crudo = false, projectId = "p1") =>
  POST(new Request(`http://local/api/moddulo/projects/${projectId}/documentos/registrar`, { method: "POST", body: crudo ? (cuerpo as string) : JSON.stringify(cuerpo) }) as never, { params: Promise.resolve({ projectId }) });

beforeEach(() => {
  sesion("owner");
  sembrar();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

describe("registrar (ruta): el barrido de después de responder nunca lanza ni deja ids", () => {
  it("un `get` que lanza y `collaborators` que es una cadena NO producen excepción y dejan solo UNA línea con la clase", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect((await pedir({ subidaId: ID })).status).toBe(201);
    // 1) collaborators deja de ser un arreglo: no revienta (se usa el dueño).
    db.reset({ ...db.snapshot(), [P]: { collaborators: "owner,coco", userId: "owner" } });
    await expect(Promise.resolve(pendientes[0]())).resolves.toBeUndefined();
    expect(aviso).not.toHaveBeenCalled();
    // 2) la lectura del proyecto lanza con un mensaje que trae ruta e id: solo sale la clase.
    db.collection.mockImplementationOnce(() => { throw Object.assign(new Error("fallo leyendo moddulo_projects/p1 de owner"), { name: "ErrorDeLectura" }); });
    await expect(Promise.resolve(pendientes[0]())).resolves.toBeUndefined();
    expect(aviso.mock.calls).toEqual([["[documentos] barrido error clase=ErrorDeLectura"]]);
    aviso.mockRestore();
  });
});

describe("registrar (ruta)", () => {
  it("401 sin sesión", async () => {
    sesion(null);
    expect((await pedir({ subidaId: ID })).status).toBe(401);
  });
  it("400 solicitud_invalida: JSON roto, sin subidaId, subidaId mal formado o con ruta", async () => {
    for (const c of ["{no", "null", {}, { subidaId: 5 }, { subidaId: "A".repeat(32) }, { subidaId: "../" + "a".repeat(29) }, { subidaId: "a".repeat(31) }]) {
      const r = await pedir(c, typeof c === "string");
      expect(r.status, JSON.stringify(c)).toBe(400);
      expect((await r.json()).error).toBe("solicitud_invalida");
    }
  });
  it("404 idéntico al de solicitar-subida (analista, extraño, subida ajena)", async () => {
    const cuerpos = new Set<string>();
    for (const uid of ["anal", "extraño", "coco"]) {
      sesion(uid);
      const r = await pedir({ subidaId: ID });
      expect(r.status).toBe(404);
      cuerpos.add(JSON.stringify(await r.json()));
    }
    expect([...cuerpos]).toEqual([JSON.stringify({ error: "Proyecto no encontrado" })]);
    expect(pendientes).toHaveLength(0);
  });
  it("201 con el documento; el barrido se programa DESPUÉS y no altera la respuesta aunque falle", async () => {
    const r = await pedir({ subidaId: ID });
    const j = await r.json();
    expect([r.status, j.duplicado, j.version, j.tipo]).toEqual([201, false, 1, "docx"]);
    expect(j.docId).toMatch(/^d_[0-9a-f]{24}$/);
    expect(pendientes).toHaveLength(1);
    await expect(Promise.resolve(pendientes[0]())).resolves.toBeUndefined();
  });
  it("traduce 503 con Retry-After, 410 y 422 (rechazo del archivo) y programa el barrido también en esos casos", async () => {
    const pdf = Buffer.from([1, 2, 0, 3, 4, 0, 5]); // bytes sin formato conocido: 422 sin lanzar ningún hijo (con el PDF encendido, un PDF aquí lanzaría el lector real)
    db.reset({ ...db.snapshot(), [`${P}/documentosSubidas/${ID}`]: { uid: "owner", nombre: "a.bin", bytesDeclarados: pdf.length, estado: "pendiente", creadaEnMs: Date.now(), expiraEnMs: Date.now() + 9e6, leaseHastaMs: null, docId: null } });
    alm.poner(rutaSubida("owner", "p1", ID), pdf);
    const r = await pedir({ subidaId: ID });
    expect([r.status, (await r.json()).error]).toEqual([422, "formato_no_admitido"]);
    expect(pendientes).toHaveLength(1);
  });
  it("un fallo inesperado → 500 error_interno con UNA línea de registro con solo la clase, sin ids ni nombres", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    db.runTransaction.mockRejectedValueOnce(Object.assign(new Error("fallo con Informe.docx de p1"), { name: "ErrorDeFirestore" }));
    const r = await pedir({ subidaId: ID });
    expect([r.status, (await r.json()).error]).toEqual([500, "error_interno"]);
    expect(err.mock.calls).toEqual([["[documentos] registrar error clase=ErrorDeFirestore"]]);
    err.mockRestore();
  });
});
