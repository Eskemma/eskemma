// lib/moddulo/documentos/pdf/leerPdfAislado.test.ts
// La capa de decisión (reintento, terminal o infraestructura, tope dinámico, registro) con el ejecutor SIMULADO: no lanza procesos.
import { describe, expect, it, vi } from "vitest";
import { PDF_HIJO_RSS_MAX_MB } from "../constantes";
import { LectorPdfNoDisponible } from "../extraerPdf";
import { leerPdfAislado } from "./leerPdfAislado";
import type { OpcionesEjecutor, SalidaUnaVez } from "./ejecutorHijo";

const OK = { ok: true as const, estado: "listo" as const, texto: "hola", paginas: 2, avisos: [] };
const res = (resultado: unknown): SalidaUnaVez => ({ tipo: "resultado", resultado: resultado as never, picoMb: 600, ms: 900 });
const muerte = (causa: "tiempo" | "memoria" | "salida" | "otro"): SalidaUnaVez => ({ tipo: "muerte", causa, picoMb: 950, ms: 12_000 });
const infra = (motivo: "no_lanzado" | "antes_de_listo" | "sin_medicion" | "lector_no_disponible" | "arranque_lento" | "sin_memoria"): SalidaUnaVez => ({ tipo: "infra", motivo, picoMb: 0, ms: 5 });
const bytes = Buffer.from("%PDF-1.4 sintetico");
const sin = { memoria: { constrainedBytes: () => undefined, cgroupBytes: () => undefined, totalBytes: () => undefined, rssPadreMb: () => 300 } };
function con(...salidas: SalidaUnaVez[]) {
  const cola = [...salidas];
  const opciones: OpcionesEjecutor[] = [];
  const ejecutar = vi.fn(async (_b: Buffer, o: OpcionesEjecutor) => {
    opciones.push(o);
    const s = cola.shift();
    if (!s) throw new Error("más intentos de los esperados");
    return s;
  });
  const lineas: string[] = [];
  return { ejecutar, opciones, lineas, deps: { ...sin, ejecutar, registrar: (l: string) => lineas.push(l) } };
}

describe("lectura normal", () => {
  it("un PDF con texto devuelve lo de siempre, con los avisos con su texto en español", async () => {
    const c = con(res({ ...OK, avisos: [{ codigo: "paginas_sin_texto", cantidad: 1 }] }));
    const r = await leerPdfAislado(bytes, c.deps);
    expect(r).toMatchObject({ ok: true, estado: "listo", texto: "hola", paginas: 2 });
    if (r.ok) expect(r.avisos[0]).toMatchObject({ codigo: "paginas_sin_texto", cantidad: 1 });
    if (r.ok) expect(r.avisos[0].texto.length).toBeGreaterThan(10);
    expect(c.ejecutar).toHaveBeenCalledTimes(1);
  });
  it("los rechazos de DOMINIO conservan sus códigos de siempre (nunca pdf_excede_limites)", async () => {
    for (const motivo of ["protegido", "pdf_danado", "tope_caracteres", "escaneo_largo"]) {
      const c = con(res({ ok: false, motivo }));
      expect(await leerPdfAislado(bytes, c.deps), motivo).toEqual({ ok: false, motivo });
      expect(c.ejecutar).toHaveBeenCalledTimes(1);
    }
  });
  it("un escaneo corto sigue siendo escaneo_pendiente", async () => {
    expect(await leerPdfAislado(bytes, con(res({ ok: true, estado: "escaneo_pendiente", texto: "", paginas: 3, avisos: [] })).deps)).toMatchObject({ ok: true, estado: "escaneo_pendiente", paginas: 3 });
  });
  it("un PDF legítimo con DEMASIADO TEXTO recibe el rechazo de siempre, no «excede límites»", async () => {
    const r = await leerPdfAislado(bytes, con(res({ ok: false, motivo: "tope_caracteres" })).deps);
    expect(r).toEqual({ ok: false, motivo: "tope_caracteres" });
    expect(JSON.stringify(r)).not.toContain("pdf_excede_limites");
  });
});

describe("lo que provoca NUESTRO vigilante es rechazo TERMINAL que cuenta para el freno", () => {
  for (const causa of ["tiempo", "memoria", "salida"] as const) {
    it(`${causa}: pdf_excede_limites, sin reintento, cuentaParaFreno`, async () => {
      const c = con(muerte(causa));
      expect(await leerPdfAislado(bytes, c.deps)).toEqual({ ok: false, motivo: "pdf_excede_limites", causa, cuentaParaFreno: true });
      expect(c.ejecutar).toHaveBeenCalledTimes(1);
    });
  }
});

