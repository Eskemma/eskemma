// lib/moddulo/documentos/pdf/ejecutorHijo.mock.test.ts
// El ejecutor con un proceso SIMULADO, un reloj controlado y una medición de memoria guionizada: cada desenlace sin lanzar nada.
import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { ejecutarHijoUnaVez, senalParaLog, type DepsEjecutor, type HijoLike, type OpcionesEjecutor } from "./ejecutorHijo";
import { configNucleoPdf } from "./configNucleo";

class HijoFalso extends EventEmitter implements HijoLike {
  pid? = 4242;
  escrito: Buffer[] = [];
  terminado = false;
  senales: string[] = [];
  stdinCerrado = false;
  stdin = {
    write: (d: Buffer | string) => (this.escrito.push(Buffer.from(d)), true),
    end: () => (this.stdinCerrado = true),
    on: () => this.stdin,
  };
  out = new EventEmitter();
  err = new EventEmitter();
  stdout = { on: (e: "data", f: (c: Buffer) => void) => this.out.on(e, f) };
  stderr = { on: (e: "data", f: (c: Buffer) => void) => this.err.on(e, f) };
  kill(s?: NodeJS.Signals) {
    this.senales.push(s ?? "SIGTERM");
    this.cerrar(null, s ?? "SIGTERM");
    return true;
  }
  cerrar(codigo: number | null, senal: string | null = null) {
    if (this.terminado) return;
    this.terminado = true;
    this.emit("close", codigo, senal);
  }
  linea(o: unknown) {
    this.out.emit("data", Buffer.from(`${typeof o === "string" ? o : JSON.stringify(o)}\n`));
  }
}

const OK = { ok: true, estado: "listo", texto: "hola", paginas: 1, avisos: [] };
const opciones = (sobre: Partial<OpcionesEjecutor> = {}): OpcionesEjecutor => ({
  ejecutable: "node",
  args: ["hijo.mjs"],
  entorno: {},
  config: configNucleoPdf(),
  topeMb: 900,
  tiempoMaxMs: 12_000,
  arranqueMaxMs: 8_000,
  sondeoMs: 100,
  salidaMaxBytes: 1000,
  stderrMaxBytes: 64,
  fallosMedicionMax: 3,
  esperaCierreMs: 50,
  ...sobre,
});
function montaje(rss: (n: number) => number | null | Promise<number | null> = () => 100) {
  const hijo = new HijoFalso();
  let t = 0;
  let sondeos = 0;
  let tick: () => void = () => undefined;
  let lanzado = 0;
  const deps: DepsEjecutor = {
    lanzar: () => (lanzado++, hijo),
    medirRssMb: async () => rss(++sondeos),
    ahora: () => t,
    programar: (f) => ((tick = f), () => undefined),
  };
  const avanzar = async (ms: number) => {
    t += ms;
    tick();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
  };
  return { hijo, deps, avanzar, lanzado: () => lanzado, sondeos: () => sondeos };
}
const bytes = Buffer.from("%PDF-1.4 sintetico");

describe("camino feliz", () => {
  it("espera «listo», manda la cabecera (config) y los bytes, y devuelve el resultado", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    expect(m.hijo.escrito).toHaveLength(0); // NADA antes de «listo»
    m.hijo.linea({ t: "listo" });
    const cab = JSON.parse(m.hijo.escrito[0].toString().trim());
    expect(cab).toEqual({ config: configNucleoPdf(), bytes: bytes.length });
    expect(m.hijo.escrito[1].equals(bytes)).toBe(true);
    expect(m.hijo.stdinCerrado).toBe(true);
    m.hijo.linea({ t: "resultado", r: OK });
    m.hijo.cerrar(0);
    expect(await p).toMatchObject({ tipo: "resultado", resultado: OK });
    expect(m.hijo.senales).toEqual([]);
  });
  it("un resultado de dominio (p. ej. protegido) NO es una muerte", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.linea({ t: "resultado", r: { ok: false, motivo: "tope_caracteres" } });
    m.hijo.cerrar(0);
    expect(await p).toMatchObject({ tipo: "resultado", resultado: { ok: false, motivo: "tope_caracteres" } });
  });
  it("si el hijo no sale solo tras responder, se mata y el resultado se conserva", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ esperaCierreMs: 10 }), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.linea({ t: "resultado", r: OK });
    expect(await p).toMatchObject({ tipo: "resultado" });
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
  });
  it("las líneas partidas en trozos se juntan", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ salidaMaxBytes: 10_000 }), m.deps);
    const texto = `${JSON.stringify({ t: "listo" })}\n`;
    m.hijo.out.emit("data", Buffer.from(texto.slice(0, 4)));
    expect(m.hijo.escrito).toHaveLength(0);
    m.hijo.out.emit("data", Buffer.from(texto.slice(4)));
    expect(m.hijo.escrito.length).toBeGreaterThan(0);
    m.hijo.linea({ t: "resultado", r: OK });
    m.hijo.cerrar(0);
    expect(await p).toMatchObject({ tipo: "resultado" });
  });
});

