// Documentos del proyecto (1a-0a): las constantes derivadas se DERIVAN (no se escriben dos veces) y los valores acordados no cambian en silencio.
import { describe, expect, it } from "vitest";
import * as K from "./constantes";
import { crearGuardia, TiempoExcedido } from "./guardiaTiempo";

describe("constantes", () => {
  it("la capacidad se deriva: 300 páginas × 880 tokens × 3,5 caracteres = 924 000", () => {
    expect(K.CAPACIDAD_CARACTERES).toBe(K.PAGINAS_MAX * K.TOKENS_POR_PAGINA * K.CARACTERES_POR_TOKEN);
    expect(K.CAPACIDAD_CARACTERES).toBe(924_000);
  });
  it("TXT y CSV: más de 4 × la capacidad en bytes no puede caber", () => {
    expect(K.TEXTO_BYTES_MAX).toBe(4 * 924_000);
  });
  it("un PDF sintético de 300 páginas con 906 194 caracteres cabe en la capacidad (la razón de derivarla)", () => {
    expect(906_194).toBeLessThanOrEqual(K.CAPACIDAD_CARACTERES);
  });
  it("valores acordados", () => {
    expect(K.BYTES_MAX).toBe(50 * 1024 * 1024);
    expect(K.ESCANEO_PAGINAS_MAX).toBe(20);
    expect(K.UMBRAL_TEXTO_PDF).toBe(120);
    expect(K.LIM_ZIP).toEqual({ descomprimido: 200 * 1024 * 1024, entradas: 5000, razon: 200, razonDesde: 1024 * 1024 });
    expect(K.PARTE_XML_MAX).toBe(48 * 1024 * 1024);
    expect(K.TIEMPO_EXTRACCION_MAX_MS).toBe(25_000);
    expect(K.TOPES_PROYECTO).toEqual({ visibles: 40, versionesPorNombre: 10, total: 120, subidasPendientes: 10 });
    expect(K.INGESTAS_SIMULTANEAS).toBeGreaterThanOrEqual(1);
    expect(K.COLUMNAS_MAX).toBe(16_384);
  });
  it("el límite por parte XML se deriva de la capacidad con margen: ~12 bytes de XML por carácter × 4", () => {
    const derivado = (K.CAPACIDAD_CARACTERES * 12 * 4) / (1024 * 1024); // ≈ 42,3 MB
    expect(K.PARTE_XML_MAX / (1024 * 1024)).toBeGreaterThanOrEqual(derivado);
    expect(K.PARTE_XML_MAX / (1024 * 1024)).toBeLessThanOrEqual(derivado * 1.2);
  });
});

describe("guardia de tiempo", () => {
  it("no lanza dentro del máximo y lanza al pasarlo (reloj inyectado)", () => {
    let t = 0;
    const g = crearGuardia(25_000, () => t);
    t = 24_999;
    expect(() => g.revisar()).not.toThrow();
    t = 25_001;
    expect(() => g.revisar()).toThrow(TiempoExcedido);
  });
  it("cuenta desde que se creó, no desde el reloj en cero", () => {
    let t = 1_000_000;
    const g = crearGuardia(25_000, () => t);
    t += 10_000;
    expect(() => g.revisar()).not.toThrow();
  });
});
