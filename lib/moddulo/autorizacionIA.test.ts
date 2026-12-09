// C4c-0b-3 — la autorización (solo el booleano `true`) y el bloqueo de un solo disparo del botón «Autorizar y generar».
import { describe, expect, it, vi } from "vitest";
import { autorizaIA, crearConfirmacionUnica, CODIGO_REQUIERE_AUTORIZACION_IA, MENSAJE_REQUIERE_AUTORIZACION_IA } from "./autorizacionIA";

describe("autorizaIA", () => {
  it.each([[true, true], [false, false], ["true", false], [1, false], [undefined, false], [null, false], [{}, false]])("%j → %s", (v, esperado) => {
    expect(autorizaIA(v)).toBe(esperado);
  });
  it("el mensaje dice que no se generó nada", () => {
    expect(CODIGO_REQUIERE_AUTORIZACION_IA).toBe("requiere_autorizacion_ia");
    expect(MENSAJE_REQUIERE_AUTORIZACION_IA).toContain("No se generó nada");
  });
});

describe("crearConfirmacionUnica (doble clic)", () => {
  it("dos `intentar` seguidos en el mismo ciclo ejecutan la acción UNA vez", () => {
    const u = crearConfirmacionUnica();
    const accion = vi.fn();
    expect(u.intentar(accion)).toBe(true);
    expect(u.intentar(accion)).toBe(false);
    expect(u.intentar(accion)).toBe(false);
    expect(accion).toHaveBeenCalledTimes(1);
    expect(u.tomada()).toBe(true);
  });
  it("queda tomada ANTES de ejecutar la acción (un clic reentrante desde la acción se ignora)", () => {
    const u = crearConfirmacionUnica();
    const accion = vi.fn(() => {
      u.intentar(accion);
    });
    u.intentar(accion);
    expect(accion).toHaveBeenCalledTimes(1);
  });
  it("`liberar` permite una nueva autorización (otra apertura del modal)", () => {
    const u = crearConfirmacionUnica();
    const accion = vi.fn();
    u.intentar(accion);
    u.liberar();
    expect(u.tomada()).toBe(false);
    expect(u.intentar(accion)).toBe(true);
    expect(accion).toHaveBeenCalledTimes(2);
  });
  it("cada instancia es independiente", () => {
    const a = crearConfirmacionUnica();
    const b = crearConfirmacionUnica();
    a.intentar(() => {});
    expect(b.tomada()).toBe(false);
  });
});
