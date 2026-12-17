import { describe, expect, it } from "vitest";
import { analizarHistorialVisible, mensajesVisiblesDelHistorial, sinBloquesJsonVisibles } from "./chatHistorialVisible";

const u = (id: string, content: string) => ({ id, role: "user", content, timestamp: "2026-12-16T10:00:00.000Z" });
const a = (id: string, content: string) => ({ id, role: "assistant", content, timestamp: "2026-12-16T10:00:01.000Z" });

describe("mensajesVisiblesDelHistorial", () => {
  it("vacío, ausente o no arreglo → []", () => {
    expect(mensajesVisiblesDelHistorial(undefined)).toEqual([]);
    expect(mensajesVisiblesDelHistorial(null)).toEqual([]);
    expect(mensajesVisiblesDelHistorial("x")).toEqual([]);
    expect(mensajesVisiblesDelHistorial([])).toEqual([]);
  });
  it("conserva el orden y muestra TODO (más de 30 mensajes, sin ventana)", () => {
    const lista = Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? u(`m${i}`, `p${i}`) : a(`m${i}`, `r${i}`)));
    const v = mensajesVisiblesDelHistorial(lista);
    expect(v).toHaveLength(40);
    expect(v.map((m) => m.id)).toEqual(lista.map((m) => m.id));
  });
  it("quita el bloque JSON del asistente y no toca el texto del usuario", () => {
    const v = mensajesVisiblesDelHistorial([u("1", "hola ```json {x} ``` literal"), a("2", "Listo.\n```json\n{\"xpcto.hito\":\"a\"}\n```")]);
    expect(v[0].content).toBe("hola ```json {x} ``` literal");
    expect(v[1].content).toBe("Listo.");
    expect(JSON.stringify(v)).not.toMatch(/xpcto\.hito/);
  });
  it("un mensaje inicial del usuario sin respuesta SÍ se muestra (el modelo no lo recibe, la persona sí lo ve)", () => {
    const v = mensajesVisiblesDelHistorial([u("1", "primero sin respuesta")]);
    expect(v).toHaveLength(1);
    expect(v[0].role).toBe("user");
  });
  it("omite sin id, id vacío o no texto, rol desconocido, contenido no textual y vacío tras limpiar", () => {
    const v = mensajesVisiblesDelHistorial([
      { role: "user", content: "sin id" },
      { id: "", role: "user", content: "id vacío" },
      { id: 5, role: "user", content: "id numérico" },
      { id: "r", role: "system", content: "rol" },
      { id: "c", role: "user", content: { a: 1 } },
      a("solo-json", "```json\n{}\n```"),
      null,
      42,
      u("ok", "bien"),
    ]);
    expect(v.map((m) => m.id)).toEqual(["ok"]);
  });
  it("ids únicos y sin colisión con «welcome»/«streaming»: se conserva el primero de un id repetido", () => {
    const v = mensajesVisiblesDelHistorial([u("welcome", "x"), u("streaming", "y"), u("a", "uno"), a("a", "dos"), a("b", "tres")]);
    expect(v.map((m) => m.id)).toEqual(["a", "b"]);
    expect(v[0].content).toBe("uno");
  });
  it("no copia campos ajenos (extractedData no llega a la pantalla)", () => {
    const v = mensajesVisiblesDelHistorial([{ ...a("1", "hola"), extractedData: { "xpcto.hito": "secreto" } }]);
    expect(v[0]).not.toHaveProperty("extractedData");
  });
});

describe("sinBloquesJsonVisibles (F1/F3 pasan el historial crudo)", () => {
  const base = (id: string, role: "user" | "assistant", content: string) => ({ id, role, content, timestamp: "t" });
  it("limpia el JSON del asistente, es idempotente y no omite mensajes con texto", () => {
    const entrada = [base("1", "user", "hola"), base("2", "assistant", "ok\n```json\n{}\n```")];
    const una = sinBloquesJsonVisibles(entrada);
    expect(una.map((m) => m.content)).toEqual(["hola", "ok"]);
    expect(sinBloquesJsonVisibles(una)).toEqual(una);
  });
  it("conserva el saludo y los avisos sintéticos", () => {
    const e = [base("welcome", "assistant", "Bienvenido"), base("aviso", "assistant", "Hay resultados nuevos")];
    expect(sinBloquesJsonVisibles(e)).toEqual(e);
  });
});

describe("analizarHistorialVisible (la misma lógica que la pantalla, con conteo por causa)", () => {
  it("cuenta cada causa de omisión y coincide con lo que muestra la pantalla", () => {
    const entrada = [
      u("1", "ok"),
      { role: "user", content: "sin id" },
      { id: "", role: "user", content: "x" },
      u("1", "id repetido"),
      u("welcome", "reservado"),
      { id: "r", role: "system", content: "rol" },
      { id: "c", role: "user", content: 5 },
      a("j", "```json\n{}\n```"),
      null,
    ];
    const r = analizarHistorialVisible(entrada);
    expect(r.omitidos).toEqual({ noObjeto: 1, sinId: 2, idRepetido: 2, rol: 1, noTextual: 1, vacio: 1 });
    expect(r.visibles).toEqual(mensajesVisiblesDelHistorial(entrada));
    expect(r.visibles.length + Object.values(r.omitidos).reduce((x, y) => x + y, 0)).toBe(entrada.length);
  });
});

describe("corte de adjuntos 1: un envío de solo archivos se guarda con texto vacío y NO debe pintar una burbuja vacía (F1, F2 y F3)", () => {
  const vacio = (id: string, content: string) => ({ id, role: "user" as const, content, timestamp: "t" });
  it("F1 y F3 cargan el historial crudo: sinBloquesJsonVisibles omite el mensaje del usuario sin texto (y con solo espacios)", () => {
    const r = sinBloquesJsonVisibles([vacio("1", "hola"), vacio("2", ""), vacio("3", "   \n"), { id: "4", role: "assistant" as const, content: "ok", timestamp: "t" }]);
    expect(r.map((m) => m.id)).toEqual(["1", "4"]);
  });
  it("F2: mensajesVisiblesDelHistorial ya lo omitía (texto vacío)", () => {
    expect(mensajesVisiblesDelHistorial([vacio("2", "")])).toEqual([]);
  });
  it("lo que sí tiene texto no se toca (también con el saludo y los avisos sintéticos)", () => {
    const e = [{ id: "welcome", role: "assistant" as const, content: "Bienvenido", timestamp: "t" }, vacio("1", "hola")];
    expect(sinBloquesJsonVisibles(e)).toEqual(e);
  });
});
