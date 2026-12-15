// app/api/moddulo/verificar-territorio-libre/route.caracterizacion.test.ts
// Ronda ABCD — caracterización de `POST /api/moddulo/verificar-territorio-libre`. Se escribió y quedó VERDE sobre la
// base c019000 (copia: eskemma-local/c4c-abcd/base/) y se INVIRTIÓ caso por caso al cambiar la ruta; cada prueba dice
// «antes … ahora …». Hoy: exige `autorizarIA === true` ANTES de Brave y del modelo, no aplica a México, y una falla ya no
// se ve como «sin datos». Brave y el modelo son dobles: ninguna llamada real.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sesion = vi.fn();
vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: (...a: unknown[]) => sesion(...a) }));
const buscarDetallado = vi.fn();
const construir = vi.fn();
vi.mock("@/lib/search/BraveSearchProvider", () => ({
  BraveSearchProvider: class {
    constructor(key: string) { construir(key); }
    buscarDetallado(...a: unknown[]) { return buscarDetallado(...a); }
  },
}));
const extraer = vi.fn();
vi.mock("@/lib/search/extractContextWithClaude", () => ({ extraerContextoDetallado: (...a: unknown[]) => extraer(...a) }));

import { POST } from "./route";

const NEGATIVO = { disponible: false, indicadores: [] };
const POSITIVO = { disponible: true, indicadores: [{ nombre: "n", valor: "Comuna de X, Región Y, Chile", fuente: "f", url: "https://u", fecha: null }] };
const llamar = (cuerpo: unknown) =>
  POST(new Request("http://local/x", { method: "POST", body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }) as never);
const AUTORIZADO = { autorizarIA: true };
let logs: string[];

