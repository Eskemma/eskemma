// lib/moddulo/documentos/pdf/ejecutorHijo.real.test.ts
// El ejecutor con procesos REALES de mentira (`hijoFalso.mjs`, ~40 MB: no carga pdf.js), medición REAL de memoria (ps en macOS, /proc en Linux) y SIGKILL de verdad.
// Se afirma POR QUÉ murió («murió por X»), nunca «en menos de N ms»; los límites son pequeños para que cada caso dure ~1 s. En SERIE.
import { spawn } from "node:child_process";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { configNucleoPdf } from "./configNucleo";
import { construirEntornoHijo } from "./entornoHijo";
import { depsReales, ejecutarHijoUnaVez, type DepsEjecutor, type HijoLike, type OpcionesEjecutor } from "./ejecutorHijo";

const falso = join(__dirname, "__fixtures__", "hijoFalso.mjs");
const vivo = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
/** Todo hijo lanzado en este archivo: si una prueba falla a medias, no debe quedar un proceso vivo (p. ej. un bucle que consume CPU). */
const lanzados: number[] = [];
afterAll(() => {
  for (const p of lanzados) {
    try {
      process.kill(p, "SIGKILL");
    } catch {
      /* ya había muerto */
    }
  }
});
function conPid() {
  const pids: number[] = [];
  const deps: DepsEjecutor = {
    ...depsReales,
    lanzar: (e, a, env) => {
      const h = spawn(e, a, { env: env as NodeJS.ProcessEnv, stdio: ["pipe", "pipe", "pipe"] }) as unknown as HijoLike;
      if (h.pid) (pids.push(h.pid), lanzados.push(h.pid));
      return h;
    },
  };
  return { deps, pids };
}
const opciones = (modo: string | null, sobre: Partial<OpcionesEjecutor> = {}): OpcionesEjecutor => ({
  ejecutable: process.execPath,
  args: modo === null ? [falso] : [falso, modo],
  entorno: construirEntornoHijo({}),
  config: configNucleoPdf(),
  topeMb: 2000,
  tiempoMaxMs: 8_000,
  arranqueMaxMs: 8_000,
  sondeoMs: 50,
  salidaMaxBytes: 100_000,
  stderrMaxBytes: 1024,
  fallosMedicionMax: 3,
  esperaCierreMs: 500,
  ...sobre,
});
const correr = (modo: string, sobre: Partial<OpcionesEjecutor> = {}) => {
  const c = conPid();
  return ejecutarHijoUnaVez(Buffer.from(modo), opciones(null, sobre), c.deps).then((s) => ({ s, pids: c.pids }));
};

