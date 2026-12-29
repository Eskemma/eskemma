// docs-1b-B — El runner de un archivo con un adaptador de mentira: pasos, orden, reintento con la MISMA subida, ambigüedad, cancelación. Sin red, sin Firebase, sin modelo.
import { describe, expect, it, vi } from "vitest";
import { COLA_INICIAL, reducirCola, type EstadoCola, type EventoCola } from "./cola";
import { procesarArchivo, type AdaptadorSubida } from "./procesarSubida";

type F = { name: string; size: number };
const F1: F = { name: "Informe.pdf", size: 1234 };
const OK_SOLICITAR = { status: 200, cuerpo: { subidaId: "s1", ruta: "ruta/secreta/s1", expiraEn: "x" } };
const OK_REGISTRAR = { status: 201, cuerpo: { duplicado: false, docId: "d_a", estadoIngesta: "listo" } };

function montar(parcial: Partial<AdaptadorSubida<F>> = {}) {
  const llamadas: string[] = [];
  const adaptador: AdaptadorSubida<F> = {
    solicitar: vi.fn(async () => (llamadas.push("solicitar"), OK_SOLICITAR)),
    subir: vi.fn(async (_a, _r, onP) => (llamadas.push("subir"), onP(50), onP(100))),
    registrar: vi.fn(async () => (llamadas.push("registrar"), OK_REGISTRAR)),
    ...parcial,
  };
  const eventos: EventoCola[] = [];
  let estado: EstadoCola = reducirCola(COLA_INICIAL, { t: "agregar", archivos: [{ id: "a1", nombre: F1.name }] });
  estado = reducirCola(estado, { t: "iniciar", id: "a1", totalActual: 2 });
  const despachar = (e: EventoCola) => {
    eventos.push(e);
    estado = reducirCola(estado, e);
  };
  return { adaptador, eventos, llamadas, despachar, estado: () => estado, item: () => estado.items[0] };
}
const nuevo = { id: "a1", subidaId: null, ruta: null, subido: false };

