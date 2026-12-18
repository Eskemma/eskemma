// lib/moddulo/chatContexto.test.ts — H-V127: tope del mensaje, historial persistido normalizado y ventana. Puro: sin red ni modelo.
import { describe, expect, it, vi } from "vitest";
import {
  AVISO_MENSAJE_CHAT, ESPERA_GUARDADO_MS, LIMITE_MENSAJE_CHAT, VENTANA_CARACTERES, VENTANA_MENSAJES,
  esperarGuardado, estadoLongitudMensaje, prepararHistorialChat, quitarBloquesJson,
} from "./chatContexto";

const u = (c: string) => ({ role: "user", content: c });
const a = (c: string) => ({ role: "assistant", content: c });

describe("constantes decididas por Raúl (26-12-15)", () => {
  it("10 000 caracteres, ventana de 30 mensajes o 30 000 caracteres", () => {
    expect(LIMITE_MENSAJE_CHAT).toBe(10_000);
    expect(VENTANA_MENSAJES).toBe(30);
    expect(VENTANA_CARACTERES).toBe(30_000);
    expect(AVISO_MENSAJE_CHAT).toBeLessThan(LIMITE_MENSAJE_CHAT);
  });
});

describe("estadoLongitudMensaje", () => {
  it("lejos del tope no dice nada", () => {
    expect(estadoLongitudMensaje(0)).toEqual({ nivel: "ok", texto: null });
    expect(estadoLongitudMensaje(AVISO_MENSAJE_CHAT - 1)).toEqual({ nivel: "ok", texto: null });
  });
  it("cerca del tope muestra el contador", () => {
    expect(estadoLongitudMensaje(9_000)).toEqual({ nivel: "cerca", texto: "9,000 de 10,000 caracteres." });
    expect(estadoLongitudMensaje(10_000).nivel).toBe("cerca");
  });
  it("al pasar el tope dice por cuánto y que se acorte o divida (nunca recorta)", () => {
    const e = estadoLongitudMensaje(10_350);
    expect(e).toMatchObject({ nivel: "excedido", sobran: 350 });
    expect(e.texto).toBe("El mensaje supera 10,000 caracteres por 350; acórtalo o divídelo.");
  });
});

describe("prepararHistorialChat", () => {
  it("historial normal: se conserva en orden", () => {
    expect(prepararHistorialChat([u("a"), a("b"), u("c"), a("d")])).toEqual([u("a"), a("b"), u("c"), a("d")]);
  });
  it("no es un arreglo / vacío → []", () => {
    for (const x of [undefined, null, "x", 3, {}, []]) expect(prepararHistorialChat(x)).toEqual([]);
  });
  it("descarta roles ajenos, contenido que no es texto y mensajes vacíos o solo de bloque JSON", () => {
    const h = [u("a"), { role: "system", content: "x" }, { role: "user", content: 5 }, null, "hola", a("```json\n{}\n```"), a("ok"), u("   ")];
    expect(prepararHistorialChat(h)).toEqual([u("a"), a("ok")]);
  });
  it("quita el bloque JSON (completo o incompleto) de las respuestas, no de los mensajes de la persona", () => {
    expect(prepararHistorialChat([u("pega ```json x ```"), a("Hola.\n\n```json\n{\"a\":1}\n```")])).toEqual([u("pega ```json x ```"), a("Hola.")]);
    expect(quitarBloquesJson("Texto ```json\n{\"a\"")).toBe("Texto");
  });
  it("dos `user` seguidos: se quita la huérfana y queda la última", () => {
    expect(prepararHistorialChat([u("huérfana"), u("la que sí"), a("r")])).toEqual([u("la que sí"), a("r")]);
    expect(prepararHistorialChat([u("1"), u("2"), u("3"), a("r")])).toEqual([u("3"), a("r")]);
  });
  it("dos `assistant` seguidos: se queda el último (la pregunta de en medio nunca se guardó)", () => {
    expect(prepararHistorialChat([u("p"), a("r1"), a("r2")])).toEqual([u("p"), a("r2")]);
  });
  it("si termina en `user` sin respuesta, esa se quita (el mensaje actual la sustituye)", () => {
    expect(prepararHistorialChat([u("a"), a("b"), u("sin respuesta")])).toEqual([u("a"), a("b")]);
    expect(prepararHistorialChat([u("solo")])).toEqual([]);
  });
  it("la ventana empieza en un mensaje de persona (se descarta un assistant inicial)", () => {
    expect(prepararHistorialChat([a("saludo"), u("a"), a("b")])).toEqual([u("a"), a("b")]);
    const largo = [] as unknown[];
    for (let i = 0; i < 40; i++) largo.push(u(`u${i}`), a(`a${i}`));
    const v = prepararHistorialChat(largo);
    expect(v.length).toBeLessThanOrEqual(VENTANA_MENSAJES);
    expect(v[0].role).toBe("user");
    expect(v[v.length - 1]).toEqual(a("a39"));
  });
  it("la ventana de caracteres: lo más reciente primero; un mensaje que no cabe, no entra", () => {
    const grande = "x".repeat(20_000);
    const v = prepararHistorialChat([u("viejo"), a(grande), u("n1"), a(grande)]);
    // el último (20 000) cabe, el anterior `n1`+... suman 20 002 < 30 000 pero el siguiente (20 000 más) no: queda desde n1
    expect(v).toEqual([u("n1"), a(grande)]);
    expect(v.reduce((s, m) => s + m.content.length, 0)).toBeLessThanOrEqual(VENTANA_CARACTERES);
    expect(prepararHistorialChat([u("p"), a("x".repeat(30_001))])).toEqual([]);
  });
  it("el historial real más largo medido (18 mensajes, 18 323 caracteres) entra completo", () => {
    const h: unknown[] = [];
    for (let i = 0; i < 9; i++) h.push(u("p".repeat(300)), a("r".repeat(1_700)));
    expect(prepararHistorialChat(h)).toHaveLength(18);
  });
});

