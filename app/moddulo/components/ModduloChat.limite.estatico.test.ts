// H-V127 — el cableado del chat (sin pruebas de DOM): tope con contador, Enviar deshabilitado al pasarlo, nunca se recorta, y el
// cliente ya no manda el historial.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("app/moddulo/components/ModduloChat.tsx", "utf8");

describe("ModduloChat — tope del mensaje", () => {
  it("usa la lógica compartida y deshabilita Enviar y el envío al pasar el tope", () => {
    expect(src).toContain('from "@/lib/moddulo/chatContexto"');
    expect(src).toContain("estadoLongitudMensaje(input.trim().length)");
    expect(src).toMatch(/if \(excedido\) return;/);
    expect(src).toMatch(/isLoading \|\| isUploading \|\| excedido/);
  });
  it("nunca recorta en silencio: el cuadro de texto NO tiene maxLength y el aviso es role=alert al pasarlo", () => {
    expect(src).not.toMatch(/maxLength/);
    expect(src).toMatch(/role=\{excedido \? "alert" : "status"\}/);
    expect(src).toMatch(/text-red-eske-60 dark:text-red-eske-10/);
  });
  it("ya no manda el historial al servidor (lo lee de lo persistido)", () => {
    expect(src).not.toMatch(/chatHistory:/);
  });
  it("una sola definición de quitar el bloque JSON", () => {
    expect(src).not.toMatch(/replace\(\/```json/);
    expect(src).toContain("quitarBloquesJson");
  });
});