describe("«otro»: UN reintento con un hijo nuevo; si vuelve a morir es terminal y (H-V177, opción 3) cuenta como UN golpe", () => {
  it("la segunda vez sale bien → resultado normal", async () => {
    const c = con(muerte("otro"), res(OK));
    expect(await leerPdfAislado(bytes, c.deps)).toMatchObject({ ok: true, estado: "listo" });
    expect(c.ejecutar).toHaveBeenCalledTimes(2);
  });
  it("la segunda vez también muere por «otro» → pdf_excede_limites con cuentaParaFreno=true (dos seguidas = UN golpe)", async () => {
    const c = con(muerte("otro"), muerte("otro"));
    expect(await leerPdfAislado(bytes, c.deps)).toEqual({ ok: false, motivo: "pdf_excede_limites", causa: "otro", cuentaParaFreno: true });
    expect(c.ejecutar).toHaveBeenCalledTimes(2);
  });
  it("el reintento que muere por NUESTRO vigilante sí es terminal y sí cuenta (la causa de la última muerte)", async () => {
    const c = con(muerte("otro"), muerte("tiempo"));
    expect(await leerPdfAislado(bytes, c.deps)).toMatchObject({ causa: "tiempo", cuentaParaFreno: true });
  });
  it("el reintento cae en infraestructura → error interno, no rechazo", async () => {
    await expect(leerPdfAislado(bytes, con(muerte("otro"), infra("antes_de_listo")).deps)).rejects.toBeInstanceOf(LectorPdfNoDisponible);
  });
  it("nunca más de UN reintento", async () => {
    const c = con(muerte("otro"), muerte("otro"), res(OK));
    await leerPdfAislado(bytes, c.deps);
    expect(c.ejecutar).toHaveBeenCalledTimes(2);
  });
});

describe("infraestructura: NO es el archivo (el llamador devuelve la subida a pendiente)", () => {
  for (const motivo of ["no_lanzado", "antes_de_listo", "sin_medicion", "lector_no_disponible", "arranque_lento", "sin_memoria"] as const) {
    it(`${motivo} → LectorPdfNoDisponible con el motivo, sin reintento`, async () => {
      const c = con(infra(motivo));
      const e = await leerPdfAislado(bytes, c.deps).catch((x) => x);
      expect(e).toBeInstanceOf(LectorPdfNoDisponible);
      expect((e as LectorPdfNoDisponible).infra).toBe(motivo);
      expect(c.ejecutar).toHaveBeenCalledTimes(1);
    });
  }
  it("NUNCA hay lectura de respaldo en este proceso: si el ejecutor lanza, se propaga y no se lee en proceso", async () => {
    const ejecutar = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(leerPdfAislado(bytes, { ...sin, ejecutar, registrar: () => undefined })).rejects.toThrow("boom");
  });
});

describe("tope de memoria dinámico (no un valor fijo)", () => {
  it("con memoria de sobra, el hijo recibe el MÁXIMO", async () => {
    const c = con(res(OK));
    await leerPdfAislado(bytes, { ...c.deps, memoria: { ...sin.memoria, constrainedBytes: () => 8 * 1024 ** 3 } });
    expect(c.opciones[0].topeMb).toBe(PDF_HIJO_RSS_MAX_MB);
  });
  it("con un límite más estricto el tope baja, y cambia con la memoria del padre", async () => {
    const a = con(res(OK));
    await leerPdfAislado(bytes, { ...a.deps, memoria: { ...sin.memoria, constrainedBytes: () => 1300 * 1024 ** 2, rssPadreMb: () => 300 } });
    const b = con(res(OK));
    await leerPdfAislado(bytes, { ...b.deps, memoria: { ...sin.memoria, constrainedBytes: () => 1300 * 1024 ** 2, rssPadreMb: () => 400 } });
    expect(a.opciones[0].topeMb).toBe(850);
    expect(b.opciones[0].topeMb).toBe(750);
  });
  it("por debajo del piso NO se lanza nada: error interno (no se culpa al archivo)", async () => {
    const c = con(res(OK));
    const e = await leerPdfAislado(bytes, { ...c.deps, memoria: { ...sin.memoria, constrainedBytes: () => 800 * 1024 ** 2, rssPadreMb: () => 400 } }).catch((x) => x);
    expect(e).toBeInstanceOf(LectorPdfNoDisponible);
    expect(e.infra).toBe("sin_memoria");
    expect(c.ejecutar).not.toHaveBeenCalled();
  });
  it("sin ninguna fuente de límite: el máximo y se REGISTRA como sin_dato", async () => {
    const c = con(res(OK));
    await leerPdfAislado(bytes, c.deps);
    expect(c.opciones[0].topeMb).toBe(PDF_HIJO_RSS_MAX_MB);
    expect(c.lineas.some((l) => /pdf tope memoria .*origen=sin_dato/.test(l))).toBe(true);
  });
  it("lo que recibe el ejecutor: config de dominio desde las constantes, entorno sin secretos, script y ejecutable", async () => {
    const c = con(res(OK));
    await leerPdfAislado(bytes, c.deps);
    const o = c.opciones[0];
    expect(o.config.capacidad).toBe(924_000);
    expect(Object.keys(o.entorno).every((k) => ["LANG", "LC_ALL", "TZ"].includes(k))).toBe(true);
    expect(o.args[o.args.length - 1]).toMatch(/hijoPdf\.mjs$/);
    expect(o.args.join(" ")).not.toMatch(/NODE_OPTIONS/);
  });
});