describe("causas que provoca NUESTRO vigilante (terminales)", () => {
  it("tiempo: pasa del tiempo de lectura → SIGKILL y causa tiempo", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ tiempoMaxMs: 1000 }), m.deps);
    m.hijo.linea({ t: "listo" });
    await m.avanzar(900);
    expect(m.hijo.senales).toEqual([]);
    await m.avanzar(200);
    expect(await p).toMatchObject({ tipo: "muerte", causa: "tiempo" });
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
  });
  it("el tiempo de lectura cuenta desde «listo», no desde el lanzamiento", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ tiempoMaxMs: 1000, arranqueMaxMs: 5000 }), m.deps);
    await m.avanzar(3000); // arrancando
    m.hijo.linea({ t: "listo" });
    await m.avanzar(900);
    expect(m.hijo.senales).toEqual([]);
    m.hijo.linea({ t: "resultado", r: OK });
    m.hijo.cerrar(0);
    expect(await p).toMatchObject({ tipo: "resultado" });
  });
  it("memoria: un sondeo por encima del tope → SIGKILL y causa memoria, con el pico", async () => {
    const m = montaje((n) => (n < 3 ? 600 : 950));
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    await m.avanzar(100);
    await m.avanzar(100);
    expect(m.hijo.senales).toEqual([]);
    await m.avanzar(100);
    expect(await p).toMatchObject({ tipo: "muerte", causa: "memoria", picoMb: 950 });
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
  });
  it("memoria: justo EN el tope no se mata; un MB más sí", async () => {
    const a = montaje(() => 900);
    const pa = ejecutarHijoUnaVez(bytes, opciones(), a.deps);
    a.hijo.linea({ t: "listo" });
    await a.avanzar(100);
    expect(a.hijo.senales).toEqual([]);
    a.hijo.linea({ t: "resultado", r: OK });
    a.hijo.cerrar(0);
    await pa;
    const b = montaje(() => 901);
    const pb = ejecutarHijoUnaVez(bytes, opciones(), b.deps);
    b.hijo.linea({ t: "listo" });
    await b.avanzar(100);
    expect(await pb).toMatchObject({ tipo: "muerte", causa: "memoria" });
  });
  it("salida: escribir más del máximo → SIGKILL y causa salida", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ salidaMaxBytes: 100 }), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.out.emit("data", Buffer.alloc(200, 97));
    expect(await p).toMatchObject({ tipo: "muerte", causa: "salida" });
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
  });
  it("el hijo avisa que se quedó sin memoria (RangeError) → causa memoria", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.linea({ t: "fallo", clase: "memoria" });
    expect(await p).toMatchObject({ tipo: "muerte", causa: "memoria" });
  });
  it("V8 sin heap (stderr) tras recibir el documento → causa memoria: es NUESTRO tope de heap", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.err.emit("data", Buffer.from("FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory"));
    m.hijo.cerrar(null, "SIGABRT");
    expect(await p).toMatchObject({ tipo: "muerte", causa: "memoria" });
  });
});

describe("«otro»: una muerte que NO provocó nuestro vigilante", () => {
  it("código distinto de 0 sin respuesta", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.cerrar(3);
    expect(await p).toMatchObject({ tipo: "muerte", causa: "otro" });
    expect(m.hijo.senales).toEqual([]); // no lo matamos nosotros
  });
  it("una señal que no enviamos (p. ej. el OOM del sistema)", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.cerrar(null, "SIGKILL");
    expect(await p).toMatchObject({ tipo: "muerte", causa: "otro" });
  });
  it("salir con código 0 pero sin respuesta del protocolo", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.cerrar(0);
    expect(await p).toMatchObject({ tipo: "muerte", causa: "otro" });
  });
  it("dato no confiable tras «listo» (JSON mal formado, cuerpo inválido, línea fuera de orden) nunca se parsea a ciegas", async () => {
    for (const mala of ["esto no es json", { t: "resultado", r: { ok: true, estado: "listo", texto: 42, paginas: 1, avisos: [] } }, { t: "listo" }, { t: "no_disponible" }]) {
      const m = montaje();
      const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
      m.hijo.linea({ t: "listo" });
      m.hijo.linea(mala);
      expect(await p, JSON.stringify(mala)).toMatchObject({ tipo: "muerte", causa: "otro" });
    }
  });
  it("una segunda respuesta después del resultado también es dato no confiable", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.linea({ t: "resultado", r: OK });
    m.hijo.linea({ t: "resultado", r: OK });
    expect(await p).toMatchObject({ tipo: "muerte", causa: "otro" });
  });
});

