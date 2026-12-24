// lib/moddulo/documentos/extraerPdf.test.ts
// PDF sintéticos (escritor propio de pruebas, con y sin cifrado) contra pdf-parse REAL; la librería se simula solo para probar bloques, tiempo y liberación.
import { describe, expect, it, vi } from "vitest";
import { CAPACIDAD_CARACTERES, ESCANEO_PAGINAS_MAX, LOTE_PAGINAS_PDF, UMBRAL_TEXTO_PAGINA_PDF, UMBRAL_TEXTO_PDF } from "./constantes";
import { extraerPdf, LectorPdfNoDisponible, type PdfParseLike } from "./extraerPdf";
import { crearGuardia, TiempoExcedido } from "./guardiaTiempo";
import { crearPdf } from "./__tests__/fixtures/pdfPrueba";

const T = "La educación pública en el municipio mejoró durante 2025. ".repeat(4); // > 200 caracteres
const mudo = { registrar: () => undefined };

describe("PDF con texto (pdf-parse real)", () => {
  it("lee el texto de todas las páginas, en orden, y dice cuántas son", async () => {
    const r = await extraerPdf(crearPdf({ paginas: [`PRIMERA ${T}`, `SEGUNDA ${T}`] }), mudo);
    expect(r).toMatchObject({ ok: true, estado: "listo", paginas: 2, avisos: [] });
    if (!r.ok || r.estado !== "listo") throw new Error();
    expect(r.texto.indexOf("PRIMERA")).toBeGreaterThanOrEqual(0);
    expect(r.texto.indexOf("SEGUNDA")).toBeGreaterThan(r.texto.indexOf("PRIMERA"));
  });
  it("no consume ni cambia los bytes que se le dan (todo sale de los mismos bytes)", async () => {
    const b = crearPdf({ paginas: [T] });
    const antes = Buffer.from(b);
    await extraerPdf(b, mudo);
    expect(b.equals(antes)).toBe(true);
  });
  it("pdf.js recibe una COPIA (no una vista del buffer original): en Node real pdf.js transfiere lo que recibe y dejaría los bytes originales inutilizables", async () => {
    const recibido: Uint8Array[] = [];
    class P implements PdfParseLike {
      constructor(o: { data: Uint8Array }) {
        recibido.push(o.data);
      }
      async getText() {
        return { total: 1, pages: [{ num: 1, text: "x".repeat(200) }] };
      }
      async destroy() {}
    }
    const b = Buffer.from("contenido del pdf");
    await extraerPdf(b, { ...mudo, cargar: async () => ({ PDFParse: P }) });
    expect(recibido[0].buffer).not.toBe(b.buffer);
    expect(Buffer.from(recibido[0]).equals(b)).toBe(true);
    // Si pdf.js transfiere (detach) lo que recibió, el original sigue entero.
    structuredClone(recibido[0].buffer, { transfer: [recibido[0].buffer] });
    expect(b.length).toBe(17);
    expect(b.toString()).toBe("contenido del pdf");
  });
  it("un PDF leído desde una vista de un buffer más grande (byteOffset) también se lee", async () => {
    const b = crearPdf({ paginas: [T] });
    const grande = Buffer.concat([Buffer.alloc(100, 0), b]);
    const vista = grande.subarray(100);
    expect(await extraerPdf(vista, mudo)).toMatchObject({ ok: true, estado: "listo" });
  });
});

describe("escaneos (PDF sin capa de texto)", () => {
  it("hasta ESCANEO_PAGINAS_MAX páginas → escaneo_pendiente, sin texto", async () => {
    const r = await extraerPdf(crearPdf({ paginas: Array(ESCANEO_PAGINAS_MAX).fill("") }), mudo);
    expect(r).toEqual({ ok: true, estado: "escaneo_pendiente", texto: "", paginas: ESCANEO_PAGINAS_MAX, avisos: [] });
  });
  it("una página más → rechazo escaneo_largo", async () => {
    expect(await extraerPdf(crearPdf({ paginas: Array(ESCANEO_PAGINAS_MAX + 1).fill("") }), mudo)).toEqual({ ok: false, motivo: "escaneo_largo" });
  });
  it("con casi nada de texto en total (< UMBRAL_TEXTO_PDF) también es escaneo", async () => {
    expect(await extraerPdf(crearPdf({ paginas: ["x".repeat(80), ""] }), mudo)).toMatchObject({ ok: true, estado: "escaneo_pendiente", paginas: 2 });
    expect(await extraerPdf(crearPdf({ paginas: ["x".repeat(UMBRAL_TEXTO_PDF + 20)] }), mudo)).toMatchObject({ ok: true, estado: "listo" });
  });
});

