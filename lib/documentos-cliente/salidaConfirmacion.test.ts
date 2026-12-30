// docs-1b-B3c — Tras «Salir y cancelar» por un enlace que RECARGA la página, el aviso nativo del navegador (`beforeunload`) NO debe salir otra vez. `click()` solo pone la navegación en cola, así que
// `beforeunload` llega DESPUÉS de que el reintento del clic ya apagó su marca: lo que lo calla es una confirmación aparte (`crearConfirmacionSalida`). Lógica pura (temporizador inyectado) y comprobaciones
// estáticas del cableado (sin DOM, H-V58).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { crearConfirmacionSalida, MS_CONFIRMACION_SALIDA, reintentarClicEnlace } from "./salida";

const leer = (f: string) => readFileSync(f, "utf8").replace(/\/\/[^\n]*/g, "");
const AVISO = "app/components/shared/documentos/useAvisoSalida.ts";

/** Temporizador falso: se dispara a mano. */
function reloj() {
  const tareas = new Map<number, { f: () => void; ms: number }>();
  let n = 0;
  return {
    programar: (f: () => void, ms: number) => {
      tareas.set(++n, { f, ms });
      return n;
    },
    cancelar: (h: unknown) => void tareas.delete(h as number),
    pendientes: () => tareas.size,
    disparar: () => [...tareas.values()].forEach((t) => t.f()),
    ms: () => [...tareas.values()].map((t) => t.ms),
  };
}
const nueva = () => {
  const r = reloj();
  return { r, c: crearConfirmacionSalida(r.programar, r.cancelar) };
};

describe("confirmación de salida (lógica)", () => {
  it("sin confirmar, la confirmación NO está activa: beforeunload sigue avisando (F5, cerrar pestaña, otra URL)", () => {
    expect(nueva().c.activa()).toBe(false);
  });
  it("tras confirmar queda activa: beforeunload no avisa", () => {
    const { c } = nueva();
    c.confirmar();
    expect(c.activa()).toBe(true);
  });
  it("sigue activa DESPUÉS de que el reintento del clic termina (su marca ya volvió a false): la recarga empieza más tarde", () => {
    const { c } = nueva();
    const omitir = { valor: false };
    c.confirmar();
    reintentarClicEnlace({ isConnected: true, click: () => undefined }, omitir, () => undefined);
    expect(omitir.valor).toBe(false);
    expect(c.activa()).toBe(true);
  });
  it("«Seguir subiendo» / Escape / reabrir el diálogo (reiniciar) la apaga y cancela su temporizador: vuelve a avisar", () => {
    const { c, r } = nueva();
    c.confirmar();
    c.reiniciar();
    expect(c.activa()).toBe(false);
    expect(r.pendientes()).toBe(0);
  });
  it("si la navegación nunca ocurre, a los 2 s se apaga sola: las subidas que siguen en curso vuelven a estar protegidas", () => {
    const { c, r } = nueva();
    c.confirmar();
    expect(r.ms()).toEqual([MS_CONFIRMACION_SALIDA]);
    r.disparar();
    expect(c.activa()).toBe(false);
  });
  it("confirmar dos veces seguidas no deja un temporizador viejo vivo", () => {
    const { c, r } = nueva();
    c.confirmar();
    c.confirmar();
    expect(r.pendientes()).toBe(1);
  });
});

describe("cableado en useAvisoSalida (estático)", () => {
  const a = leer(AVISO);
  it("beforeunload sale sin avisar si la confirmación está activa, y sigue llamando a preventDefault en los demás casos", () => {
    expect(a).toMatch(/const antesDeCerrar = \(e: BeforeUnloadEvent\) => \{\s*if \(confirmacion\.activa\(\)\) return;\s*e\.preventDefault\(\);\s*e\.returnValue = "";/);
  });
  it("«Salir y cancelar» confirma ANTES de ejecutar la salida; «Seguir subiendo» y abrir el diálogo la reinician", () => {
    expect(a).toMatch(/setPendiente\(null\);\s*confirmacion\.confirmar\(\);\s*p\?\.ejecutar\(\);/);
    expect(a).toMatch(/const seguir = useCallback\(\(\) => \{\s*confirmacion\.reiniciar\(\);\s*setPendiente\(null\);/);
    expect(a).toMatch(/confirmacion\.reiniciar\(\);\s*setPendiente\(\{ ejecutar: \(\) => reintentarClicEnlace/);
    expect(a).toMatch(/else \{\s*confirmacion\.reiniciar\(\);\s*setPendiente\(\{ ejecutar \}\);/);
  });
  it("el `finally` del reintento del clic NO toca la confirmación (solo apaga su marca de clic)", () => {
    const s = leer("lib/documentos-cliente/salida.ts");
    const finalmente = s.slice(s.indexOf("} finally {", s.indexOf("export function reintentarClicEnlace")));
    expect(finalmente.slice(0, 80)).toMatch(/omitir\.valor = false/);
    expect(finalmente.slice(0, 80)).not.toMatch(/confirmacion|reiniciar/);
  });
  it("«Salir y cancelar» NO reinicia la confirmación después de ejecutar la salida (ni en un `finally`): la recarga empieza después", () => {
    const cuerpo = a.slice(a.indexOf("const salir = useCallback"), a.indexOf("[pendiente, confirmacion]"));
    expect(cuerpo.length).toBeGreaterThan(50);
    expect(cuerpo).not.toMatch(/reiniciar|finally/);
    expect(a.slice(a.indexOf("p?.ejecutar();"), a.indexOf("[pendiente, confirmacion]"))).not.toMatch(/reiniciar/);
  });
  it("al desmontar se cancela el temporizador pendiente", () => {
    expect(a).toMatch(/useEffect\(\(\) => \(\) => confirmacion\.reiniciar\(\), \[confirmacion\]\)/);
  });
});