describe("infraestructura: NO es culpa del archivo", () => {
  it("no se pudo lanzar (lanzar lanza)", async () => {
    const m = montaje();
    m.deps.lanzar = () => {
      throw new Error("EACCES");
    };
    expect(await ejecutarHijoUnaVez(bytes, opciones(), m.deps)).toMatchObject({ tipo: "infra", motivo: "no_lanzado" });
  });
  it("evento de error al lanzar (ENOENT)", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.emit("error", new Error("ENOENT"));
    expect(await p).toMatchObject({ tipo: "infra", motivo: "no_lanzado" });
  });
  it("muerte ANTES de «listo»", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.cerrar(1);
    expect(await p).toMatchObject({ tipo: "infra", motivo: "antes_de_listo" });
    expect(m.hijo.escrito).toHaveLength(0);
  });
  it("basura antes de «listo»", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea("esto no es el protocolo");
    expect(await p).toMatchObject({ tipo: "infra", motivo: "antes_de_listo" });
  });
  it("una respuesta antes de «listo» está fuera de orden", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "resultado", r: OK });
    expect(await p).toMatchObject({ tipo: "infra", motivo: "antes_de_listo" });
  });
  it("la librería no se pudo cargar en el hijo", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "no_disponible" });
    expect(await p).toMatchObject({ tipo: "infra", motivo: "lector_no_disponible" });
  });
  it("tarda demasiado en decir «listo»", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ arranqueMaxMs: 1000 }), m.deps);
    await m.avanzar(1100);
    expect(await p).toMatchObject({ tipo: "infra", motivo: "arranque_lento" });
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
  });
  it("la memoria no se puede medir (3 sondeos seguidos) → se mata y falla CERRADO", async () => {
    const m = montaje(() => null);
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    await m.avanzar(100);
    await m.avanzar(100);
    expect(m.hijo.senales).toEqual([]);
    await m.avanzar(100);
    expect(await p).toMatchObject({ tipo: "infra", motivo: "sin_medicion" });
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
  });
  it("una medición que falla de vez en cuando se tolera (el contador se reinicia con una buena)", async () => {
    const m = montaje((n) => (n % 3 === 0 ? 120 : null));
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    for (let i = 0; i < 7; i++) await m.avanzar(100);
    expect(m.hijo.senales).toEqual([]);
    m.hijo.linea({ t: "resultado", r: OK });
    m.hijo.cerrar(0);
    expect(await p).toMatchObject({ tipo: "resultado" });
  });
  it("por encima del tope ANTES de «listo» es infraestructura (tope incompatible), no culpa del archivo", async () => {
    const m = montaje(() => 950);
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    await m.avanzar(100);
    expect(await p).toMatchObject({ tipo: "infra", motivo: "sin_memoria" });
  });
});

describe("vigilancia", () => {
  it("un sondeo lento no se solapa con el siguiente", async () => {
    let enCurso = 0;
    let maximo = 0;
    const m = montaje(async () => {
      enCurso++;
      maximo = Math.max(maximo, enCurso);
      await new Promise((r) => setTimeout(r, 20));
      enCurso--;
      return 100;
    });
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    for (let i = 0; i < 5; i++) {
      await m.avanzar(100);
    }
    expect(maximo).toBe(1);
    m.hijo.linea({ t: "resultado", r: OK });
    m.hijo.cerrar(0);
    await p;
  });
  it("tras decidir la muerte no se vuelve a medir ni a matar", async () => {
    const m = montaje(() => 2000);
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    await m.avanzar(100);
    await p;
    const n = m.sondeos();
    await m.avanzar(100);
    await m.avanzar(100);
    expect(m.sondeos()).toBe(n);
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
  });
  it("el stderr se acota (no crece sin límite) y nunca llega al resultado", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ stderrMaxBytes: 16 }), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.err.emit("data", Buffer.alloc(100_000, 120));
    m.hijo.linea({ t: "resultado", r: OK });
    m.hijo.cerrar(0);
    const r = await p;
    expect(r.tipo).toBe("resultado");
    expect(JSON.stringify(r)).not.toContain("xxxx");
  });
});