describe("camino feliz", () => {
  it("solicitar → subir → registrar, en ese orden, y termina «listo» solo cuando el servidor confirma", async () => {
    const m = montar();
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.llamadas).toEqual(["solicitar", "subir", "registrar"]);
    expect(m.eventos.map((e) => e.t)).toEqual(["solicitada", "progreso", "progreso", "subida_lista", "listo"]);
    expect(m.item()).toMatchObject({ estado: "listo", nota: null, subidaId: "s1" });
    expect(m.adaptador.solicitar).toHaveBeenCalledWith("Informe.pdf", 1234);
    expect(m.adaptador.registrar).toHaveBeenCalledWith("s1");
  });
  it("nunca queda «listo» antes de la confirmación: durante el registro el archivo está «procesando»", async () => {
    let durante = "";
    const m = montar({ registrar: vi.fn(async () => ((durante = m.item().estado), OK_REGISTRAR)) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(durante).toBe("procesando");
  });
});

describe("fallos en cada paso", () => {
  it("sin red al pedir la subida: no se sube ni se confirma nada", async () => {
    const m = montar({ solicitar: vi.fn(async () => { throw new TypeError("x"); }) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.adaptador.subir).not.toHaveBeenCalled();
    expect(m.adaptador.registrar).not.toHaveBeenCalled();
    expect(m.item()).toMatchObject({ estado: "fallo", codigo: "red_solicitar", reintentable: true, subidaId: null });
  });
  it("el servidor rechaza el tamaño al pedir: fallo con su código, sin subir", async () => {
    const m = montar({ solicitar: vi.fn(async () => ({ status: 400, cuerpo: { error: "tope_bytes" } })) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.adaptador.subir).not.toHaveBeenCalled();
    expect(m.item()).toMatchObject({ estado: "fallo", codigo: "tope_bytes", reintentable: false });
  });
  it("un 200 sin subidaId/ruta no se usa", async () => {
    const m = montar({ solicitar: vi.fn(async () => ({ status: 200, cuerpo: { subidaId: "s" } })) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.adaptador.subir).not.toHaveBeenCalled();
    expect(m.item().estado).toBe("fallo");
  });
  it("falla la subida a Storage: no se confirma y se guarda la subida para reintentar", async () => {
    const m = montar({ subir: vi.fn(async () => { throw { code: "storage/retry-limit-exceeded" }; }) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.adaptador.registrar).not.toHaveBeenCalled();
    expect(m.item()).toMatchObject({ estado: "fallo", codigo: "red_subida", reintentable: true, subidaId: "s1", ruta: "ruta/secreta/s1", subido: false });
  });
  it("Storage sin permiso: código propio (la guía dice detenerse y avisar)", async () => {
    const m = montar({ subir: vi.fn(async () => { throw { code: "storage/unauthorized" }; }) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.item().codigo).toBe("sin_permiso_storage");
  });
  it("rechazo del archivo al confirmar (formato): fallo SIN reintento", async () => {
    const m = montar({ registrar: vi.fn(async () => ({ status: 422, cuerpo: { error: "formato_no_admitido" } })) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.item()).toMatchObject({ estado: "fallo", codigo: "formato_no_admitido", reintentable: false, subido: true });
  });
  it("500 o corte al confirmar: AMBIGUO (el hook recarga la lista para decir la verdad)", async () => {
    for (const reg of [vi.fn(async () => ({ status: 500, cuerpo: { error: "error_interno" } })), vi.fn(async () => { throw new TypeError("corte"); })]) {
      const m = montar({ registrar: reg });
      await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
      expect(m.item()).toMatchObject({ estado: "fallo", ambiguo: true, reintentable: true, subido: true });
    }
  });
});

describe("reintento con la MISMA subida", () => {
  it("tras un fallo al subir, NO vuelve a pedir subida: reutiliza subidaId y ruta", async () => {
    const m = montar({ subir: vi.fn().mockRejectedValueOnce({ code: "storage/retry-limit-exceeded" }).mockImplementation(async (_a: F, _r: string, onP: (n: number) => void) => onP(100)) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    m.despachar({ t: "reintentar", id: "a1" });
    m.despachar({ t: "iniciar", id: "a1", totalActual: 2 });
    await procesarArchivo(m.item(), F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.adaptador.solicitar).toHaveBeenCalledTimes(1);
    expect(m.adaptador.subir).toHaveBeenCalledTimes(2);
    expect((m.adaptador.subir as ReturnType<typeof vi.fn>).mock.calls[1][1]).toBe("ruta/secreta/s1");
    expect(m.adaptador.registrar).toHaveBeenCalledWith("s1");
    expect(m.item().estado).toBe("listo");
  });
  it("tras un fallo al confirmar, NO vuelve a subir ni a pedir: solo confirma de nuevo con la misma subida", async () => {
    const m = montar({ registrar: vi.fn().mockResolvedValueOnce({ status: 503, cuerpo: { error: "ocupado" } }).mockResolvedValue(OK_REGISTRAR) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    m.despachar({ t: "reintentar", id: "a1" });
    m.despachar({ t: "iniciar", id: "a1", totalActual: 2 });
    await procesarArchivo(m.item(), F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.adaptador.solicitar).toHaveBeenCalledTimes(1);
    expect(m.adaptador.subir).toHaveBeenCalledTimes(1);
    expect((m.adaptador.registrar as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(["s1", "s1"]);
    expect(m.item().estado).toBe("listo");
  });
  it("una subida vencida se descarta y el reintento pide otra", async () => {
    const m = montar({ registrar: vi.fn().mockResolvedValueOnce({ status: 410, cuerpo: { error: "subida_expirada" } }).mockResolvedValue(OK_REGISTRAR) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, new AbortController().signal);
    m.despachar({ t: "reintentar", id: "a1" });
    m.despachar({ t: "iniciar", id: "a1", totalActual: 2 });
    await procesarArchivo(m.item(), F1, m.adaptador, m.despachar, new AbortController().signal);
    expect(m.adaptador.solicitar).toHaveBeenCalledTimes(2);
    expect(m.adaptador.subir).toHaveBeenCalledTimes(2);
  });
});

describe("cancelación al salir", () => {
  it("con la señal cancelada no se confirma ni se escribe «listo»", async () => {
    const c = new AbortController();
    const m = montar({ subir: vi.fn(async () => { c.abort(); throw { code: "storage/canceled" }; }) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, c.signal);
    expect(m.adaptador.registrar).not.toHaveBeenCalled();
    expect(m.eventos.some((e) => e.t === "listo" || e.t === "fallo")).toBe(false);
  });
  it("cancelada mientras se confirma: la respuesta tardía NO escribe «listo» ni un fallo", async () => {
    const c = new AbortController();
    const m = montar({ registrar: vi.fn(async () => (c.abort(), OK_REGISTRAR)) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, c.signal);
    expect(m.eventos.some((e) => e.t === "listo" || e.t === "fallo")).toBe(false);
  });
  it("cancelada antes de empezar la subida, tampoco sube", async () => {
    const c = new AbortController();
    const m = montar({ solicitar: vi.fn(async () => (c.abort(), OK_SOLICITAR)) });
    await procesarArchivo(nuevo, F1, m.adaptador, m.despachar, c.signal);
    expect(m.adaptador.subir).not.toHaveBeenCalled();
  });
});
