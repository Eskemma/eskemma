// lib/moddulo/contextoWebProyecto.test.ts
// H-V112 — fija contra la función REAL (`getProjectParaPrellenado`, contrato del Paso 4b) lo que la ruta web-context
// necesita de ella: colaboración, `type`, `territorio` y CERO escrituras (sin `lastAccessedAt`). Si 4b cambia alguno de
// esos cuatro puntos, esta prueba rompe aquí y no en producción.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});
vi.mock("firebase-admin/firestore", () => ({ FieldValue: { serverTimestamp: () => "TS", delete: () => "DEL" } }));

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { leerProyectoParaContextoWeb } from "./contextoWebProyecto";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const CO = { nivel: "estatal", nombre: "C4C Prueba Antioquia", pais: "Colombia", estado: "C4C Prueba Antioquia" };
const doc = (extra: Record<string, unknown> = {}) => ({
  name: "P", type: "electoral", color: "#000", territorio: CO, userId: "duenio",
  collaborators: [{ uid: "duenio", role: "owner" }, { uid: "colab", role: "analyst" }],
  xpcto: { secreto: "no debe salir" }, ...extra,
});

beforeEach(() => db.reset({ "moddulo_projects/p1": doc() }));

describe("leerProyectoParaContextoWeb (sobre getProjectParaPrellenado real)", () => {
  it("colaborador (dueño o no): devuelve SOLO type y territorio", async () => {
    expect(await leerProyectoParaContextoWeb("p1", "duenio")).toEqual({ type: "electoral", territorio: CO });
    expect(await leerProyectoParaContextoWeb("p1", "colab")).toEqual({ type: "electoral", territorio: CO });
  });
  it("sin territorio: territorio null", async () => {
    db.reset({ "moddulo_projects/p1": doc({ territorio: undefined }) });
    expect(await leerProyectoParaContextoWeb("p1", "duenio")).toEqual({ type: "electoral", territorio: null });
  });
  it("null si no colabora, si no existe o si está en la papelera (la ruta responde el mismo 404)", async () => {
    expect(await leerProyectoParaContextoWeb("p1", "ajeno")).toBeNull();
    expect(await leerProyectoParaContextoWeb("nada", "duenio")).toBeNull();
    db.reset({ "moddulo_projects/p1": doc({ deletedAt: "2026-12-01" }) });
    expect(await leerProyectoParaContextoWeb("p1", "duenio")).toBeNull();
  });
  it("1 lectura y 0 escrituras (no escribe lastAccessedAt, a diferencia de getProject)", async () => {
    await leerProyectoParaContextoWeb("p1", "duenio");
    expect(db.contadores()).toEqual({ lecturas: 1, escrituras: 0, borrados: 0 });
    expect(db.updates()).toHaveLength(0);
  });
  it("la ruta usa este envoltorio y nunca getProject (que escribe lastAccessedAt)", () => {
    const ruta = readFileSync(join(__dirname, "..", "..", "app", "api", "moddulo", "f2", "web-context", "route.ts"), "utf8");
    expect(ruta).toMatch(/leerProyectoParaContextoWeb\(projectId, session\.uid\)/);
    expect(ruta).not.toMatch(/getProject\b|getProjectParaPrellenado/);
  });
});
