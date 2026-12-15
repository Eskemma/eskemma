// app/api/moddulo/sugerir-territorio/route.caracterizacion.test.ts
// Ronda ABCD — caracterización de `POST /api/moddulo/sugerir-territorio`. Se escribió y quedó VERDE sobre la base
// c019000 (copia: eskemma-local/c4c-abcd/base/) y se INVIRTIÓ caso por caso al cambiar la ruta; cada prueba dice
// «antes … ahora …». Hoy: exige `autorizarIA === true` ANTES del modelo, la entrada tiene tope (el servidor no recorta:
// responde 400) y una falla del modelo ya no se ve como «sin señal». El modelo es un doble: ninguna llamada real.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sesion = vi.fn();
vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: (...a: unknown[]) => sesion(...a) }));
const create = vi.fn();
vi.mock("@/lib/ai/claude", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, CLAUDE_MODEL: "modelo-de-prueba" }));

import { POST } from "./route";

const NINGUNA = { nivel: null, esPlural: false, confianza: "ninguna" };
const resp = (text: string) => ({ content: [{ type: "text", text }] });
const AUT = { autorizarIA: true };
const llamar = (cuerpo: unknown) =>
  POST(new Request("http://local/x", { method: "POST", body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }) as never);
let logs: string[];

beforeEach(() => {
  sesion.mockReset();
  create.mockReset();
  sesion.mockResolvedValue({ uid: "u1" });
  create.mockResolvedValue(resp('{"nivel":"estatal","esPlural":false,"confianza":"alta"}'));
  logs = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { logs.push(a.join(" ")); });
});

describe("sugerir-territorio", () => {
  it("[igual] sin sesión: 401 y no llama al modelo", async () => {
    sesion.mockResolvedValue(null);
    expect((await llamar({ nombre: "Campaña Jalisco", ...AUT })).status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });
  it("[igual] sin nombre ni descripción (o cuerpo inválido): 200 «ninguna» y NO llama al modelo (ni pide autorización)", async () => {
    for (const c of [{}, { nombre: " ", descripcion: " " }, "no-json", { ...AUT }]) {
      const r = await llamar(c);
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual(NINGUNA);
    }
    expect(create).not.toHaveBeenCalled();
  });
  it("[antes: con sesión y texto llamaba al modelo SIN pedir autorización → ahora: 409 requiere_autorizacion_ia, sin modelo]", async () => {
    for (const a of [{}, { autorizarIA: false }, { autorizarIA: "true" }, { autorizarIA: 1 }]) {
      const r = await llamar({ nombre: "Campaña Jalisco", ...a });
      expect(r.status).toBe(409);
      expect((await r.json()).error).toBe("requiere_autorizacion_ia");
    }
    expect(create).not.toHaveBeenCalled();
    expect(logs).toContain("[sugerir-territorio] autorizado=no");
  });
  it("[igual en lo que manda] con autorización llama una vez al modelo (max_tokens 200) con el texto y el tipo", async () => {
    const r = await llamar({ nombre: "Campaña Jalisco", descripcion: "Gubernatura", tipo: "electoral", ...AUT });
    expect(await r.json()).toEqual({ nivel: "estatal", esPlural: false, confianza: "alta" });
    expect(create).toHaveBeenCalledTimes(1);
    const p = create.mock.calls[0][0];
    expect(p.model).toBe("modelo-de-prueba");
    expect(p.max_tokens).toBe(200);
    expect(p.system).toMatch(/consultoría política mexicana/);
    expect(p.messages).toEqual([
      { role: "user", content: "Nombre del proyecto: Campaña Jalisco\nDescripción: Gubernatura\nTipo de proyecto: electoral (Conquista del poder — votos, registros, participación ciudadana)" },
    ]);
  });
  it("[igual] sin tipo válido no agrega el contexto de tipo; sin descripción dice «(sin descripción)»", async () => {
    await llamar({ nombre: "Algo", tipo: "inventado", ...AUT });
    expect(create.mock.calls[0][0].messages[0].content).toBe("Nombre del proyecto: Algo\nDescripción: (sin descripción)");
  });
  it("[antes: no había tope y una descripción de 5000 caracteres viajaba completa → ahora: 400 entrada_demasiado_larga (el servidor NO recorta) y no llama al modelo]", async () => {
    for (const c of [{ nombre: "N", descripcion: "x".repeat(1001) }, { nombre: "x".repeat(201) }]) {
      const r = await llamar({ ...c, ...AUT });
      expect(r.status).toBe(400);
      expect((await r.json()).error).toBe("entrada_demasiado_larga");
    }
    expect(create).not.toHaveBeenCalled();
    // el límite exacto pasa completo
    await llamar({ nombre: "x".repeat(200), descripcion: "y".repeat(1000), ...AUT });
    expect(create.mock.calls[0][0].messages[0].content).toContain("y".repeat(1000));
  });
  it("[igual] acepta el JSON envuelto en un bloque de markdown", async () => {
    create.mockResolvedValue(resp('```json\n{"nivel":"municipal","esPlural":true,"confianza":"baja"}\n```'));
    expect(await (await llamar({ nombre: "N", ...AUT })).json()).toEqual({ nivel: "municipal", esPlural: true, confianza: "baja" });
  });
  it("[igual] confianza «ninguna» o nivel inválido: nivel null (el modelo SÍ respondió: 200)", async () => {
    create.mockResolvedValue(resp('{"nivel":"estatal","esPlural":false,"confianza":"ninguna"}'));
    expect((await (await llamar({ nombre: "N", ...AUT })).json()).nivel).toBeNull();
    create.mockResolvedValue(resp('{"nivel":"galaxia","esPlural":false,"confianza":"alta"}'));
    expect((await (await llamar({ nombre: "N", ...AUT })).json()).nivel).toBeNull();
  });
  it("[antes: sin bloque de texto, JSON roto o error del modelo → 200 «ninguna» → ahora: 502 consulta_fallida con el motivo en el registro]", async () => {
    create.mockResolvedValue({ content: [] });
    expect((await llamar({ nombre: "N", ...AUT })).status).toBe(502);
    create.mockResolvedValue(resp("no es json"));
    expect((await llamar({ nombre: "N", ...AUT })).status).toBe(502);
    create.mockResolvedValue(resp("null"));
    expect((await llamar({ nombre: "N", ...AUT })).status).toBe(502);
    create.mockRejectedValue(Object.assign(new Error("secreto-xyz"), { status: 529 }));
    const r = await llamar({ nombre: "N", ...AUT });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "consulta_fallida", etapa: "modelo" });
    expect(logs).toEqual(expect.arrayContaining([
      "[sugerir-territorio] estado=consulta_fallida etapa=modelo motivo=sin_texto",
      "[sugerir-territorio] estado=consulta_fallida etapa=modelo motivo=json_invalido",
      "[sugerir-territorio] estado=consulta_fallida etapa=modelo motivo=api_529",
    ]));
    expect(logs.join("\n")).not.toContain("secreto-xyz");
  });
});
