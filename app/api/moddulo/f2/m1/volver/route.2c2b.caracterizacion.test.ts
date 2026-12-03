// 2c-2b — CARACTERIZACIÓN de «volver» sobre 7b1a6c0: evento completo (claves exactas del `detalle`), huella de la pregunta,
// respuestas y contadores al preguntar y al confirmar. El campo nuevo `detalle.volvioAVersion` se quita antes de comparar.
// Verde ANTES de tocar el código; no se edita después.
import { describe, expect, it, vi } from "vitest";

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
  getProject: vi.fn(async () => ({ id: "p1", collaborators: [{ uid: "u1", role: "owner" }] })),
}));

import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { eventosDe, versionesDe } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";
import { borradorDe, historiaExpress, historiaT22, P } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";
import { POST } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const req = (o: object) => new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", ...o }) }) as never;
const resta = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] - b[k]]));

const ESCENARIOS = [
  ["express aprobado sin borrador", () => historiaExpress(db)],
  ["express con borrador y reporte", () => historiaExpress(db, { draft: borradorDe(600), generacionHuella: "otra", dvs: { hei: {} } })],
  ["pestel", () => historiaT22(db)],
] as const;

describe.each(ESCENARIOS)("volver sin cambios: %s", (_nombre, sembrarEscenario) => {
  it("pregunta, confirmación, evento, contadores y versiones", async () => {
    await sembrarEscenario();
    const antesP = { ...db.contadores() };
    const rp = await POST(req({ versionId: "f2M1__000001" }));
    const pregunta = (await rp.json()) as { huella: string };
    const costoPregunta = resta(db.contadores(), antesP);
    const antesC = { ...db.contadores() };
    const rc = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: pregunta.huella }));
    const costoConfirmar = resta(db.contadores(), antesC);
    const evento = eventosDe(db, P).at(-1) as Record<string, unknown>;
    const { volvioAVersion: _v, ...detalle } = evento.detalle as Record<string, unknown>;
    expect({
      pregunta: { status: rp.status, cuerpo: pregunta },
      confirmacion: { status: rc.status, cuerpo: await rc.json() },
      costoPregunta,
      costoConfirmar,
      evento: { ...evento, detalle },
      clavesDetalle: Object.keys(detalle).sort(),
      versiones: versionesDe(db, P).map((v) => ({ id: v.id, claves: Object.keys(v).sort(), huella: v.huella })),
    }).toMatchSnapshot();
  });
});
