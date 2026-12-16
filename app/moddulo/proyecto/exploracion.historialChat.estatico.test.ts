// H-V140 — cableado del historial del chat en la Fase 2 (sin DOM): análisis estático de la página.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pagina = readFileSync("app/moddulo/proyecto/[projectId]/exploracion/page.tsx", "utf8");
const chat = readFileSync("app/moddulo/components/ModduloChat.tsx", "utf8");
const bloqueChat = pagina.slice(pagina.indexOf("{!chatListo ? ("), pagina.indexOf("Botón PESTEL — posición inferior"));

describe("F2 muestra el historial persistido del chat", () => {
  it("lee phases.exploracion.chatHistory con el helper compartido, solo al montar", () => {
    expect(pagina).toContain('from "@/lib/moddulo/chatHistorialVisible"');
    expect(pagina).toMatch(/if \(montaje\) setChatMessages\(mensajesVisiblesDelHistorial\(p\.phases\?\.exploracion\?\.chatHistory\)\);/);
    expect(pagina).toMatch(/if \(montaje\) setChatListo\(true\);/);
  });
  it("el chat solo se monta con `chatListo` y recibe el estado VIVO (`chatMessages`), no una foto del montaje", () => {
    expect(bloqueChat).toMatch(/!chatListo \? \(/);
    expect(bloqueChat).toContain("initialMessages={chatMessages}");
    expect(bloqueChat).toContain("onMessagesChange={setChatMessages}");
    expect(pagina).not.toMatch(/chatInicial/);
  });
  it("si la carga del proyecto falla el chat monta igual (`finally` marca listo)", () => {
    expect(pagina).toMatch(/\.finally\(\(\) => \{ setChatListo\(true\); setIsLoaded\(true\); \}\)/);
  });
  it("la recarga tras «volver» no toca el chat (ni el historial ni la bandera corren fuera de `if (montaje)`)", () => {
    const sueltas = pagina.split("\n").filter((l) => /setChatMessages\(|setChatListo\(/.test(l) && !/onMessagesChange|useState|\.finally|if \(montaje\)/.test(l));
    expect(sueltas).toEqual([]);
  });
});

describe("ModduloChat nunca pinta bloques JSON de lo cargado (F1, F2 y F3)", () => {
  it("limpia initialMessages con la función compartida al crear el estado", () => {
    expect(chat).toContain("sinBloquesJsonVisibles(initialMessages)");
    expect(chat).toContain('from "@/lib/moddulo/chatHistorialVisible"');
  });
  it("el saludo solo se inserta si no hay mensajes (con historial no aparece)", () => {
    expect(chat).toMatch(/if \(messages\.length === 0\) \{\s*setMessages\(\[\{\s*id: "welcome"/);
  });
});

describe("«Volver a esta versión» no modifica chatHistory (justifica SALTAR en recarga)", () => {
  it("ni la ruta ni el módulo de restauración de F2 mencionan chatHistory", () => {
    for (const ruta of ["app/api/moddulo/f2/m1/volver/route.ts", "lib/moddulo/versionado/restaurarF2.ts"]) {
      expect(readFileSync(ruta, "utf8"), ruta).not.toMatch(/chatHistory/);
    }
  });
});

describe("el chat se desmonta al alternar de vista (por eso su fuente es el estado vivo)", () => {
  it("la rama del chat es la última de una cadena de ternarios con otras vistas (edición, análisis, mapa, error)", () => {
    for (const marca of ['mode === "editing" && dvs !== null ?', "isExpressAnalyzing ?", 'mapaPESTEL !== null && mode !== "editing" ?', "expressError !== null ?"]) {
      expect(pagina.indexOf(marca), marca).toBeGreaterThan(-1);
      expect(pagina.indexOf(marca), marca).toBeLessThan(pagina.indexOf("{!chatListo ? ("));
    }
  });
});
