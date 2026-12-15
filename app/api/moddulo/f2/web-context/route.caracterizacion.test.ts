// app/api/moddulo/f2/web-context/route.caracterizacion.test.ts
// H-V112 — caracterización de la ruta. Se escribió y quedó VERDE sobre la base d4a6357 describiendo el comportamiento
// VIEJO (sin proyecto, territorio del cuerpo, economic/legal aceptados, todo error → 200 {disponible:false}). El corte
// la INVIERTE, caso por caso (declarado en CLAUDE.md, «H-V112»); cada `it` dice qué afirmaba antes.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/moddulo/contextoWebProyecto", () => ({ leerProyectoParaContextoWeb: vi.fn() }));
vi.mock("@/lib/search/webContextFetcher", () => ({
  fetchWebEconomicContext: vi.fn(),
  fetchWebLegalContext: vi.fn(),
  fetchWebElectoralContext: vi.fn(),
  leerContextoWebEnCache: vi.fn(),
  buscarContextoElectoralWeb: vi.fn(),
}));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { leerProyectoParaContextoWeb } from "@/lib/moddulo/contextoWebProyecto";
import {
  buscarContextoElectoralWeb,
  fetchWebEconomicContext,
  fetchWebElectoralContext,
  fetchWebLegalContext,
  leerContextoWebEnCache,
} from "@/lib/search/webContextFetcher";
import { POST } from "./route";

const T = { nivel: "estatal", nombre: "X", pais: "Colombia", estado: "Antioquia" };
const pedir = (body: unknown) =>
  POST(new Request("http://local/api/moddulo/f2/web-context", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }) as never);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
  vi.mocked(leerProyectoParaContextoWeb).mockResolvedValue({ type: "electoral", territorio: T } as never);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

const ningunaLlamadaDePago = () => {
  expect(fetchWebElectoralContext).not.toHaveBeenCalled();
  expect(fetchWebEconomicContext).not.toHaveBeenCalled();
  expect(fetchWebLegalContext).not.toHaveBeenCalled();
  expect(buscarContextoElectoralWeb).not.toHaveBeenCalled();
};

describe("POST /api/moddulo/f2/web-context (caracterización, invertida por H-V112)", () => {
  it("401 sin sesión (SIN CAMBIO)", async () => {
    vi.mocked(getSessionFromRequest).mockResolvedValue(null as never);
    expect((await pedir({ projectId: "p1", tipo: "electoral", modo: "cache" })).status).toBe(401);
  });
  it("400 con JSON inválido, sin proyecto o con tipo desconocido (antes: también 400, pero sin exigir proyecto)", async () => {
    expect((await pedir("{roto")).status).toBe(400);
    expect((await pedir({ tipo: "electoral", modo: "cache" })).status).toBe(400);
    expect((await pedir({ projectId: "p1", tipo: "otro", modo: "cache" })).status).toBe(400);
    ningunaLlamadaDePago();
  });
  it("antes: usaba el territorio del CUERPO sin proyecto (200). Ahora ese cuerpo —el de una pestaña vieja— es 400 y no lee nada", async () => {
    const r = await pedir({ tipo: "electoral", territorio: T });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "parametro_invalido" });
    expect(leerProyectoParaContextoWeb).not.toHaveBeenCalled();
    ningunaLlamadaDePago();
  });
  it("antes: aceptaba economic y legal (200). Ahora solo electoral: 400", async () => {
    expect((await pedir({ projectId: "p1", tipo: "economic", modo: "buscar", autorizarIA: true })).status).toBe(400);
    expect((await pedir({ projectId: "p1", tipo: "legal", modo: "buscar", autorizarIA: true })).status).toBe(400);
    ningunaLlamadaDePago();
  });
  it("antes: todo error era 200 {disponible:false}. Ahora un fallo de lectura de caché es 200 {estado:no_se_pudo_leer} y uno de búsqueda, 502", async () => {
    vi.mocked(leerContextoWebEnCache).mockRejectedValue(new Error("firestore"));
    const r = await pedir({ projectId: "p1", tipo: "electoral", modo: "cache" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ estado: "no_se_pudo_leer" });
    vi.mocked(buscarContextoElectoralWeb).mockRejectedValue(new Error("x"));
    const b = await pedir({ projectId: "p1", tipo: "electoral", modo: "buscar", autorizarIA: true });
    expect(b.status).toBe(502);
    expect((await b.json()).error).toBe("consulta_fallida");
  });
});
