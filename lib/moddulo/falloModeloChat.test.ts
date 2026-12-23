// H-V150: textos por causa, línea de registro y evento de error del chat. Puro: sin red ni modelo.
import { describe, expect, it } from "vitest";
import {
  TEXTO_FALLO_CON_ARCHIVOS,
  contenidoFalloVisible,
  esFalloDeCredencial,
  eventoErrorChat,
  lineaFalloModeloChat,
  textoFalloChat,
} from "./falloModeloChat";

const GENERICO =
  "No pude completar la respuesta por un problema temporal con el servicio de inteligencia artificial. Tu texto sigue en el cuadro; inténtalo de nuevo en unos minutos.";

class ErrorProveedor extends Error {
  constructor(public status: number, mensaje: string, public error?: unknown) {
    super(mensaje);
    this.name = "APIError";
  }
}
const SECRETO = "sk-ant-api03-SECRETO-NO-DEBE-SALIR";
const REQ = "req_011Ci9pEuAgmxXzT8BUL2Wns";
const err = (status: number, extra: Partial<{ error: unknown }> = {}) =>
  new ErrorProveedor(status, `${status} {"error":{"message":"invalid x-api-key ${SECRETO}"},"request_id":"${REQ}"}`, extra.error);

describe("textoFalloChat (decisión de Raúl, 26-12-18; provisionales)", () => {
  it("saldo, otro y 401/403 dan el texto genérico, nunca un detalle de cuenta o de configuración", () => {
    expect(textoFalloChat("otro", false)).toBe(GENERICO);
    expect(textoFalloChat("saldo", false)).toBe(GENERICO);
    expect(GENERICO).not.toMatch(/cuenta|saldo|proveedor|configuraci|clave|equipo de Eskemma/i);
  });
  it("límite y sobrecarga tienen su texto y terminan diciendo que el texto sigue en el cuadro", () => {
    expect(textoFalloChat("limite", false)).toBe(
      "El servicio de inteligencia artificial está recibiendo demasiadas solicitudes. Espera unos minutos y reintenta. Tu texto sigue en el cuadro."
    );
    expect(textoFalloChat("sobrecarga", false)).toBe(
      "El servicio de inteligencia artificial está saturado en este momento. Espera unos minutos y reintenta. Tu texto sigue en el cuadro."
    );
  });
  it("con archivos agrega que se leyeron y que volver a adjuntarlos los lee otra vez (con posible costo); nunca «no se envió nada»", () => {
    for (const causa of ["otro", "saldo", "limite", "sobrecarga"] as const) {
      const t = textoFalloChat(causa, true);
      expect(t.endsWith(TEXTO_FALLO_CON_ARCHIVOS)).toBe(true);
      expect(t).toContain("puede haber costo");
      expect(t).not.toMatch(/no se envi[oó] nada/i);
    }
    expect(textoFalloChat("otro", false)).not.toContain("archivos");
  });
});

describe("esFalloDeCredencial / eventoErrorChat", () => {
  it("401 y 403 son credencial; el resto no", () => {
    expect(esFalloDeCredencial(err(401))).toBe(true);
    expect(esFalloDeCredencial(err(403))).toBe(true);
    for (const s of [400, 402, 429, 500, 529]) expect(esFalloDeCredencial(err(s))).toBe(false);
    expect(esFalloDeCredencial(null)).toBe(false);
    expect(esFalloDeCredencial(new Error("x"))).toBe(false);
  });
  it("401/403 se le muestran a la persona como «otro» (texto genérico)", () => {
    for (const s of [401, 403]) {
      const e = eventoErrorChat(err(s), false, false);
      expect(e).toEqual({ type: "error", causa: "otro", mensaje: GENERICO, parcial: false });
    }
  });
  it("429 → límite, 529 y 503 → sobrecarga, 402 → saldo (texto genérico)", () => {
    expect(eventoErrorChat(err(429), false, false).causa).toBe("limite");
    expect(eventoErrorChat(err(529), false, true)).toMatchObject({ causa: "sobrecarga", parcial: true });
    expect(eventoErrorChat(err(503), false, false).causa).toBe("sobrecarga");
    expect(eventoErrorChat(err(402), false, false)).toMatchObject({ causa: "saldo", mensaje: GENERICO });
  });
  it("el evento nunca lleva el mensaje del error, su cuerpo, el request_id ni la clave", () => {
    const json = JSON.stringify([401, 403, 429, 529, 402, 400].map((s) => eventoErrorChat(err(s), true, true)));
    expect(json).not.toContain(SECRETO);
    expect(json).not.toContain(REQ);
    expect(json).not.toContain("invalid x-api-key");
  });
});

describe("lineaFalloModeloChat", () => {
  it("una línea con causa, credencial, clase, status, fase y momento", () => {
    expect(lineaFalloModeloChat(err(401), "exploracion", "antes_del_primer_chunk")).toBe(
      "[chat/route] fallo_modelo causa=otro credencial=1 clase=APIError status=401 fase=exploracion momento=antes_del_primer_chunk"
    );
    expect(lineaFalloModeloChat(err(429), "proposito", "tras_texto")).toBe(
      "[chat/route] fallo_modelo causa=limite credencial=0 clase=APIError status=429 fase=proposito momento=tras_texto"
    );
  });
  it("nunca incluye el mensaje, el cuerpo, el request_id ni la clave, ni siquiera si el nombre de la clase o la fase los traen", () => {
    const e = err(401);
    e.name = `Raro ${SECRETO}`;
    const l = lineaFalloModeloChat(e, `exploracion ${SECRETO}`, "tras_texto");
    expect(l).not.toContain(SECRETO);
    expect(l).not.toContain(REQ);
    expect(l).not.toContain("invalid");
    expect(l).toContain("clase=Error");
    expect(l).toContain("fase=desconocida");
    expect(l.split("\n")).toHaveLength(1);
  });
  it("la etiqueta de la extracción de F1 es propia", () => {
    expect(lineaFalloModeloChat(err(401), "proposito", "antes_del_primer_chunk", "fallo_extraccion_xpcto")).toMatch(/^\[chat\/route\] fallo_extraccion_xpcto /);
  });
});

describe("contenidoFalloVisible", () => {
  it("sin texto parcial: solo el aviso", () => {
    expect(contenidoFalloVisible("", "AVISO")).toBe("AVISO");
    expect(contenidoFalloVisible("  \n ", "AVISO")).toBe("AVISO");
  });
  it("con texto parcial: el parcial y luego el aviso", () => {
    expect(contenidoFalloVisible("Empecé a decir", "AVISO")).toBe("Empecé a decir\n\n⚠️ AVISO");
  });
});
