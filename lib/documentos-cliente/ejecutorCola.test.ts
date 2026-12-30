// docs-1b-B1 (revisión) — EJECUTAN el bucle de la cola con el reductor REAL (almacén síncrono) y un adaptador falso. Sin DOM (H-V58), sin red, sin Firebase, sin modelo.
import { describe, expect, it, vi } from "vitest";
import { crearAlmacenCola } from "./almacenCola";
import { crearEjecutor } from "./ejecutorCola";
import { type EventoCola, estaActivo } from "./cola";
import type { AdaptadorSubida } from "./procesarSubida";

type F = { name: string; size: number };
const OK = { status: 201, cuerpo: { duplicado: false, docId: "d_x", estadoIngesta: "listo" } };

function montar(opts: { adaptador?: Partial<AdaptadorSubida<F>>; totalInicial?: number | null; recargar?: (n: number) => Promise<number | null> } = {}) {
  const almacen = crearAlmacenCola();
  const aborto = new AbortController();
  const bitacora: string[] = [];
  let activos = 0;
  let maxActivos = 0;
  let solicitudes = 0;
  const archivos = new Map<string, F>();
  const adaptador: AdaptadorSubida<F> = {
    solicitar: vi.fn(async (nombre: string) => (bitacora.push(`solicitar ${nombre}`), activos++, (maxActivos = Math.max(maxActivos, activos)), { status: 200, cuerpo: { subidaId: `s${++solicitudes}`, ruta: `r${solicitudes}` } })),
    subir: vi.fn(async (a: F, _r: string, onP: (n: number) => void) => (bitacora.push(`subir ${a.name}`), onP(100))),
    registrar: vi.fn(async (id: string) => (bitacora.push(`registrar ${id}`), activos--, OK)),
    ...opts.adaptador,
  };
  let recargas = 0;
  const soltados: string[] = [];
  // Invariante en CADA cambio: nunca hay dos archivos activos a la vez.
  let violaciones = 0;
  almacen.suscribir(() => {
    if (almacen.leer().items.filter(estaActivo).length > 1) violaciones++;
  });
  const ejecutor = crearEjecutor<F>({
    almacen,
    archivo: (id) => archivos.get(id),
    soltar: (id) => void soltados.push(id),
    adaptador,
    recargar: async () => {
      recargas++;
      bitacora.push("recargar");
      return opts.recargar ? opts.recargar(recargas) : recargas;
    },
    totalInicial: () => (opts.totalInicial === undefined ? 0 : opts.totalInicial),
    signal: () => aborto.signal,
  });
  const agregar = (...nombres: string[]) => {
    for (const n of nombres) archivos.set(n, { name: n, size: 10 });
    almacen.despachar({ t: "agregar", archivos: nombres.map((n) => ({ id: n, nombre: n })) });
  };
  const estados = () => Object.fromEntries(almacen.leer().items.map((i) => [i.id, i.estado]));
  const d = (e: EventoCola) => almacen.despachar(e);
  return { almacen, ejecutor, adaptador, agregar, estados, aborto, bitacora, d, soltados, violaciones: () => violaciones, maxActivos: () => maxActivos, recargas: () => recargas };
}