describe("O1: stderr con CABEZA y COLA (la frase de V8 puede quedar fuera de la cola)", () => {
  const FRASE = "heap out of memory";
  const largo = (antes: number, despues: number) => Buffer.from(`${"x".repeat(antes)}${FRASE}${"y".repeat(despues)}`);
  it("la frase al PRINCIPIO de un stderr largo (el rastro nativo va después) → memoria", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ stderrMaxBytes: 64 }), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.err.emit("data", largo(0, 5000));
    m.hijo.cerrar(null, "SIGABRT");
    expect(await p).toMatchObject({ tipo: "muerte", causa: "memoria", senal: "SIGABRT" });
  });
  it("la frase al FINAL → memoria (como antes)", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ stderrMaxBytes: 64 }), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.err.emit("data", largo(5000, 0));
    m.hijo.cerrar(134);
    expect(await p).toMatchObject({ tipo: "muerte", causa: "memoria" });
  });
  it("la frase partida en varios trozos de stderr, al principio, también se reconoce", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ stderrMaxBytes: 64 }), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.err.emit("data", Buffer.from("heap out"));
    m.hijo.err.emit("data", Buffer.from(` of memory${"z".repeat(4000)}`));
    m.hijo.cerrar(null, "SIGABRT");
    expect(await p).toMatchObject({ tipo: "muerte", causa: "memoria" });
  });
  it("lo guardado está ACOTADO: la frase solo en medio de un stderr enorme se pierde y se clasifica «otro» (límite declarado)", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones({ stderrMaxBytes: 64 }), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.err.emit("data", largo(5000, 5000));
    m.hijo.cerrar(134);
    expect(await p).toMatchObject({ tipo: "muerte", causa: "otro" });
  });
  it("SIGABRT SIN la frase reconocida → «otro» (con su reintento), con la señal en el resultado (clase, no contenido)", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.err.emit("data", Buffer.from("secreto-sintetico: algo raro que no es la frase de V8"));
    m.hijo.cerrar(null, "SIGABRT");
    const r = await p;
    expect(r).toMatchObject({ tipo: "muerte", causa: "otro", senal: "SIGABRT" });
    expect(JSON.stringify(r)).not.toContain("secreto-sintetico");
    expect(m.hijo.senales).toEqual([]); // no lo matamos nosotros
  });
  it("senalParaLog: solo la CLASE de la señal; cualquier otra cosa se reduce a «otra»", () => {
    expect(senalParaLog("SIGABRT")).toBe("SIGABRT");
    expect(senalParaLog("SIGKILL")).toBe("SIGKILL");
    expect(senalParaLog("algo/raro con secreto")).toBe("otra");
    expect(senalParaLog(null)).toBeUndefined();
    expect(senalParaLog("")).toBeUndefined();
  });
});

describe("O2: un evento «error» del proceso DESPUÉS de «listo» mata al hijo (SIGKILL) antes de cerrar", () => {
  it("tras «listo» y sin respuesta: SIGKILL y muerte «otro» (la fase real: ya había empezado), nunca infra/antes_de_listo", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.emit("error", new Error("EPIPE"));
    expect(await p).toMatchObject({ tipo: "muerte", causa: "otro" });
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
    expect(m.hijo.terminado).toBe(true);
  });
  it("tras «listo» NO cierra antes de que el proceso muera: espera su cierre (con tope)", async () => {
    const m = montaje();
    m.hijo.kill = function (this: HijoFalso, s?: NodeJS.Signals) {
      this.senales.push(s ?? "SIGTERM");
      return true; // el proceso tarda en morir
    } as never;
    let resuelto = false;
    const p = ejecutarHijoUnaVez(bytes, opciones({ esperaCierreMs: 40 }), m.deps).then((r) => ((resuelto = true), r));
    m.hijo.linea({ t: "listo" });
    m.hijo.emit("error", new Error("x"));
    await new Promise((r) => setImmediate(r));
    expect(resuelto).toBe(false);
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
    expect(await p).toMatchObject({ tipo: "muerte", causa: "otro" });
  });
  it("tras la respuesta: el resultado se conserva y el hijo se mata igual", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.linea({ t: "resultado", r: OK });
    m.hijo.emit("error", new Error("x"));
    expect(m.hijo.senales).toContain("SIGKILL");
    m.hijo.cerrar(0);
    expect(await p).toMatchObject({ tipo: "resultado" });
  });
  it("ANTES de «listo» sigue siendo infraestructura (no_lanzado) y también intenta matar", async () => {
    const m = montaje();
    const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.emit("error", new Error("ENOENT"));
    expect(await p).toMatchObject({ tipo: "infra", motivo: "no_lanzado" });
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
  });
  it("un kill que lanza no rompe nada", async () => {
    const m = montaje();
    m.hijo.kill = (() => {
      throw new Error("ESRCH");
    }) as never;
    const p = ejecutarHijoUnaVez(bytes, opciones({ esperaCierreMs: 20 }), m.deps);
    m.hijo.linea({ t: "listo" });
    m.hijo.emit("error", new Error("x"));
    expect(await p).toMatchObject({ tipo: "muerte", causa: "otro" });
  });
});
