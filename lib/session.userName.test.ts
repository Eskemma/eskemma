// h-v120 — `getSession` entrega `userName` SANEADO, de la misma lectura de `users/{uid}` (0 lecturas extra), y omite la clave si no hay.
import { beforeEach, describe, expect, it, vi } from "vitest";

const verify = vi.fn();
const lecturas = vi.fn();
const datos: { value: Record<string, unknown> | undefined } = { value: undefined };
vi.mock("@/lib/firebase-admin", () => ({
  adminAuth: { verifySessionCookie: (...a: unknown[]) => verify(...a) },
  adminDb: { collection: (c: string) => ({ doc: (id: string) => ({ get: async () => { lecturas(c, id); return { data: () => datos.value }; } }) }) },
}));
import { getSession } from "./session";

beforeEach(() => {
  verify.mockReset();
  lecturas.mockReset();
  verify.mockResolvedValue({ uid: "u1", email: "ana@dominio.mx", email_verified: true, iat: 1, exp: 2 });
});

describe("getSession + userName", () => {
  it("con userName: lo trae saneado y sigue leyendo UN solo documento", async () => {
    datos.value = { role: "user", userName: "  Ana <b>Ruiz</b>\n" };
    const { session } = await getSession("c");
    expect(session?.userName).toBe("Ana bRuiz/b");
    expect(lecturas).toHaveBeenCalledTimes(1);
  });
  it("sin userName, vacío, solo espacios o no-texto: la clave NO existe (nunca el prefijo del correo)", async () => {
    for (const userName of [undefined, "", "   ", 42, null, "\u200B"]) {
      datos.value = { role: "user", userName };
      const { session } = await getSession("c");
      expect(session).not.toHaveProperty("userName");
    }
  });
  it("sin documento de usuario: sin userName", async () => {
    datos.value = undefined;
    expect((await getSession("c")).session).not.toHaveProperty("userName");
  });
  it("un nombre larguísimo llega acotado", async () => {
    datos.value = { userName: "n".repeat(1000) };
    expect([...(await getSession("c")).session!.userName!].length).toBe(40);
  });
  it("dos personas con el MISMO userName: cada sesión trae el suyo y el uid sigue siendo el identificador", async () => {
    datos.value = { userName: "ana" };
    verify.mockResolvedValueOnce({ uid: "A", email: "", email_verified: false, iat: 1, exp: 2 }).mockResolvedValueOnce({ uid: "B", email: "", email_verified: false, iat: 1, exp: 2 });
    const a = (await getSession("c1")).session!;
    const b = (await getSession("c2")).session!;
    expect([a.userName, b.userName]).toEqual(["ana", "ana"]);
    expect(a.uid).not.toBe(b.uid);
  });
  it("una cookie inválida sigue dando { session: null } (sin nombre, sin lanzar)", async () => {
    verify.mockRejectedValue(new Error("revocada"));
    expect(await getSession("mala")).toEqual({ session: null });
  });
});
