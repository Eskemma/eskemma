// Ronda ABCD (H-V130) — internal/web-context está retirada: el secreto se comprueba PRIMERO como siempre (401 sin
// escribir nada) y solo con el secreto válido responde 410 y cuenta en retiros_rutas/internal-web-context. La ruta no
// llama a Brave ni al modelo ni lee el cuerpo. (Antes no tenía pruebas: lo que cambia es el 200/400 de siempre → 410.)
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pendientes: Array<() => Promise<void> | void> = [];
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => Promise<void> | void) => { pendientes.push(fn); },
}));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { increment: (n: number) => ({ __inc: n }), serverTimestamp: () => "TS" },
}));
const tocados: string[] = [];
const set = vi.fn(async (_c: Record<string, unknown>, _o: { merge: boolean }) => {});
vi.mock("@/lib/firebase-admin", () => ({
  adminDb: { collection: (c: string) => ({ doc: (d: string) => { tocados.push(`${c}/${d}`); return { set }; } }) },
}));

let POST: typeof import("./route").POST;
const correr = async () => { while (pendientes.length) await pendientes.shift()!(); };
function req(secreto?: string) {
  const r = new Request("http://local/x", { method: "POST", headers: secreto ? { "x-internal-secret": secreto } : {}, body: "{}" }) as never as {
    json: () => never; text: () => never;
  };
  const bomba = () => { throw new Error("la ruta leyó el cuerpo"); };
  r.json = bomba; r.text = bomba;
  return r as never;
}

let epoca = 0;
beforeEach(async () => {
  vi.resetModules();
  ({ POST } = await import("./route"));
  epoca += 1;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.now() + 10_000_000 * epoca));
  vi.clearAllMocks();
  pendientes.length = 0;
  tocados.length = 0;
  vi.stubEnv("INTERNAL_API_SECRET", "secreto-de-prueba");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("internal/web-context retirada", () => {
  it("sin secreto o con secreto equivocado: 401, NO se escribe nada y no se agenda nada", async () => {
    for (const h of [undefined, "otro"]) {
      const r = await POST(req(h));
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: "No autorizado" });
    }
    await correr();
    expect(tocados).toEqual([]);
    expect(set).not.toHaveBeenCalled();
  });
  it("si INTERNAL_API_SECRET no está definida, ningún secreto abre la ruta (siempre 401)", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "");
    expect((await POST(req("cualquiera"))).status).toBe(401);
    await correr();
    expect(set).not.toHaveBeenCalled();
  });
  it("con el secreto válido: 410 con el código estable, sin leer el cuerpo", async () => {
    const r = await POST(req("secreto-de-prueba"));
    expect(r.status).toBe(410);
    const j = await r.json();
    expect(j.error).toBe("ruta_retirada");
    expect(j.mensaje).toContain("Esta ruta interna fue retirada");
  });
  it("cuenta SOLO tras el 410 y solo total y fecha (sin sinSesion, uid, IP ni secreto)", async () => {
    await POST(req("secreto-de-prueba"));
    expect(set).not.toHaveBeenCalled(); // la respuesta no espera a Firestore
    await correr();
    expect(tocados).toEqual(["retiros_rutas/internal-web-context"]);
    expect(set).toHaveBeenCalledTimes(1);
    const [campos, opciones] = set.mock.calls[0];
    expect(campos).toEqual({ total: { __inc: 1 }, ultimaLlamada: "TS" });
    expect(opciones).toEqual({ merge: true });
    expect(JSON.stringify(campos)).not.toContain("secreto");
  });
  it("el limitador: la 2.ª llamada dentro de la ventana se queda en memoria", async () => {
    await POST(req("secreto-de-prueba"));
    await POST(req("secreto-de-prueba"));
    await correr();
    expect(set).toHaveBeenCalledTimes(1);
  });
  it("si el contador falla, el 410 no cambia (y el aviso no lleva secretos)", async () => {
    set.mockRejectedValueOnce(new Error("firestore caído, secreto-de-prueba"));
    const r = await POST(req("secreto-de-prueba"));
    await correr();
    expect(r.status).toBe(410);
    const avisos = vi.mocked(console.warn).mock.calls.map((c) => c.join(" ")).join("\n");
    expect(avisos).toContain("[retiro-ruta][internal-web-context]");
    expect(avisos).not.toContain("secreto-de-prueba");
  });
  it("la ruta ya no importa Brave, el modelo ni el fetcher de contexto web", () => {
    const fuente = fs.readFileSync(path.join(__dirname, "route.ts"), "utf8");
    expect(fuente).not.toMatch(/webContextFetcher|BraveSearchProvider|extractContextWithClaude|@\/lib\/ai\/claude/);
  });
});