describe.sequential("hijo falso REAL: el vigilante corta lo que corta y el proceso muere de verdad", () => {
  it("camino feliz: responde y sale", async () => {
    const { s, pids } = await correr("ok");
    expect(s).toMatchObject({ tipo: "resultado", resultado: { ok: true, texto: "texto de prueba" } });
    expect(s.picoMb).toBeGreaterThanOrEqual(0);
    expect(vivo(pids[0])).toBe(false);
  });
  it("un bucle que BLOQUEA el hilo del hijo se corta por tiempo (el reloj vive en el padre)", async () => {
    const { s, pids } = await correr("bucle", { tiempoMaxMs: 600 });
    expect(s).toMatchObject({ tipo: "muerte", causa: "tiempo" });
    expect(vivo(pids[0])).toBe(false);
  });
  it("la memoria que crece se corta por memoria, con la medición real del sistema", async () => {
    const { s, pids } = await correr("memoria", { topeMb: 150, tiempoMaxMs: 20_000 });
    expect(s).toMatchObject({ tipo: "muerte", causa: "memoria" });
    expect(s.picoMb).toBeGreaterThan(150);
    expect(vivo(pids[0])).toBe(false);
  });
  it("una salida desmedida se corta por salida", async () => {
    const { s, pids } = await correr("salida", { tiempoMaxMs: 20_000 });
    expect(s).toMatchObject({ tipo: "muerte", causa: "salida" });
    expect(vivo(pids[0])).toBe(false);
  });
  it("sin salir tras responder: se conserva el resultado y se mata", async () => {
    const { s, pids } = await correr("no_sale", { esperaCierreMs: 300 });
    expect(s.tipo).toBe("resultado");
    expect(vivo(pids[0])).toBe(false);
  });
  it("el hijo avisa de su propia falta de memoria", async () => expect((await correr("fallo_memoria")).s).toMatchObject({ tipo: "muerte", causa: "memoria" }));
  it("V8 sin heap en stderr → memoria", async () => expect((await correr("heap")).s).toMatchObject({ tipo: "muerte", causa: "memoria" }));
  it("O1: la frase de V8 al principio o al final de un stderr LARGO se reconoce (cabeza y cola); solo en medio se pierde", async () => {
    expect((await correr("heap_cabeza")).s).toMatchObject({ tipo: "muerte", causa: "memoria" });
    expect((await correr("heap_cola")).s).toMatchObject({ tipo: "muerte", causa: "memoria" });
    // Límite declarado: en medio de más de 4 KB queda fuera de lo guardado; se clasifica «otro» (un reintento) y no cuenta para el freno.
    expect((await correr("heap_en_medio")).s).toMatchObject({ tipo: "muerte", causa: "otro" });
  });
  it("sale con código 3 sin responder → otro", async () => expect((await correr("muere_despues")).s).toMatchObject({ tipo: "muerte", causa: "otro" }));
  it("una señal ajena (SIGKILL a sí mismo, como el OOM del sistema) → otro, y la CLASE de la señal queda en el resultado", async () => expect((await correr("senal")).s).toMatchObject({ tipo: "muerte", causa: "otro", senal: "SIGKILL" }));
  it("basura en vez del protocolo → otro; resultado con forma inválida → otro", async () => {
    expect((await correr("basura")).s).toMatchObject({ tipo: "muerte", causa: "otro" });
    expect((await correr("resultado_invalido")).s).toMatchObject({ tipo: "muerte", causa: "otro" });
  });
  it("un stderr enorme no rompe nada", async () => expect((await correr("escribe_en_stderr")).s.tipo).toBe("resultado"));
  it("muerte antes de «listo», no_disponible y basura antes de «listo» son infraestructura", async () => {
    const c = conPid();
    const casos: [string, string][] = [
      ["muere_antes", "antes_de_listo"],
      ["no_disponible", "lector_no_disponible"],
      ["sin_listo_basura", "antes_de_listo"],
    ];
    for (const [modo, motivo] of casos) expect(await ejecutarHijoUnaVez(Buffer.from("x"), opciones(modo), c.deps), modo).toMatchObject({ tipo: "infra", motivo });
  });
  it("un ejecutable que no existe es infraestructura (no_lanzado)", async () => {
    const r = await ejecutarHijoUnaVez(Buffer.from("x"), { ...opciones("ok"), ejecutable: join(__dirname, "no-existe-este-ejecutable") }, depsReales);
    expect(r).toMatchObject({ tipo: "infra", motivo: "no_lanzado" });
  });
  it("el hijo NO hereda variables del padre: solo la lista blanca (secretos sintéticos y NODE_OPTIONS no llegan)", async () => {
    const entorno = construirEntornoHijo({ NODE_OPTIONS: "--max-old-space-size=1", ANTHROPIC_API_KEY: "sk-sintetico", INTERNAL_API_SECRET: "x", LANG: "C" });
    const c = conPid();
    // El «hijo» responde con los nombres de las variables que recibió: se afirma por la forma del resultado.
    const r = await ejecutarHijoUnaVez(Buffer.from("env"), { ...opciones(null, { config: configNucleoPdf() }), args: [falso, "env"], entorno }, c.deps);
    expect(r.tipo).toBe("resultado");
    // macOS agrega por su cuenta `__CF_USER_TEXT_ENCODING`; de las nuestras, SOLO la lista blanca.
    if (r.tipo === "resultado" && r.resultado.ok) {
      const nombres = r.resultado.texto.split(",").filter((n) => n !== "__CF_USER_TEXT_ENCODING");
      expect(nombres).toEqual(["LANG"]);
    }
  });
});
