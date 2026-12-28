// h-v120 — caracterización de `getSession` ANTES de agregarle `userName` (la usan todas las rutas y `proxy.ts`). Verde contra el
// comportamiento anterior; las pruebas de `userName` van en `session.userName.test.ts`.
import { beforeEach, describe, expect, it, vi } from "vitest";

const verify = vi.fn();
const lecturas = vi.fn();
vi.mock("@/lib/firebase-admin", () => ({
  adminAuth: { verifySessionCookie: (...a: unknown[]) => verify(...a) },
  adminDb: { collection: (c: string) => ({ doc: (id: string) => ({ get: async () => { lecturas(c, id); return { data: () => datos.value }; } }) }) },
}));
const datos: { value: Record<string, unknown> | undefined } = { value: undefined };

import { getSession } from "./session";

const decodificada = { uid: "u1", email: "a@b.c", email_verified: true, iat: 10, exp: 20 };

describe("getSession — lo que devuelve hoy", () => {
  beforeEach(() => {
    verify.mockReset();
    lecturas.mockReset();
    verify.mockResolvedValue(decodificada);
  });
  it("con documento de usuario: uid, email, rol, plan, estado, emailVerified, iat y exp (y nada más)", async () => {
    datos.value = { role: "premium", subscriptionPlan: "premium", subscriptionStatus: "active", userName: "ana", name: "Ana", email: "x@y.z" };
    const { session } = await getSession("cookie");
    // h-v120 (edición declarada): antes del cambio este caso fijaba que NO había `userName` aunque el documento lo trae.
    expect(session).toEqual({ uid: "u1", email: "a@b.c", emailVerified: true, role: "premium", subscriptionPlan: "premium", subscriptionStatus: "active", userName: "ana", iat: 10, exp: 20 });
    expect(Object.keys(session!).sort()).toEqual(["email", "emailVerified", "exp", "iat", "role", "subscriptionPlan", "subscriptionStatus", "uid", "userName"]);
  });
  it("sin documento de usuario: rol «visitor» y plan/estado null", async () => {
    datos.value = undefined;
    const { session } = await getSession("cookie");
    expect(session).toMatchObject({ role: "visitor", subscriptionPlan: null, subscriptionStatus: null });
  });
  it("comprueba revocación y lee UN solo documento (users/{uid})", async () => {
    datos.value = {};
    await getSession("cookie");
    expect(verify).toHaveBeenCalledWith("cookie", true);
    expect(lecturas).toHaveBeenCalledTimes(1);
    expect(lecturas).toHaveBeenCalledWith("users", "u1");
  });
  it("cookie inválida o revocada → { session: null } sin lanzar ni leer Firestore", async () => {
    verify.mockRejectedValue(new Error("expired"));
    expect(await getSession("mala")).toEqual({ session: null });
    expect(lecturas).not.toHaveBeenCalled();
  });
});