describe("el bucle ejecuta TODA la cola sin intervención", () => {
  it("1) 3 archivos: en orden, nunca dos activos a la vez, la lista se recarga entre uno y otro y los 3 terminan «listo»", async () => {
    const m = montar();
    m.agregar("A", "B", "C");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "listo", C: "listo" });
    expect(m.violaciones()).toBe(0);
    expect(m.maxActivos()).toBe(1);
    expect(m.bitacora.filter((x) => x.startsWith("solicitar"))).toEqual(["solicitar A", "solicitar B", "solicitar C"]);
    // Cada archivo se recarga ANTES de pedir el siguiente.
    expect(m.bitacora.filter((x) => /^(solicitar|recargar)/.test(x))).toEqual(["solicitar A", "recargar", "solicitar B", "recargar", "solicitar C", "recargar"]);
    expect(m.ejecutor.ocioso()).toBe(true);
  });
  it("se sueltan de la memoria los «listo» y los fallos SIN reintento (nunca se reintentarán), pero NO los reintentables", async () => {
    const reg = vi.fn().mockResolvedValueOnce(OK).mockResolvedValueOnce({ status: 422, cuerpo: { error: "formato_no_admitido" } }).mockResolvedValueOnce({ status: 503, cuerpo: { error: "ocupado" } });
    const m = montar({ adaptador: { registrar: reg } });
    m.agregar("A", "B", "C");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "fallo", C: "fallo" });
    expect(m.soltados).toEqual(["A", "B"]);
  });
  it("2) el 2.º falla con un rechazo NO reintentable: el 3.º se procesa igual", async () => {
    const reg = vi.fn().mockResolvedValueOnce(OK).mockResolvedValueOnce({ status: 422, cuerpo: { error: "formato_no_admitido" } }).mockResolvedValue(OK);
    const m = montar({ adaptador: { registrar: reg } });
    m.agregar("A", "B", "C");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "fallo", C: "listo" });
    expect(m.almacen.leer().items[1]).toMatchObject({ codigo: "formato_no_admitido", reintentable: false });
  });
  it("fallo al pedir la subida del 2.º (sin red): el 3.º también se procesa", async () => {
    const sol = vi.fn().mockResolvedValueOnce({ status: 200, cuerpo: { subidaId: "s1", ruta: "r1" } }).mockRejectedValueOnce(new TypeError("x")).mockResolvedValue({ status: 200, cuerpo: { subidaId: "s3", ruta: "r3" } });
    const m = montar({ adaptador: { solicitar: sol } });
    m.agregar("A", "B", "C");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "fallo", C: "listo" });
  });
  it("3) el 2.º queda ambiguo: tras recargar se resuelve («aparece») y el 3.º se procesa", async () => {
    const reg = vi.fn().mockResolvedValueOnce(OK).mockRejectedValueOnce(new TypeError("corte")).mockResolvedValue(OK);
    // Totales tras cada recarga: 1 (A), 2 (B: aparece), 3 (C).
    const m = montar({ adaptador: { registrar: reg }, totalInicial: 0 });
    m.agregar("A", "B", "C");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "listo", C: "listo" });
    expect(m.almacen.leer().items[1].nota).toBe("aparece_en_lista");
  });
  it("3b) ambiguo y NO aparece: queda como fallo reintentable y el 3.º se procesa; el «antes» es el total de la ÚLTIMA recarga, no uno viejo", async () => {
    const reg = vi.fn().mockResolvedValueOnce(OK).mockRejectedValueOnce(new TypeError("corte")).mockResolvedValue(OK);
    // Total inicial 5; tras A la recarga dice 6; B es ambiguo y la recarga dice 6 (no subió); si «antes» fuera el 5 inicial diría «aparece» por error.
    const m = montar({ adaptador: { registrar: reg }, totalInicial: 5, recargar: async (n) => (n === 1 ? 6 : n === 2 ? 6 : 7) });
    m.agregar("A", "B", "C");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "fallo", C: "listo" });
    expect(m.almacen.leer().items[1]).toMatchObject({ codigo: "no_aparece", reintentable: true, ambiguo: false });
  });
  it("3d) si una recarga FALLA, el total queda DESCONOCIDO: un archivo ambiguo posterior NO afirma «aparece» con un total viejo (H-V209)", async () => {
    // A termina bien y su recarga falla (null); B queda ambiguo y la recarga siguiente dice 9 (> el 5 viejo): sin base no se puede afirmar nada.
    const reg = vi.fn().mockResolvedValueOnce(OK).mockRejectedValueOnce(new TypeError("corte"));
    const m = montar({ adaptador: { registrar: reg }, totalInicial: 5, recargar: async (n) => (n === 1 ? null : 9) });
    m.agregar("A", "B");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "fallo" });
    expect(m.almacen.leer().items[1]).toMatchObject({ ambiguo: true, reintentable: true });
    expect(m.almacen.leer().items[1].nota).toBeNull();
  });
  it("3c) ambiguo y la recarga FALLA (null): no se inventa nada; queda ambiguo y reintentable, y el bucle sigue", async () => {
    const reg = vi.fn().mockRejectedValueOnce(new TypeError("corte")).mockResolvedValue(OK);
    const m = montar({ adaptador: { registrar: reg }, recargar: async (n) => (n === 1 ? null : n) });
    m.agregar("A", "B");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "fallo", B: "listo" });
    expect(m.almacen.leer().items[0]).toMatchObject({ ambiguo: true, reintentable: true });
  });
});

