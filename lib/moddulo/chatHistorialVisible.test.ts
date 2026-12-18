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

describe("corte de adjuntos: la marca se ve como en vivo y no se omite un envío de solo archivos", () => {
  const conAdj = (id: string, content: string, adjuntos: unknown) => ({ id, role: "user", content, adjuntos, timestamp: "t" });
  it("el texto va seguido de una línea «📎 nombre» por archivo", () => {
    const v = mensajesVisiblesDelHistorial([conAdj("1", "mira", [{ nombre: "a.pdf", tipo: "application/pdf" }, { nombre: "b.png", tipo: "image/png" }])]);
    expect(v[0].content).toBe("mira\n📎 a.pdf\n📎 b.png");
  });
  it("un envío con texto vacío pero con adjuntos NO se omite", () => {
    const v = mensajesVisiblesDelHistorial([conAdj("1", "", [{ nombre: "a.pdf", tipo: "x" }])]);
    expect(v.map((m) => m.content)).toEqual(["📎 a.pdf"]);
  });
  it("sin marcas, un texto vacío sigue omitiéndose", () => {
    expect(mensajesVisiblesDelHistorial([conAdj("1", "", undefined)])).toEqual([]);
    expect(mensajesVisiblesDelHistorial([conAdj("1", "", [{ tipo: "x" }])])).toEqual([]);
  });
  it("la marca no cambia el conteo por causa y la pantalla no recibe el campo `adjuntos`", () => {
    const r = analizarHistorialVisible([conAdj("1", "", [{ nombre: "a", tipo: "x" }])]);
    expect(r.omitidos.vacio).toBe(0);
    expect(r.visibles[0]).not.toHaveProperty("adjuntos");
  });
  it("una marca en un mensaje del asistente se ignora", () => {
    const v = mensajesVisiblesDelHistorial([{ id: "1", role: "assistant", content: "ok", adjuntos: [{ nombre: "a", tipo: "x" }], timestamp: "t" }]);
    expect(v[0].content).toBe("ok");
  });
  it("F1 y F3 (historial crudo): sinBloquesJsonVisibles pinta «📎» y quita el campo para no repetirlo al remontar", () => {
    const crudo = [{ id: "1", role: "user" as const, content: "mira", adjuntos: [{ nombre: "a.pdf", tipo: "x" }], timestamp: "t" }];
    const una = sinBloquesJsonVisibles(crudo);
    expect(una[0].content).toBe("mira\n📎 a.pdf");
    expect(una[0]).not.toHaveProperty("adjuntos");
    expect(sinBloquesJsonVisibles(una)[0].content).toBe("mira\n📎 a.pdf");
  });
  it("los mensajes de la sesión (con «📎» ya en el texto y sin campo) no se tocan", () => {
    const vivo = [{ id: "1", role: "user" as const, content: "hola\n📎 a.pdf", timestamp: "t" }];
    expect(sinBloquesJsonVisibles(vivo)).toEqual(vivo);
  });
});
