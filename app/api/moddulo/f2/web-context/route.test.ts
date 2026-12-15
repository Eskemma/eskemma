// app/api/moddulo/f2/web-context/route.test.ts
// H-V112 — el contrato nuevo de la ruta: atada al proyecto, territorio del PROYECTO, solo «electoral», lectura de caché
// gratuita y búsqueda pagada solo con `autorizarIA === true`. Brave, el modelo y la caché son dobles: ninguna llamada real.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/moddulo/contextoWebProyecto", () => ({ leerProyectoParaContextoWeb: vi.fn() }));
vi.mock("@/lib/search/webContextFetcher", () => ({
  leerContextoWebEnCache: vi.fn(),
  buscarContextoElectoralWeb: vi.fn(),
}));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { leerProyectoParaContextoWeb } from "@/lib/moddulo/contextoWebProyecto";
import { buscarContextoElectoralWeb, leerContextoWebEnCache } from "@/lib/search/webContextFetcher";
import { MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION } from "@/lib/moddulo/textosAutorizacionIA";
import { POST } from "./route";

const CO = { nivel: "estatal", nombre: "C4C Prueba Antioquia", pais: "Colombia", estado: "C4C Prueba Antioquia" };
const MX = { nivel: "estatal", nombre: "Jalisco", pais: "México", estado: "Jalisco" };
const POS = { disponible: true, indicadores: [{ nombre: "n", valor: "v", fuente: "f", url: "u", fecha: null }] };
const pedir = (body: Record<string, unknown>) =>
  POST(new Request("http://local/api/moddulo/f2/web-context", { method: "POST", body: JSON.stringify(body) }) as never);
const cache = (extra: Record<string, unknown> = {}) => pedir({ projectId: "p1", tipo: "electoral", modo: "cache", ...extra });
const buscar = (extra: Record<string, unknown> = {}) => pedir({ projectId: "p1", tipo: "electoral", modo: "buscar", ...extra });
let logs: string[];

beforeEach(() => {
  vi.clearAllMocks();
  logs = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { logs.push(a.join(" ")); });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
  vi.mocked(leerProyectoParaContextoWeb).mockResolvedValue({ type: "electoral", territorio: CO } as never);
});

describe("orden y validación", () => {
  it("401 sin sesión, sin leer nada", async () => {
    vi.mocked(getSessionFromRequest).mockResolvedValue(null as never);
    expect((await cache()).status).toBe(401);
    expect(leerProyectoParaContextoWeb).not.toHaveBeenCalled();
  });
  it.each([
    ["sin projectId", { tipo: "electoral", modo: "cache" }],
    ["projectId vacío", { projectId: " ", tipo: "electoral", modo: "cache" }],
    ["projectId con «/»", { projectId: "a/b", tipo: "electoral", modo: "cache" }],
    ["projectId no texto", { projectId: 7, tipo: "electoral", modo: "cache" }],
    ["tipo economic", { projectId: "p1", tipo: "economic", modo: "cache" }],
    ["sin modo", { projectId: "p1", tipo: "electoral" }],
    ["modo desconocido", { projectId: "p1", tipo: "electoral", modo: "todo" }],
  ])("400 parametro_invalido: %s (sin leer el proyecto)", async (_n, body) => {
    const r = await pedir(body);
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "parametro_invalido" });
    expect(leerProyectoParaContextoWeb).not.toHaveBeenCalled();
  });
  it("404 idéntico si el proyecto no existe, es ajeno o está en la papelera (el envoltorio devuelve null en los tres)", async () => {
    vi.mocked(leerProyectoParaContextoWeb).mockResolvedValue(null);
    const r = await buscar({ autorizarIA: true });
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: "Proyecto no encontrado" });
    expect(leerProyectoParaContextoWeb).toHaveBeenCalledWith("p1", "u1");
    expect(buscarContextoElectoralWeb).not.toHaveBeenCalled();
  });
  it.each([
    ["proyecto de México", { type: "electoral", territorio: MX }],
    ["sin territorio", { type: "electoral", territorio: null }],
    ["tipo ciudadano", { type: "ciudadano", territorio: CO }],
  ])("409 no_aplica: %s, sin caché ni búsqueda", async (_n, proyecto) => {
    vi.mocked(leerProyectoParaContextoWeb).mockResolvedValue(proyecto as never);
    for (const r of [await cache(), await buscar({ autorizarIA: true })]) {
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ error: "no_aplica" });
    }
    expect(leerContextoWebEnCache).not.toHaveBeenCalled();
    expect(buscarContextoElectoralWeb).not.toHaveBeenCalled();
  });
  it.each(["electoral", "gubernamental", "legislativo"])("aplica al tipo %s fuera de México", async (type) => {
    vi.mocked(leerProyectoParaContextoWeb).mockResolvedValue({ type, territorio: CO } as never);
    vi.mocked(leerContextoWebEnCache).mockResolvedValue(null);
    expect((await cache()).status).toBe(200);
  });
});

describe("el territorio es el del PROYECTO (H-V128)", () => {
  it("un territorio en el cuerpo se ignora: la caché y la búsqueda usan el del proyecto", async () => {
    vi.mocked(leerContextoWebEnCache).mockResolvedValue(null);
    vi.mocked(buscarContextoElectoralWeb).mockResolvedValue({ estado: "sin_resultados" });
    await cache({ territorio: MX });
    await buscar({ autorizarIA: true, territorio: MX });
    expect(leerContextoWebEnCache).toHaveBeenCalledWith("electoral", CO);
    expect(buscarContextoElectoralWeb).toHaveBeenCalledWith(CO);
  });
});

