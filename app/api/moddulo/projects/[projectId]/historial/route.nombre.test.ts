// h-v120 — la ruta le pasa al lector SOLO el userName de la sesión de quien pregunta; no lo registra ni lo devuelve en ningún otro campo.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});
import { Timestamp } from "firebase-admin/firestore";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { mockSessionPayload } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { GET } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const P = "moddulo_projects/p1";
const pedir = () => GET(new Request("http://local/api/moddulo/projects/p1/historial?fase=exploracion") as never, { params: Promise.resolve({ projectId: "p1" }) });

beforeEach(() => {
  db.reset({
    [P]: { name: "P", collaborators: [{ uid: "yo", role: "owner" }, { uid: "otra", role: "co-consultant" }], phases: { exploracion: { revision: { n: 2, huella: "h", por: "yo", en: Timestamp.now() } } } },
    [`${P}/revisiones/exploracion_000002`]: { fase: "exploracion", ambito: "moddulo", n: 2, artefactos: {} },
    [`${P}/eventos/e1`]: { tipo: "ajuste_manual", fase: "exploracion", ambito: "moddulo", artefactos: [], revisionN: 1, versionIds: {}, por: "yo", en: Timestamp.now() },
    [`${P}/eventos/e2`]: { tipo: "ajuste_manual", fase: "exploracion", ambito: "moddulo", artefactos: [], revisionN: 2, versionIds: {}, por: "otra", en: Timestamp.now() },
  });
});

describe("GET historial + userName de la sesión", () => {
  it("la fila propia lleva el nombre de la sesión; la ajena, no", async () => {
    vi.mocked(getSessionFromRequest).mockResolvedValue({ ...mockSessionPayload({ uid: "yo" }), userName: "ana" });
    const c = await (await pedir()).json();
    expect(c.filas.map((f: { quien: string }) => f.quien)).toEqual(["Autor sin nombre registrado", "ana"]);
  });
  it("sesión sin userName → texto neutro, jamás «Tú»", async () => {
    vi.mocked(getSessionFromRequest).mockResolvedValue(mockSessionPayload({ uid: "yo" }));
    const c = await (await pedir()).json();
    expect(c.filas[1].quien).toBe("Cuenta sin nombre de usuario");
    expect(JSON.stringify(c)).not.toContain("Tú");
  });
  it("el nombre de la sesión de OTRA persona no aparece en lo que ve quien pregunta", async () => {
    vi.mocked(getSessionFromRequest).mockResolvedValue({ ...mockSessionPayload({ uid: "otra" }), userName: "secreto-de-otra" });
    const c = await (await pedir()).json();
    // quien pregunta es «otra»: su propio nombre solo en su fila (la 1 en orden descendente: e2); «yo» sale sin nombre
    expect(c.filas.map((f: { quien: string }) => f.quien)).toEqual(["secreto-de-otra", "Autor sin nombre registrado"]);
    expect(JSON.stringify(c).match(/secreto-de-otra/g)).toHaveLength(1);
  });
});
