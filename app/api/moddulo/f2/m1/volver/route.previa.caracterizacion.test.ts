// 2c-2a — CARACTERIZACIÓN de «volver» contra una PREVIA real (la `f2M1__000001` que crean las rutas reales al registrar
// por primera vez): permitida, `sin_vinculo` tras desvincular y `version_no_restaurable`. Verde sobre e7ae34f; no se edita.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn(async () => ({ uid: "u1" })) }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});
vi.mock("firebase-admin/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase-admin/firestore")>()),
  FieldValue: { delete: () => "__DELETE__", serverTimestamp: () => "TS" },
}));
vi.mock("@/lib/moddulo/project", () => ({
  getProject: vi.fn(async () => {
    const { adminDb } = await import("@/lib/firebase-admin");
    const d = (adminDb as unknown as { snapshot: () => Record<string, object> }).snapshot()["moddulo_projects/p1"];
    return { ...d, id: "p1", collaborators: [{ uid: "u1", role: "owner" }] };
  }),
}));

import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { docProyectoM1, huellaDe, mapaM1 } from "@/lib/moddulo/__tests__/fixtures/m1Siembra";
import { docProyectoT22 } from "@/lib/moddulo/__tests__/fixtures/m1SiembraT22";
import { borradorDe, P, sembrar } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";
import { consolidarF2, versionesDe } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";
import { POST as aprobar } from "@/app/api/moddulo/f2/m1-approve/route";
import { POST as desvincular } from "@/app/api/moddulo/f2/unlink-pestel/route";
import { POST as volver } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const req = (o: object) => new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", ...o }) }) as never;
const v1 = () => versionesDe(db, P).find((v) => v.id === "f2M1__000001") as unknown as Record<string, unknown>;
async function desvincularConfirmando() {
  const r = await desvincular(req({}));
  const b = (await r.json()) as { huella: string };
  expect((await desvincular(req({ confirmar: true, huella: b.huella }))).status).toBe(200);
  consolidarF2(db, P);
}
async function preguntar() {
  const r = await volver(req({ versionId: "f2M1__000001" }));
  return { status: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("volver a la previa real", () => {
  it("permitida (express tras aprobar): pregunta y confirmación", async () => {
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t" } }));
    expect((await aprobar(req({ huellaVista: huellaDe(mapaM1()) }))).status).toBe(200);
    consolidarF2(db, P);
    expect(v1()).toMatchObject({ tipoCambio: "previo_sin_historial", por: null, en: null });
    const p = await preguntar();
    expect(p.status).toBe(409);
    expect(p.cuerpo.error).toBe("reemplazo_requiere_confirmacion");
    expect(Object.keys(p.cuerpo).sort()).toEqual(["copiaMotores", "error", "hayImpactoF3", "huella", "lineas"]);
    const r = await volver(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: p.cuerpo.huella }));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, versionNueva: { n: 3 }, motoresRecuperados: false, copiaMotores: null });
  });
  it("previa de PESTEL tras desvincular → 409 sin_vinculo", async () => {
    sembrar(db, docProyectoT22({}));
    await desvincularConfirmando();
    expect(v1().tipoCambio).toBe("previo_sin_historial");
    expect(await preguntar()).toEqual({ status: 409, cuerpo: { error: "sin_vinculo" } });
  });
  it("previa sin análisis (restos de motores) → 409 version_no_restaurable", async () => {
    sembrar(db, docProyectoT22({ sinPayload: true, sinAprobacion: true, draftDVS: borradorDe(500) }));
    await desvincularConfirmando();
    expect(await preguntar()).toEqual({ status: 409, cuerpo: { error: "version_no_restaurable" } });
  });
});