describe("registro: una línea por intento con vocabulario CERRADO", () => {
  it("resultado normal, muerte con causa= (solo tiempo|memoria|salida|otro) e infraestructura con infra=", async () => {
    const c1 = con(res(OK));
    await leerPdfAislado(bytes, c1.deps);
    expect(c1.lineas.find((l) => l.includes("pdf aislado"))).toMatch(/^\[documentos\] pdf aislado intento=1 ms=\d+ picoMB=\d+ topeMB=\d+ resultado=listo$/);
    const c2 = con(muerte("memoria"));
    await leerPdfAislado(bytes, c2.deps);
    expect(c2.lineas.find((l) => l.includes("pdf aislado"))).toMatch(/resultado=pdf_excede_limites causa=memoria$/);
    const c3 = con(infra("sin_medicion"));
    await leerPdfAislado(bytes, c3.deps).catch(() => undefined);
    expect(c3.lineas.find((l) => l.includes("pdf aislado"))).toMatch(/resultado=lector_no_disponible infra=sin_medicion$/);
  });
  it("O1: una muerte con señal deja la CLASE de la señal en el registro (senal=SIGABRT), nunca el stderr", async () => {
    const c = con(
      { tipo: "muerte", causa: "otro", picoMb: 10, ms: 5, senal: "SIGABRT" },
      { tipo: "muerte", causa: "otro", picoMb: 10, ms: 5, senal: "SIGABRT" },
    );
    const r = await leerPdfAislado(bytes, c.deps);
    expect(r).toMatchObject({ ok: false, motivo: "pdf_excede_limites", causa: "otro", cuentaParaFreno: true }); // SIGABRT sin la frase = «otro»: reintento; dos seguidas cuentan UN golpe (H-V177)
    const l = c.lineas.filter((x) => x.includes("pdf aislado"));
    expect(l).toHaveLength(2); // con su reintento
    for (const x of l) expect(x).toMatch(/resultado=pdf_excede_limites causa=otro senal=SIGABRT$/);
  });
  it("nunca lleva nombres, ids, rutas ni contenido", async () => {
    const c = con(muerte("otro"), muerte("tiempo"));
    await leerPdfAislado(Buffer.from("%PDF- contenido-secreto-sintetico"), c.deps);
    const todo = c.lineas.join("\n");
    expect(todo).not.toMatch(/secreto|\/Users|\/var\/|\.pdf|d_[0-9a-f]{24}/i);
    for (const l of c.lineas) expect(l).toMatch(/^\[documentos\] pdf (aislado|tope memoria) /);
  });
  it("las causas del registro son EXACTAMENTE las cuatro del vocabulario cerrado", async () => {
    const vistas = new Set<string>();
    for (const causa of ["tiempo", "memoria", "salida", "otro"] as const) {
      const c = con(muerte(causa), muerte(causa));
      await leerPdfAislado(bytes, c.deps);
      for (const l of c.lineas) {
        const m = /causa=(\w+)/.exec(l);
        if (m) vistas.add(m[1]);
      }
    }
    expect([...vistas].sort()).toEqual(["memoria", "otro", "salida", "tiempo"]);
  });
});