describe("abortar, reintentar, agregar y quitar", () => {
  it("4) abortar a mitad: se detiene y NO arranca el siguiente ni recarga", async () => {
    const m = montar();
    (m.adaptador.subir as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => {
      m.aborto.abort();
      throw { code: "storage/canceled" };
    });
    m.agregar("A", "B", "C");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.adaptador.solicitar).toHaveBeenCalledTimes(1);
    expect(m.estados().B).toBe("en_cola");
    expect(m.estados().C).toBe("en_cola");
    expect(m.recargas()).toBe(0);
    expect(m.ejecutor.ocioso()).toBe(true);
  });
  it("5) reintentar un fallido con el bucle OCIOSO lo vuelve a poner en marcha y reutiliza la MISMA subida", async () => {
    const reg = vi.fn().mockResolvedValueOnce(OK).mockResolvedValueOnce({ status: 503, cuerpo: { error: "ocupado" } }).mockResolvedValue(OK);
    const m = montar({ adaptador: { registrar: reg } });
    m.agregar("A", "B");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "fallo" });
    expect(m.ejecutor.ocioso()).toBe(true);
    const subidaB = m.almacen.leer().items[1].subidaId;
    m.d({ t: "reintentar", id: "B" });
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "listo" });
    expect(m.adaptador.solicitar).toHaveBeenCalledTimes(2); // A y B una sola vez cada uno
    expect(m.adaptador.subir).toHaveBeenCalledTimes(2);
    expect((reg.mock.calls as string[][]).map((c) => c[0])).toEqual(["s1", subidaB, subidaB]);
  });
  it("6) agregar archivos mientras corre uno NO arranca un segundo: el mismo bucle los toma después", async () => {
    const m = montar();
    (m.adaptador.subir as ReturnType<typeof vi.fn>).mockImplementationOnce(async (a: F, _r: string, onP: (n: number) => void) => {
      m.bitacora.push(`subir ${a.name}`);
      onP(50);
      m.agregar("B", "C");
      m.ejecutor.arrancar(); // lo que hace el hook al elegir más archivos
      m.ejecutor.arrancar();
    });
    m.agregar("A");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", B: "listo", C: "listo" });
    expect(m.violaciones()).toBe(0);
    expect(m.maxActivos()).toBe(1);
    expect(m.bitacora.filter((x) => x.startsWith("solicitar"))).toEqual(["solicitar A", "solicitar B", "solicitar C"]);
  });
  it("7) un archivo quitado de la cola se salta (y su archivo no se toca)", async () => {
    const m = montar();
    (m.adaptador.subir as ReturnType<typeof vi.fn>).mockImplementationOnce(async (a: F) => {
      m.bitacora.push(`subir ${a.name}`);
      m.d({ t: "quitar", id: "B" });
    });
    m.agregar("A", "B", "C");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo", C: "listo" });
    expect(m.bitacora.some((x) => x.includes("B"))).toBe(false);
  });
  it("un archivo agregado JUSTO al terminar el bucle (antes de que quede ocioso) no se queda «En cola»: el bucle sigue", async () => {
    const m = montar();
    let hecho = false;
    const base = m.ejecutor;
    // `soltar` del último archivo agenda el alta para el instante en que el bucle ya decidió terminar pero todavía figura como corriendo.
    const almacen = m.almacen;
    const archivos = new Map<string, F>([["A", { name: "A", size: 1 }], ["Z", { name: "Z", size: 1 }]]);
    const ej = crearEjecutor<F>({
      almacen,
      archivo: (id) => archivos.get(id),
      soltar: (id) => {
        if (id === "A" && !hecho) {
          hecho = true;
          queueMicrotask(() => {
            almacen.despachar({ t: "agregar", archivos: [{ id: "Z", nombre: "Z" }] });
            ej.arrancar();
          });
        }
      },
      adaptador: m.adaptador,
      recargar: async () => 1,
      totalInicial: () => 0,
      signal: () => m.aborto.signal,
    });
    almacen.despachar({ t: "agregar", archivos: [{ id: "A", nombre: "A" }] });
    ej.arrancar();
    await ej.terminado();
    await new Promise((r) => setTimeout(r, 0));
    await ej.terminado();
    expect(base.ocioso()).toBe(true);
    expect(Object.fromEntries(almacen.leer().items.map((i) => [i.id, i.estado]))).toEqual({ A: "listo", Z: "listo" });
  });
  it("un id sin archivo en memoria se descarta y el bucle sigue", async () => {
    const m = montar();
    m.almacen.despachar({ t: "agregar", archivos: [{ id: "fantasma", nombre: "X" }] });
    m.agregar("A");
    m.ejecutor.arrancar();
    await m.ejecutor.terminado();
    expect(m.estados()).toEqual({ A: "listo" });
  });
  it("una excepción inesperada del bucle no lo deja «corriendo» para siempre y solo se informa la clase", async () => {
    const clases: string[] = [];
    const almacen = crearAlmacenCola();
    almacen.despachar({ t: "agregar", archivos: [{ id: "A", nombre: "A" }] });
    const e = crearEjecutor<F>({ almacen, archivo: () => ({ name: "A", size: 1 }), soltar: () => undefined, adaptador: { solicitar: async () => { throw new RangeError("x"); }, subir: async () => undefined, registrar: async () => OK }, recargar: async () => { throw new RangeError("boom"); }, totalInicial: () => 0, signal: () => new AbortController().signal, alFallar: (c) => clases.push(c) });
    e.arrancar();
    await e.terminado();
    expect(clases).toEqual(["RangeError"]);
    expect(e.ocioso()).toBe(true);
  });
});
