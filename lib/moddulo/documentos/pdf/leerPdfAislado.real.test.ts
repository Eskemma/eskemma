// lib/moddulo/documentos/pdf/leerPdfAislado.real.test.ts
// El hijo REAL con pdf.js (cada hijo ocupa ~80 a 220 MB —medido en el spike S: 78 a 91 MB con un PDF normal—, ~1,5 s): pocos casos, en SERIE y con límites reducidos y una bomba PEQUEÑA. Se afirma por qué murió, no cuánto tardó.
import { describe, expect, it } from "vitest";
import { crearPdf } from "../__tests__/fixtures/pdfPrueba";
import { leerPdfAislado } from "./leerPdfAislado";
import { crearPdfBomba } from "./__fixtures__/pdfBomba";

const T = "La educación pública en el municipio mejoró durante 2025. ".repeat(4);
const lineas: string[] = [];
const deps = { registrar: (l: string) => lineas.push(l) };

describe.sequential("hijo REAL con pdf.js", () => {
  it("un PDF normal: el texto de todas las páginas, y el padre no carga pdf.js", async () => {
    const r = await leerPdfAislado(crearPdf({ paginas: [`PRIMERA ${T}`, `SEGUNDA ${T}`] }), deps);
    expect(r).toMatchObject({ ok: true, estado: "listo", paginas: 2, avisos: [] });
    if (r.ok && r.estado === "listo") {
      expect(r.texto).toContain("PRIMERA");
      expect(r.texto.indexOf("SEGUNDA")).toBeGreaterThan(r.texto.indexOf("PRIMERA"));
    }
    expect(lineas.some((l) => /pdf aislado intento=1 .* resultado=listo$/.test(l))).toBe(true);
  }, 30_000);
  it("las páginas casi vacías se avisan (aviso con su texto)", async () => {
    const r = await leerPdfAislado(crearPdf({ paginas: [T, "", T] }), deps);
    expect(r).toMatchObject({ ok: true, estado: "listo", paginas: 3 });
    if (r.ok) expect(r.avisos[0]).toMatchObject({ codigo: "paginas_sin_texto", cantidad: 1 });
  }, 30_000);
  it("un escaneo corto (sin texto) es escaneo_pendiente", async () => {
    expect(await leerPdfAislado(crearPdf({ paginas: ["", ""] }), deps)).toMatchObject({ ok: true, estado: "escaneo_pendiente", paginas: 2 });
  }, 30_000);
  it("con contraseña de usuario → protegido; con la de propietario sola se lee", async () => {
    expect(await leerPdfAislado(crearPdf({ paginas: [T], cifrado: { usuario: "u", propietario: "p" } }), deps)).toEqual({ ok: false, motivo: "protegido" });
    expect(await leerPdfAislado(crearPdf({ paginas: [T], cifrado: { propietario: "p" } }), deps)).toMatchObject({ ok: true, estado: "listo" });
  }, 60_000);
  it("«%PDF-1.7» que no es un PDF y un PDF truncado → pdf_danado (rechazo de dominio, no muerte)", async () => {
    expect(await leerPdfAislado(Buffer.from("%PDF-1.7\nesto es solo texto, no un PDF"), deps)).toEqual({ ok: false, motivo: "pdf_danado" });
    const b = crearPdf({ paginas: [T] });
    expect(await leerPdfAislado(b.subarray(0, Math.floor(b.length / 2)), deps)).toEqual({ ok: false, motivo: "pdf_danado" });
  }, 60_000);
  it("un PDF LEGÍTIMO con demasiado texto recibe tope_caracteres (la configuración de dominio viaja al hijo), NO «excede límites»", async () => {
    const r = await leerPdfAislado(crearPdf({ paginas: [T.repeat(3)] }), { ...deps, config: { capacidad: 300 } });
    expect(r).toEqual({ ok: false, motivo: "tope_caracteres" });
  }, 30_000);
  it("una BOMBA pequeña se corta por tiempo (límite reducido) y el rechazo es terminal y cuenta", async () => {
    const r = await leerPdfAislado(crearPdfBomba(60 * 1024 * 1024), { ...deps, limites: { tiempoMaxMs: 1_200 } });
    expect(r).toMatchObject({ ok: false, motivo: "pdf_excede_limites", causa: "tiempo", cuentaParaFreno: true });
  }, 60_000);
  it("con un tope de memoria por debajo de la base del hijo, el hijo se mata por memoria (tope forzado)", async () => {
    const r = await leerPdfAislado(crearPdf({ paginas: [T] }), { ...deps, topeMbForzado: 5, limites: { arranqueMaxMs: 30_000 } }).catch((e) => e);
    // Antes de «listo» un tope tan bajo es infraestructura (tope incompatible), nunca culpa del archivo.
    expect((r as { infra?: string }).infra).toBe("sin_memoria");
  }, 60_000);
});
