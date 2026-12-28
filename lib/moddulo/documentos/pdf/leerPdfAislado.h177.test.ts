// lib/moddulo/documentos/pdf/leerPdfAislado.h177.test.ts
// H-V177 (decidido por Raúl, opción 3; 1a-1c-3b): DOS intentos seguidos que mueren «por otro motivo» cuentan como UN golpe para el freno. Un solo «otro» NO cuenta (se reintenta),
// y un «otro» seguido de un resultado correcto devuelve ese resultado (no hay rechazo ni golpe). Ejecutor simulado: no lanza procesos.
import { describe, expect, it, vi } from "vitest";
import { leerPdfAislado } from "./leerPdfAislado";
import type { OpcionesEjecutor, SalidaUnaVez } from "./ejecutorHijo";

const OK = { ok: true as const, estado: "listo" as const, texto: "hola", paginas: 2, avisos: [] };
const res = (resultado: unknown): SalidaUnaVez => ({ tipo: "resultado", resultado: resultado as never, picoMb: 600, ms: 900 });
const muerte = (causa: "tiempo" | "memoria" | "salida" | "otro", senal?: string): SalidaUnaVez => ({ tipo: "muerte", causa, picoMb: 950, ms: 12_000, ...(senal ? { senal } : {}) });
const infra: SalidaUnaVez = { tipo: "infra", motivo: "antes_de_listo", picoMb: 0, ms: 5 };
const bytes = Buffer.from("%PDF-1.4 sintetico");
const sin = { memoria: { constrainedBytes: () => undefined, cgroupBytes: () => undefined, totalBytes: () => undefined, rssPadreMb: () => 300 } };
const con = (...salidas: SalidaUnaVez[]) => {
  const cola = [...salidas];
  const ejecutar = vi.fn(async (_b: Buffer, _o: OpcionesEjecutor) => {
    const s = cola.shift();
    if (!s) throw new Error("más intentos de los esperados");
    return s;
  });
  return { ejecutar, deps: { ...sin, ejecutar, registrar: () => undefined } };
};

describe("H-V177: aborto nativo sin la frase de V8 (SIGABRT sin evidencia = «otro»)", () => {
  it("DOS «otro» seguidos → rechazo terminal y SÍ cuenta para el freno (un golpe)", async () => {
    const c = con(muerte("otro", "SIGABRT"), muerte("otro", "SIGABRT"));
    expect(await leerPdfAislado(bytes, c.deps)).toEqual({ ok: false, motivo: "pdf_excede_limites", causa: "otro", cuentaParaFreno: true });
    expect(c.ejecutar).toHaveBeenCalledTimes(2);
  });
  it("UN solo «otro» no es terminal ni cuenta: se reintenta; si el segundo intento cae en infraestructura no hay rechazo ni golpe (error interno)", async () => {
    const c = con(muerte("otro"), infra);
    await expect(leerPdfAislado(bytes, c.deps)).rejects.toMatchObject({ name: "LectorPdfNoDisponible" });
    expect(c.ejecutar).toHaveBeenCalledTimes(2);
  });
  it("un «otro» seguido de un resultado correcto devuelve el resultado: ni rechazo ni golpe", async () => {
    const c = con(muerte("otro"), res(OK));
    const r = await leerPdfAislado(bytes, c.deps);
    expect(r).toMatchObject({ ok: true, estado: "listo" });
    expect(JSON.stringify(r)).not.toMatch(/cuentaParaFreno|pdf_excede_limites/);
  });
  it("un «otro» seguido de una muerte del vigilante cuenta UN golpe (la causa de la última muerte), no dos", async () => {
    expect(await leerPdfAislado(bytes, con(muerte("otro"), muerte("tiempo")).deps)).toMatchObject({ causa: "tiempo", cuentaParaFreno: true });
  });
  it("EXPLÍCITO: con UN solo intento posible (sin reintento) un «otro» NO cuenta; una muerte del vigilante sí, también con un solo intento", async () => {
    const solo = (...s: SalidaUnaVez[]) => { const c = con(...s); return { ...c, deps: { ...c.deps, reintentos: 0 } }; };
    let c = solo(muerte("otro", "SIGABRT"));
    expect(await leerPdfAislado(bytes, c.deps)).toEqual({ ok: false, motivo: "pdf_excede_limites", causa: "otro", cuentaParaFreno: false });
    expect(c.ejecutar).toHaveBeenCalledTimes(1);
    c = solo(muerte("tiempo"));
    expect(await leerPdfAislado(bytes, c.deps)).toMatchObject({ causa: "tiempo", cuentaParaFreno: true });
  });
  it("una muerte del vigilante a la primera cuenta UN golpe y NO se reintenta", async () => {
    const c = con(muerte("memoria"));
    expect(await leerPdfAislado(bytes, c.deps)).toMatchObject({ causa: "memoria", cuentaParaFreno: true });
    expect(c.ejecutar).toHaveBeenCalledTimes(1);
  });
});