beforeEach(() => {
  for (const f of [sesion, buscarDetallado, construir, extraer]) f.mockReset();
  sesion.mockResolvedValue({ uid: "u1" });
  buscarDetallado.mockResolvedValue({ ok: true, resultados: [{ title: "T", url: "https://a", snippet: "S", fecha: null }] });
  extraer.mockResolvedValue({ ok: true, resultado: POSITIVO });
  vi.stubEnv("BRAVE_SEARCH_API_KEY", "clave-de-prueba");
  logs = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { logs.push(a.join(" ")); });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("verificar-territorio-libre", () => {
  it("[igual] sin sesión: 401 y no busca", async () => {
    sesion.mockResolvedValue(null);
    expect((await llamar({ pais: "Chile", estado: "RM", ...AUTORIZADO })).status).toBe(401);
    expect(buscarDetallado).not.toHaveBeenCalled();
  });
  it("[igual] cuerpo que no es JSON, sin país o sin estado ni municipio: 400 y no busca", async () => {
    for (const c of ["no-json", {}, { pais: "Chile" }, { estado: "RM" }, { pais: " ", estado: "RM" }]) {
      expect((await llamar(c)).status).toBe(400);
    }
    expect(buscarDetallado).not.toHaveBeenCalled();
  });
  it("[nuevo] un texto de más de 200 caracteres: 400 entrada_demasiado_larga (nunca se recorta en silencio) y no busca", async () => {
    for (const c of [{ pais: "Chile", estado: "x".repeat(201) }, { pais: "Chile", municipio: "x".repeat(201) }, { pais: "x".repeat(201), estado: "RM" }]) {
      const r = await llamar({ ...c, ...AUTORIZADO });
      expect(r.status).toBe(400);
      expect((await r.json()).error).toBe("entrada_demasiado_larga");
    }
    expect((await llamar({ pais: "Chile", estado: "x".repeat(200), ...AUTORIZADO })).status).toBe(200);
  });
  it("[antes: con sesión y clave buscaba SIN pedir autorización → ahora: 409 requiere_autorizacion_ia, sin Brave ni modelo]", async () => {
    for (const a of [{}, { autorizarIA: false }, { autorizarIA: "true" }, { autorizarIA: 1 }]) {
      const r = await llamar({ pais: "Chile", estado: "RM", ...a });
      expect(r.status).toBe(409);
      expect((await r.json()).error).toBe("requiere_autorizacion_ia");
    }
    expect(construir).not.toHaveBeenCalled();
    expect(buscarDetallado).not.toHaveBeenCalled();
    expect(extraer).not.toHaveBeenCalled();
    expect(logs).toContain("[verificar-territorio-libre] autorizado=no");
  });
  it("[igual en lo que busca] con autorización busca 6 resultados con la misma consulta y extrae con el tipo geográfico", async () => {
    const r = await llamar({ pais: "Chile", estado: "Región Metropolitana", municipio: "Providencia", ...AUTORIZADO });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(POSITIVO);
    expect(construir).toHaveBeenCalledWith("clave-de-prueba");
    expect(buscarDetallado).toHaveBeenCalledWith("Providencia, Región Metropolitana, Chile, división administrativa", { count: 6 });
    expect(extraer).toHaveBeenCalledWith(expect.any(Array), "geographic");
  });
  it("[antes: sin clave de Brave → 200 negativo → ahora: 503 servicio_no_configurado, sin Brave ni modelo]", async () => {
    vi.stubEnv("BRAVE_SEARCH_API_KEY", "");
    const r = await llamar({ pais: "Chile", estado: "RM", ...AUTORIZADO });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBe("servicio_no_configurado");
    expect(construir).not.toHaveBeenCalled();
    expect(extraer).not.toHaveBeenCalled();
  });
  it("[antes: aceptaba «México» → ahora: 409 no_aplica con la MISMA definición de «es México» que usa HV112 (`isMexico`: «México»), y no pide ni consume nada]", async () => {
    for (const pais of ["México", " México "]) {
      const r = await llamar({ pais, estado: "Jalisco", ...AUTORIZADO });
      expect(r.status, pais).toBe(409);
      expect((await r.json()).error).toBe("no_aplica");
    }
    expect((await llamar({ pais: "México", estado: "Jalisco" })).status).toBe(409); // aun sin autorización: no aplica
    expect(buscarDetallado).not.toHaveBeenCalled();
  });
  it("[nuevo] «es México» es `isMexico` y nada más: otro país con nombre parecido sí se verifica (con autorización)", async () => {
    // El selector solo manda «México» con acento (lista fija de países); una variante escrita a mano por la API es, para
    // el sistema, otro país. Es el costo de tener una sola definición (la alternativa, normalizar, divergiría de HV112).
    expect((await llamar({ pais: "Mexico", estado: "Jalisco", ...AUTORIZADO })).status).toBe(200);
  });
  it("[antes: una extracción fallida se veía igual que «sin datos» (200 negativo) → ahora: 502 etapa modelo con su motivo en el registro]", async () => {
    extraer.mockResolvedValue({ ok: false, causa: "salida", motivo: "max_tokens" });
    const r = await llamar({ pais: "Chile", estado: "RM", ...AUTORIZADO });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "consulta_fallida", etapa: "modelo" });
    expect(logs).toContain("[verificar-territorio-libre] estado=consulta_fallida etapa=modelo motivo=max_tokens");
  });
  it("[nuevo] «sin datos» de verdad (el modelo respondió que no hay): 200 negativo y se registra sin_resultados", async () => {
    extraer.mockResolvedValue({ ok: true, resultado: NEGATIVO });
    const r = await llamar({ pais: "Chile", estado: "RM", ...AUTORIZADO });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(NEGATIVO);
    expect(logs).toContain("[verificar-territorio-libre] estado=sin_resultados");
  });
  it("[antes: Brave que fallaba → 200 negativo → ahora: 502 etapa busqueda, el modelo NO se llama y el registro lleva el motivo]", async () => {
    buscarDetallado.mockResolvedValue({ ok: false, causa: "http", status: 429 });
    const r = await llamar({ pais: "Chile", estado: "RM", ...AUTORIZADO });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "consulta_fallida", etapa: "busqueda" });
    expect(extraer).not.toHaveBeenCalled();
    expect(logs).toContain("[verificar-territorio-libre] estado=consulta_fallida etapa=busqueda motivo=http_429");
  });
  it("[antes: si algo lanzaba → 200 negativo → ahora: 502 etapa desconocida]; el registro no lleva el territorio ni la clave", async () => {
    buscarDetallado.mockRejectedValue(new Error("red"));
    const r = await llamar({ pais: "Chile", estado: "Región Secreta", ...AUTORIZADO });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "consulta_fallida", etapa: "desconocida" });
    const todo = logs.join("\n");
    expect(todo).not.toContain("Secreta");
    expect(todo).not.toContain("clave-de-prueba");
  });
});