describe("esperarGuardado", () => {
  it("true si el guardado termina; false si falla (sin lanzar) o si no es una promesa", async () => {
    expect(await esperarGuardado(Promise.resolve())).toBe(true);
    expect(await esperarGuardado(Promise.reject(new Error("x")))).toBe(false);
    expect(await esperarGuardado(undefined)).toBe(true);
  });
  it("un guardado que nunca responde no cuelga: false pasado el plazo", async () => {
    vi.useFakeTimers();
    const r = esperarGuardado(new Promise(() => undefined), ESPERA_GUARDADO_MS);
    await vi.advanceTimersByTimeAsync(ESPERA_GUARDADO_MS + 1);
    expect(await r).toBe(false);
    vi.useRealTimers();
  });
});


describe("corte de adjuntos: lo que el modelo recuerda de un mensaje con archivos", () => {
  const u = (content: string, adjuntos?: unknown) => ({ id: "x", role: "user", content, adjuntos, timestamp: "t" });
  it("agrega «[Adjuntó: …]» al texto del usuario (el contenido del archivo nunca está en el historial)", () => {
    const r = prepararHistorialChat([u("mira esto", [{ nombre: "a.pdf", tipo: "application/pdf" }]), { id: "y", role: "assistant", content: "ok", timestamp: "t" }]);
    expect(r[0].content).toBe("mira esto\n[Adjuntó: a.pdf]");
  });
  it("un envío de solo archivos no se descarta", () => {
    const r = prepararHistorialChat([u("", [{ nombre: "a.pdf", tipo: "x" }, { nombre: "b.txt", tipo: "x" }]), { id: "y", role: "assistant", content: "ok", timestamp: "t" }]);
    expect(r[0].content).toBe("[Adjuntó: a.pdf, b.txt]");
  });
  it("sin marcas (o mal formadas) el contexto es el de siempre", () => {
    expect(prepararHistorialChat([u("hola"), { id: "y", role: "assistant", content: "ok", timestamp: "t" }])[0].content).toBe("hola");
    expect(prepararHistorialChat([u("hola", "basura"), { id: "y", role: "assistant", content: "ok", timestamp: "t" }])[0].content).toBe("hola");
  });
  it("una marca en un mensaje del asistente se ignora", () => {
    const r = prepararHistorialChat([u("hola"), { id: "y", role: "assistant", content: "ok", adjuntos: [{ nombre: "a" }], timestamp: "t" }]);
    expect(r[1].content).toBe("ok");
  });
});
