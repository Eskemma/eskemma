// H-V150 — cableado del cliente (sin pruebas de DOM): el evento `error` del servidor se muestra con el texto parcial, no se guarda
// como respuesta (no llega `done`) y lo escrito vuelve al cuadro.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("app/moddulo/components/ModduloChat.tsx", "utf8");

describe("ModduloChat — fallo del modelo (H-V150)", () => {
  it("lee el evento `error` con su mensaje del servidor (no inventa el texto ni muestra el del navegador)", () => {
    expect(src).toMatch(/parsed\.type === "error" && typeof parsed\.mensaje === "string"/);
    expect(src).toMatch(/falloMensaje = parsed\.mensaje/);
  });
  it("muestra el texto parcial (si lo hubo) y el aviso con `contenidoFalloVisible`, y apaga el texto en curso", () => {
    expect(src).toMatch(/import \{ contenidoFalloVisible \} from "@\/lib\/moddulo\/falloModeloChat"/);
    expect(src).toMatch(/contenidoFalloVisible\(filterJsonBlocks\(fullContent\), aviso\)/);
    const bloque = src.slice(src.indexOf("if (falloMensaje !== null)"));
    expect(bloque.slice(0, 700)).toContain('setStreamingContent("")');
  });
  it("devuelve lo escrito al cuadro si sigue vacío (igual que con los rechazos 409)", () => {
    const bloque = src.slice(src.indexOf("if (falloMensaje !== null)"), src.indexOf("} catch (error) {", src.indexOf("if (falloMensaje !== null)")));
    expect(bloque).toMatch(/setInput\(\(actual\) => \(actual === "" \? textoEnviado : actual\)\)/);
  });
  it("el aviso del fallo se arma ANTES del catch genérico: ya no depende de «Failed to fetch»", () => {
    expect(src.indexOf("if (falloMensaje !== null)")).toBeLessThan(src.indexOf('console.error("[ModduloChat] Error:", error)'));
  });
  it("el `done` sigue siendo lo único que crea una respuesta del asistente en el flujo normal", () => {
    expect(src.match(/role: "assistant",\s*content: filterJsonBlocks\(fullContent\)/g)).toHaveLength(1);
  });
});