describe("modo cache: gratis, nunca busca", () => {
  it("con caché: 200 en_cache con el resultado", async () => {
    vi.mocked(leerContextoWebEnCache).mockResolvedValue(POS);
    const r = await cache();
    expect(await r.json()).toEqual({ estado: "en_cache", resultado: POS });
    expect(buscarContextoElectoralWeb).not.toHaveBeenCalled();
    expect(logs).toContain("[web-context f2] modo=cache estado=en_cache projectId=p1");
  });
  it("sin caché: 200 sin_consultar", async () => {
    vi.mocked(leerContextoWebEnCache).mockResolvedValue(null);
    expect(await (await cache()).json()).toEqual({ estado: "sin_consultar" });
    expect(buscarContextoElectoralWeb).not.toHaveBeenCalled();
    expect(logs).toContain("[web-context f2] modo=cache estado=sin_consultar projectId=p1");
  });
  it("con autorizarIA: true sigue siendo solo lectura (el modo manda)", async () => {
    vi.mocked(leerContextoWebEnCache).mockResolvedValue(null);
    await cache({ autorizarIA: true });
    expect(buscarContextoElectoralWeb).not.toHaveBeenCalled();
  });
  it("fallo de lectura: 200 no_se_pudo_leer", async () => {
    vi.mocked(leerContextoWebEnCache).mockRejectedValue(new Error("x"));
    expect(await (await cache()).json()).toEqual({ estado: "no_se_pudo_leer" });
    expect(logs).toContain("[web-context f2] modo=cache estado=no_se_pudo_leer projectId=p1");
  });
});

describe("modo buscar: solo con autorizarIA === true", () => {
  it.each([
    ["ausente", {}],
    ["false", { autorizarIA: false }],
    ["el texto «true»", { autorizarIA: "true" }],
    ["el número 1", { autorizarIA: 1 }],
  ])("sin autorización (%s): 409 requiere_autorizacion_ia ANTES de la caché, Brave y el modelo", async (_n, extra) => {
    const r = await buscar(extra);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "requiere_autorizacion_ia", mensaje: MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION.contexto_electoral_web });
    expect(buscarContextoElectoralWeb).not.toHaveBeenCalled();
    expect(leerContextoWebEnCache).not.toHaveBeenCalled();
    expect(logs).toContain("[web-context f2] modo=buscar autorizado=no projectId=p1");
  });
  it("encontrado: 200 con el resultado", async () => {
    vi.mocked(buscarContextoElectoralWeb).mockResolvedValue({ estado: "encontrado", resultado: POS, desdeCache: false });
    const r = await buscar({ autorizarIA: true });
    expect(await r.json()).toEqual({ estado: "encontrado", resultado: POS, desdeCache: false });
    expect(logs).toContain("[web-context f2] modo=buscar estado=encontrado projectId=p1");
  });
  it("sin resultados: 200 sin_resultados (distinto de no se pudo consultar)", async () => {
    vi.mocked(buscarContextoElectoralWeb).mockResolvedValue({ estado: "sin_resultados" });
    const r = await buscar({ autorizarIA: true });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ estado: "sin_resultados" });
  });
  it("sin clave de Brave: 503 servicio_no_configurado", async () => {
    vi.mocked(buscarContextoElectoralWeb).mockResolvedValue({ estado: "no_configurado" });
    const r = await buscar({ autorizarIA: true });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBe("servicio_no_configurado");
    expect(logs).toContain("[web-context f2] modo=buscar estado=servicio_no_configurado projectId=p1");
  });
  it("fallo de Brave o del modelo: 502 consulta_fallida con su etapa", async () => {
    vi.mocked(buscarContextoElectoralWeb).mockResolvedValueOnce({ estado: "fallo_busqueda", causa: "http", status: 429, motivo: "http_429" });
    const a = await buscar({ autorizarIA: true });
    expect(a.status).toBe(502);
    expect(await a.json()).toEqual({ error: "consulta_fallida", etapa: "busqueda" });
    vi.mocked(buscarContextoElectoralWeb).mockResolvedValueOnce({ estado: "fallo_modelo", causa: "salida", motivo: "max_tokens" });
    const b = await buscar({ autorizarIA: true });
    expect(await b.json()).toEqual({ error: "consulta_fallida", etapa: "modelo" });
  });
  it("el registro de la consulta fallida lleva etapa y motivo (y nada más: sin territorio, secretos ni resultados)", async () => {
    vi.mocked(buscarContextoElectoralWeb).mockResolvedValueOnce({ estado: "fallo_busqueda", causa: "http", status: 429, motivo: "http_429" });
    await buscar({ autorizarIA: true });
    vi.mocked(buscarContextoElectoralWeb).mockResolvedValueOnce({ estado: "fallo_modelo", causa: "salida", motivo: "max_tokens" });
    await buscar({ autorizarIA: true });
    vi.mocked(buscarContextoElectoralWeb).mockRejectedValueOnce(new Error("boom con territorio Antioquia"));
    await buscar({ autorizarIA: true });
    expect(logs).toContain("[web-context f2] modo=buscar estado=consulta_fallida etapa=busqueda motivo=http_429 projectId=p1");
    expect(logs).toContain("[web-context f2] modo=buscar estado=consulta_fallida etapa=modelo motivo=max_tokens projectId=p1");
    expect(logs).toContain("[web-context f2] modo=buscar estado=consulta_fallida etapa=desconocida motivo=excepcion projectId=p1");
  });
  it("los registros no llevan uid ni territorio", async () => {
    vi.mocked(buscarContextoElectoralWeb).mockResolvedValue({ estado: "sin_resultados" });
    vi.mocked(leerContextoWebEnCache).mockResolvedValue(null);
    await cache();
    await buscar();
    await buscar({ autorizarIA: true });
    for (const l of logs) {
      expect(l).not.toMatch(/u1|Antioquia|Colombia/);
    }
  });
});
