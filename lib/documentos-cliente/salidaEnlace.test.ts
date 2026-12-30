// docs-1b-B3b (0.1 y 0.2) — «Salir y cancelar» por un ENLACE vuelve a disparar el clic original (para que corran todos sus manejadores, p. ej. cerrar el menú lateral) y el diálogo tiene nombre accesible.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { reintentarClicEnlace } from "./salida";

const leer = (f: string) => readFileSync(f, "utf8").replace(/\/\/[^\n]*/g, "");
const AVISO = "app/components/shared/documentos/useAvisoSalida.ts";
const DIALOGO = "app/components/shared/documentos/DialogoSalida.tsx";

describe("reintentarClicEnlace", () => {
  it("dispara el clic del propio enlace con la marca encendida SOLO durante ese clic, y la apaga después", () => {
    const omitir = { valor: false };
    let durante: boolean | null = null;
    const enlace = { isConnected: true, click: vi.fn(() => { durante = omitir.valor; }) };
    const alternativa = vi.fn();
    reintentarClicEnlace(enlace, omitir, alternativa);
    expect(enlace.click).toHaveBeenCalledTimes(1);
    expect(durante).toBe(true);
    expect(omitir.valor).toBe(false);
    expect(alternativa).not.toHaveBeenCalled();
  });
  it("la marca se apaga aunque el clic lance", () => {
    const omitir = { valor: false };
    const enlace = { isConnected: true, click: () => { throw new Error("x"); } };
    expect(() => reintentarClicEnlace(enlace, omitir, () => {})).toThrow();
    expect(omitir.valor).toBe(false);
  });
  it("si el enlace ya no está en la página, navega por la alternativa y no hace clic", () => {
    const omitir = { valor: false };
    const enlace = { isConnected: false, click: vi.fn() };
    const alternativa = vi.fn();
    reintentarClicEnlace(enlace, omitir, alternativa);
    expect(alternativa).toHaveBeenCalledTimes(1);
    expect(enlace.click).not.toHaveBeenCalled();
    expect(omitir.valor).toBe(false);
  });
});

describe("cableado (estático)", () => {
  it("el hook ya NO navega directo con router: reintenta el clic del enlace y el oyente se salta el clic marcado", () => {
    const a = leer(AVISO);
    expect(a).toMatch(/setPendiente\(\{ ejecutar: \(\) => reintentarClicEnlace\(a, omitir\.current, \(\) => navegar\(ruta\)\) \}\)/);
    expect(a).toMatch(/if \(omitir\.current\.valor\) return;/);
    expect(a).not.toMatch(/setPendiente\(\{ ejecutar: \(\) => navegar\(ruta\) \}\)/);
  });
  it("el diálogo tiene nombre accesible (aria-labelledby con el id del mensaje) y NO también aria-describedby (no se lee dos veces)", () => {
    const d = leer(DIALOGO);
    expect(d).toMatch(/aria-labelledby=\{idMensaje\}/);
    expect(d).not.toMatch(/aria-describedby/);
    expect(d).toMatch(/<p id=\{idMensaje\}/);
  });
});