describe("PDF mixto: páginas sin texto", () => {
  it("avisa cuántas páginas casi no traen texto (nunca un descarte en silencio)", async () => {
    const r = await extraerPdf(crearPdf({ paginas: [T, "", "7", T, ""] }), mudo);
    expect(r).toMatchObject({ ok: true, estado: "listo", paginas: 5 });
    if (!r.ok) throw new Error();
    expect(r.avisos).toEqual([expect.objectContaining({ codigo: "paginas_sin_texto", cantidad: 3 })]);
  });
  it("umbral por página: con UMBRAL_TEXTO_PAGINA_PDF - 1 caracteres cuenta como sin texto y con el umbral exacto ya no", async () => {
    const justo = "y".repeat(UMBRAL_TEXTO_PAGINA_PDF);
    const casi = "y".repeat(UMBRAL_TEXTO_PAGINA_PDF - 1);
    const r1 = await extraerPdf(crearPdf({ paginas: [T, casi] }), mudo);
    const r2 = await extraerPdf(crearPdf({ paginas: [T, justo] }), mudo);
    expect(r1.ok && r1.avisos[0]?.cantidad).toBe(1);
    expect(r2.ok && r2.avisos).toEqual([]);
  });
  it("el umbral por página se puede cambiar por opción", async () => {
    const r = await extraerPdf(crearPdf({ paginas: [T, "y".repeat(30)] }), { ...mudo, umbralPagina: 50 });
    expect(r.ok && r.avisos[0]?.cantidad).toBe(1);
  });
  it("el aviso trae su texto en español", async () => {
    const r = await extraerPdf(crearPdf({ paginas: [T, ""] }), mudo);
    expect(r.ok && r.avisos[0].texto).toMatch(/página/);
  });
});

describe("protegido y dañado", () => {
  it("contraseña de USUARIO → protegido", async () => {
    expect(await extraerPdf(crearPdf({ paginas: [T], cifrado: { usuario: "secreto", propietario: "dueno" } }), mudo)).toEqual({ ok: false, motivo: "protegido" });
  });
  it("contraseña SOLO de propietario → se lee (la restricción de copia se ignora, decisión de Raúl)", async () => {
    const r = await extraerPdf(crearPdf({ paginas: [`CIFRADO ${T}`], cifrado: { propietario: "dueno" } }), mudo);
    expect(r).toMatchObject({ ok: true, estado: "listo" });
    expect(r.ok && r.estado === "listo" && r.texto).toContain("CIFRADO");
  });
  it("texto que empieza como «%PDF-1.x» pero no es un PDF → pdf_danado (y se registra solo la clase)", async () => {
    const registrar = vi.fn();
    expect(await extraerPdf(Buffer.from("%PDF-1.7\nesto es solo texto, no un PDF"), { registrar })).toEqual({ ok: false, motivo: "pdf_danado" });
    expect(registrar).toHaveBeenCalledTimes(1);
    expect(registrar.mock.calls[0][0]).toMatch(/^\[documentos\] pdf ilegible clase=\w+$/);
    expect(registrar.mock.calls[0][0]).not.toContain("esto es solo texto");
  });
  it("un PDF truncado → pdf_danado", async () => {
    const b = crearPdf({ paginas: [T] });
    expect(await extraerPdf(b.subarray(0, Math.floor(b.length / 2)), mudo)).toEqual({ ok: false, motivo: "pdf_danado" });
  });
});

describe("capacidad y tiempo", () => {
  it("más de la capacidad → tope_caracteres", async () => {
    expect(await extraerPdf(crearPdf({ paginas: [T.repeat(3)] }), { ...mudo, capacidad: 300 })).toEqual({ ok: false, motivo: "tope_caracteres" });
  });
  it("la capacidad por defecto es CAPACIDAD_CARACTERES (derivada, no un número suelto)", () => expect(CAPACIDAD_CARACTERES).toBe(924_000));
});

// Una librería simulada: cuenta bloques y liberaciones.
function falsa(opts: { paginas: number; texto?: string; colgar?: boolean; lanzar?: unknown }) {
  const llamadas: number[][] = [];
  const destroy = vi.fn(async () => undefined);
  class PDFParse implements PdfParseLike {
    async getText(p?: { partial?: number[] }) {
      llamadas.push(p?.partial ?? []);
      if (opts.lanzar) throw opts.lanzar;
      if (opts.colgar) return new Promise<never>(() => undefined);
      const nums = (p?.partial ?? []).filter((n) => n <= opts.paginas);
      return { total: opts.paginas, pages: nums.map((num) => ({ num, text: opts.texto ?? T })) };
    }
    destroy = destroy;
  }
  return { cargar: async () => ({ PDFParse }), llamadas, destroy };
}

