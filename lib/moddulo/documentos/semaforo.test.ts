// lib/moddulo/documentos/semaforo.test.ts
// El semáforo con un temporizador FALSO: ninguna prueba espera tiempo real.
import { describe, expect, it } from "vitest";
import { ESPERA_SEMAFORO_MS, INGESTAS_SIMULTANEAS } from "./constantes";
import { crearSemaforo, Ocupado, type Programador } from "./semaforo";

function reloj() {
  const tareas: { cb: () => void; ms: number; cancelada: boolean }[] = [];
  const programar: Programador = (cb, ms) => {
    const t = { cb, ms, cancelada: false };
    tareas.push(t);
    return () => {
      t.cancelada = true;
    };
  };
  return { programar, tareas, vencer: (i: number) => !tareas[i].cancelada && tareas[i].cb() };
}
const diferido = <T = void>() => {
  let ok!: (v: T) => void;
  let mal!: (e: unknown) => void;
  const p = new Promise<T>((a, b) => {
    ok = a;
    mal = b;
  });
  return { p, ok, mal };
};
const tick = () => new Promise((r) => setImmediate(r));

describe("semáforo", () => {
  it("por instancia se deja pasar UNA ingesta y se espera ESPERA_SEMAFORO_MS (constantes, no números sueltos)", () => {
    expect(INGESTAS_SIMULTANEAS).toBe(1);
    const r = reloj();
    const s = crearSemaforo({ programar: r.programar });
    const a = diferido();
    void s.ejecutar(() => a.p);
    void s.ejecutar(async () => undefined).catch(() => undefined);
    return tick().then(() => {
      expect(r.tareas).toHaveLength(1);
      expect(r.tareas[0].ms).toBe(ESPERA_SEMAFORO_MS);
      a.ok();
    });
  });
  it("la segunda ingesta NO empieza hasta que termina la primera; entran en orden de llegada", async () => {
    const r = reloj();
    const s = crearSemaforo({ programar: r.programar });
    const orden: string[] = [];
    const a = diferido();
    const pa = s.ejecutar(async () => (orden.push("a-inicio"), await a.p, orden.push("a-fin")));
    const pb = s.ejecutar(async () => void orden.push("b"));
    const pc = s.ejecutar(async () => void orden.push("c"));
    await tick();
    expect(orden).toEqual(["a-inicio"]);
    expect(s.estado()).toEqual({ enCurso: 1, esperando: 2 });
    a.ok();
    await Promise.all([pa, pb, pc]);
    expect(orden).toEqual(["a-inicio", "a-fin", "b", "c"]);
    expect(s.estado()).toEqual({ enCurso: 0, esperando: 0 });
  });
  it("pasado el tiempo de espera, la que espera recibe Ocupado y sale de la cola (la primera sigue)", async () => {
    const r = reloj();
    const s = crearSemaforo({ programar: r.programar });
    const a = diferido();
    const pa = s.ejecutar(() => a.p);
    const pb = s.ejecutar(async () => "b");
    await tick();
    r.vencer(0);
    await expect(pb).rejects.toBeInstanceOf(Ocupado);
    await expect(pb).rejects.toMatchObject({ motivo: "ocupado" });
    expect(s.estado()).toEqual({ enCurso: 1, esperando: 0 });
    a.ok();
    await pa;
    expect(s.estado()).toEqual({ enCurso: 0, esperando: 0 });
  });
  it("un temporizador vencido de alguien que YA entró no hace nada (se cancela al entrar)", async () => {
    const r = reloj();
    const s = crearSemaforo({ programar: r.programar });
    const a = diferido();
    const pa = s.ejecutar(() => a.p);
    const pb = s.ejecutar(async () => "b");
    await tick();
    a.ok();
    await pa;
    expect(await pb).toBe("b");
    expect(r.tareas[0].cancelada).toBe(true);
  });
  it("libera el lugar SIEMPRE: aunque la tarea lance, la siguiente entra", async () => {
    const s = crearSemaforo({ programar: reloj().programar });
    await expect(s.ejecutar(async () => Promise.reject(new Error("falló")))).rejects.toThrow("falló");
    expect(s.estado().enCurso).toBe(0);
    expect(await s.ejecutar(async () => "ok")).toBe("ok");
  });
  it("si falla la que tiene el lugar, el traspaso va a la primera que esperaba (nadie se cuela)", async () => {
    const s = crearSemaforo({ programar: reloj().programar });
    const a = diferido();
    const orden: string[] = [];
    const pa = s.ejecutar(async () => {
      try {
        await a.p;
      } finally {
        orden.push("a-falló");
      }
    }).catch(() => undefined);
    const pb = s.ejecutar(async () => void orden.push("b"));
    await tick();
    a.mal(new Error("x"));
    await Promise.all([pa, pb]);
    expect(orden).toEqual(["a-falló", "b"]);
  });
  it("con capacidad 2 dejan pasar dos a la vez y la tercera espera", async () => {
    const s = crearSemaforo({ capacidad: 2, programar: reloj().programar });
    const a = diferido();
    const b = diferido();
    let c = false;
    void s.ejecutar(() => a.p);
    void s.ejecutar(() => b.p);
    const pc = s.ejecutar(async () => void (c = true));
    await tick();
    expect(s.estado()).toEqual({ enCurso: 2, esperando: 1 });
    expect(c).toBe(false);
    a.ok();
    await pc;
    expect(c).toBe(true);
    b.ok();
  });
  it("capacidad inválida (0 o negativa) se trata como 1, nunca bloquea todo", async () => {
    const s = crearSemaforo({ capacidad: 0, programar: reloj().programar });
    expect(await s.ejecutar(async () => 1)).toBe(1);
  });
  it("con el temporizador real también espera y vence (espera corta)", async () => {
    const s = crearSemaforo({ esperaMs: 15 });
    const a = diferido();
    const pa = s.ejecutar(() => a.p);
    await expect(s.ejecutar(async () => 1)).rejects.toBeInstanceOf(Ocupado);
    a.ok();
    await pa;
  });
});
