// lib/moddulo/documentos/pdf/ejecutorHijo.primeraDecision.test.ts
// 1a-1c-3a (observación B): una vez que NUESTRO vigilante decidió tiempo/memoria/salida (o infraestructura) y mató al hijo, un evento `error` posterior del proceso NO cambia la causa
// (la primera decisión gana). Proceso simulado y reloj controlado; el `kill` NO cierra solo (el proceso tarda en morir: ahí es donde llega el `error`).
import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { configNucleoPdf } from "./configNucleo";
import { ejecutarHijoUnaVez, type DepsEjecutor, type HijoLike, type OpcionesEjecutor } from "./ejecutorHijo";

class Hijo extends EventEmitter implements HijoLike {
  pid? = 99;
  senales: string[] = [];
  out = new EventEmitter();
  err = new EventEmitter();
  stdin = { write: () => true, end: () => undefined, on: () => this.stdin };
  stdout = { on: (e: "data", f: (c: Buffer) => void) => this.out.on(e, f) };
  stderr = { on: (e: "data", f: (c: Buffer) => void) => this.err.on(e, f) };
  kill(s?: NodeJS.Signals) { this.senales.push(s ?? "SIGTERM"); return true; } // NO cierra: el proceso tarda en morir
  linea(o: unknown) { this.out.emit("data", Buffer.from(`${JSON.stringify(o)}\n`)); }
}
const opciones = (): OpcionesEjecutor => ({ ejecutable: "node", args: ["h.mjs"], entorno: {}, config: configNucleoPdf(), topeMb: 900, tiempoMaxMs: 12_000, arranqueMaxMs: 8_000, sondeoMs: 100, salidaMaxBytes: 1000, stderrMaxBytes: 64, fallosMedicionMax: 3, esperaCierreMs: 30 });
function montaje(rss: number) {
  const hijo = new Hijo(); let t = 0; let tick: () => void = () => undefined;
  const deps: DepsEjecutor = { lanzar: () => hijo, medirRssMb: async () => rss, ahora: () => t, programar: (f) => ((tick = f), () => undefined) };
  const avanzar = async (ms: number) => { t += ms; tick(); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); };
  return { hijo, deps, avanzar };
}
const bytes = Buffer.from("%PDF-1.4 sintetico");

describe("B: la primera decisión del vigilante gana sobre un `error` posterior del proceso", () => {
  it("tiempo + error posterior → muerte por tiempo (no «otro»)", async () => {
    const m = montaje(100); const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" }); await m.avanzar(12_001);
    expect(m.hijo.senales).toEqual(["SIGKILL"]);
    m.hijo.emit("error", new Error("EPERM")); m.hijo.emit("close", null, "SIGKILL");
    expect(await p).toMatchObject({ tipo: "muerte", causa: "tiempo" });
  });
  it("memoria (por RSS) + error posterior → muerte por memoria", async () => {
    const m = montaje(950); const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" }); await m.avanzar(100);
    m.hijo.emit("error", new Error("EPERM")); m.hijo.emit("close", null, "SIGKILL");
    expect(await p).toMatchObject({ tipo: "muerte", causa: "memoria" });
  });
  it("memoria (el hijo avisa «fallo») + error posterior → memoria", async () => {
    const m = montaje(100); const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" }); m.hijo.linea({ t: "fallo", clase: "memoria" });
    m.hijo.emit("error", new Error("x")); m.hijo.emit("close", null, "SIGKILL");
    expect(await p).toMatchObject({ tipo: "muerte", causa: "memoria" });
  });
  it("salida desmedida + error posterior → muerte por salida", async () => {
    const m = montaje(100); const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" }); m.hijo.out.emit("data", Buffer.alloc(1500, 0x41));
    m.hijo.emit("error", new Error("x")); m.hijo.emit("close", null, "SIGKILL");
    expect(await p).toMatchObject({ tipo: "muerte", causa: "salida" });
  });
  it("antes de «listo»: arranque lento (infraestructura) + error posterior → sigue siendo arranque_lento, no no_lanzado", async () => {
    const m = montaje(100); const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    await m.avanzar(8_001);
    m.hijo.emit("error", new Error("x")); m.hijo.emit("close", null, "SIGKILL");
    expect(await p).toMatchObject({ tipo: "infra", motivo: "arranque_lento" });
  });
  it("el error llega ANTES de que el proceso cierre y el cierre llega después: el resultado no cambia y se resuelve una sola vez", async () => {
    const m = montaje(100); let veces = 0; const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps).then((r) => (veces++, r));
    m.hijo.linea({ t: "listo" }); await m.avanzar(12_001);
    m.hijo.emit("error", new Error("a")); m.hijo.emit("error", new Error("b"));
    expect(await p).toMatchObject({ causa: "tiempo" }); m.hijo.emit("close", 1, null); await new Promise((r) => setImmediate(r));
    expect(veces).toBe(1);
  });
  it("control: un `error` SIN decisión previa tras «listo» sí es «otro» (la regla no se volvió ciega)", async () => {
    const m = montaje(100); const p = ejecutarHijoUnaVez(bytes, opciones(), m.deps);
    m.hijo.linea({ t: "listo" }); m.hijo.emit("error", new Error("x"));
    expect(await p).toMatchObject({ tipo: "muerte", causa: "otro" });
  });
});