describe("lectura por bloques y liberación (librería simulada)", () => {
  it("lee por bloques de LOTE_PAGINAS_PDF y cubre todas las páginas una sola vez", async () => {
    const f = falsa({ paginas: LOTE_PAGINAS_PDF * 2 + 3 });
    const r = await extraerPdf(Buffer.from("x"), { ...mudo, cargar: f.cargar });
    expect(r).toMatchObject({ ok: true, paginas: LOTE_PAGINAS_PDF * 2 + 3 });
    expect(f.llamadas).toHaveLength(3);
    expect(f.llamadas.flat().filter((n) => n <= LOTE_PAGINAS_PDF * 2 + 3)).toHaveLength(LOTE_PAGINAS_PDF * 2 + 3);
  });
  it("corte temprano por capacidad: no lee los bloques que siguen cuando ya se pasó (PDF enorme)", async () => {
    const f = falsa({ paginas: 1000, texto: "a".repeat(5000) });
    const r = await extraerPdf(Buffer.from("x"), { ...mudo, cargar: f.cargar, capacidad: 100_000 });
    expect(r).toEqual({ ok: false, motivo: "tope_caracteres" });
    expect(f.llamadas.length).toBeLessThan(5);
  });
  it("borde exacto del umbral de escaneo: UMBRAL_TEXTO_PDF - 1 caracteres es escaneo y UMBRAL_TEXTO_PDF ya es texto", async () => {
    const cargar = (n: number) => falsa({ paginas: 1, texto: "x".repeat(n) }).cargar;
    expect(await extraerPdf(Buffer.from("x"), { ...mudo, cargar: cargar(UMBRAL_TEXTO_PDF - 1) })).toMatchObject({ ok: true, estado: "escaneo_pendiente" });
    expect(await extraerPdf(Buffer.from("x"), { ...mudo, cargar: cargar(UMBRAL_TEXTO_PDF) })).toMatchObject({ ok: true, estado: "listo" });
  });
  it("libera la instancia (destroy) en el camino feliz, en el rechazo y en el error", async () => {
    const ok = falsa({ paginas: 1 });
    await extraerPdf(Buffer.from("x"), { ...mudo, cargar: ok.cargar });
    expect(ok.destroy).toHaveBeenCalledTimes(1);
    const esc = falsa({ paginas: 1, texto: "" });
    await extraerPdf(Buffer.from("x"), { ...mudo, cargar: esc.cargar });
    expect(esc.destroy).toHaveBeenCalledTimes(1);
    const mal = falsa({ paginas: 1, lanzar: new Error("boom") });
    expect(await extraerPdf(Buffer.from("x"), { ...mudo, cargar: mal.cargar })).toEqual({ ok: false, motivo: "pdf_danado" });
    expect(mal.destroy).toHaveBeenCalledTimes(1);
  });
  it("si destroy falla no cambia el resultado", async () => {
    const f = falsa({ paginas: 1 });
    f.destroy.mockRejectedValueOnce(new Error("x"));
    expect(await extraerPdf(Buffer.from("x"), { ...mudo, cargar: f.cargar })).toMatchObject({ ok: true });
  });
  it("una librería que lanza «PasswordException» es protegido (por el nombre de la clase)", async () => {
    const e = Object.assign(new Error("pw"), { name: "PasswordException" });
    expect(await extraerPdf(Buffer.from("x"), { ...mudo, cargar: falsa({ paginas: 1, lanzar: e }).cargar })).toEqual({ ok: false, motivo: "protegido" });
  });
  it("un PDF sin páginas (total 0) → pdf_danado", async () => {
    expect(await extraerPdf(Buffer.from("x"), { ...mudo, cargar: falsa({ paginas: 0 }).cargar })).toEqual({ ok: false, motivo: "pdf_danado" });
  });
  it("tiempo: la guardia vencida entre bloques → tiempo_excedido y se libera", async () => {
    const f = falsa({ paginas: LOTE_PAGINAS_PDF * 4 });
    let n = 0;
    const guardia = { revisar: () => { if (++n > 1) throw new TiempoExcedido(); } };
    expect(await extraerPdf(Buffer.from("x"), { ...mudo, cargar: f.cargar, guardia })).toEqual({ ok: false, motivo: "tiempo_excedido" });
    expect(f.destroy).toHaveBeenCalledTimes(1);
  });
  it("tiempo: una lectura que se cuelga se corta cuando se acaba el tiempo de la guardia (y se libera)", async () => {
    const f = falsa({ paginas: 1, colgar: true });
    const guardia = crearGuardia(30);
    expect(await extraerPdf(Buffer.from("x"), { ...mudo, cargar: f.cargar, guardia })).toEqual({ ok: false, motivo: "tiempo_excedido" });
    expect(f.destroy).toHaveBeenCalledTimes(1);
  });
  it("si la librería no carga es un problema NUESTRO (lanza), no un rechazo del archivo; deja registro solo con la clase", async () => {
    const registrar = vi.fn();
    await expect(extraerPdf(Buffer.from("x"), { registrar, cargar: async () => { throw Object.assign(new Error("ruta secreta /x/y"), { name: "ErrorDeCarga" }); } })).rejects.toBeInstanceOf(LectorPdfNoDisponible);
    expect(registrar).toHaveBeenCalledWith("[documentos] pdf-parse no se pudo cargar clase=ErrorDeCarga");
  });
});

describe("guardia de tiempo: restante()", () => {
  it("devuelve lo que queda y nunca negativo", () => {
    let t = 0;
    const g = crearGuardia(100, () => t);
    expect(g.restante?.()).toBe(100);
    t = 60;
    expect(g.restante?.()).toBe(40);
    t = 500;
    expect(g.restante?.()).toBe(0);
  });
});
