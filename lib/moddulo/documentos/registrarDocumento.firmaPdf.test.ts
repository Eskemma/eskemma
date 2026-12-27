// lib/moddulo/documentos/registrarDocumento.firmaPdf.test.ts
// 1a-1c-3a (observación C): `registrar` decide freno/apagado con los PRIMEROS bytes del objeto y la ingesta decide con el archivo entero: tiene que ser LA MISMA regla.
// Aquí se prueba con basura antes de «%PDF-» y con una prueba estática de que `registrar` y `detectar` usan la misma función.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BYTES_INICIO_OBJETO } from "./constantes";
import { detectar, pareceFirmaPdf } from "./detectar";

const conBasura = (n: number, relleno = 0x20) => Buffer.concat([Buffer.alloc(n, relleno), Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"), Buffer.alloc(200, 0x41)]);
const esPdfPorIngesta = (b: Buffer) => { const d = detectar(b); return d.ok && d.tipo === "pdf"; };
/** Lo que ve `registrar`: solo los primeros `BYTES_INICIO_OBJETO` bytes del objeto. */
const esPdfPorRegistrar = (b: Buffer) => pareceFirmaPdf(b.subarray(0, Math.min(BYTES_INICIO_OBJETO, b.length)));

describe("C: registrar (primeros bytes) y la ingesta (archivo entero) deciden igual", () => {
  for (const [n, relleno] of [[0, 0x20], [1, 0x20], [10, 0x20], [10, 0x00], [10, 0xef], [16, 0x20], [17, 0x20], [20, 0x20], [30, 0x20], [100, 0x20]] as const) {
    it(`${n} bytes (0x${relleno.toString(16)}) antes de %PDF-: misma decisión`, () => {
      const b = conBasura(n, relleno);
      expect(esPdfPorRegistrar(b)).toBe(esPdfPorIngesta(b));
      expect(esPdfPorRegistrar(b)).toBe(n <= 16);
    });
  }
  it("la ventana de bytes que lee registrar cubre la firma más larga que acepta la regla (16 de margen + «%PDF-n.n»)", () => {
    expect(BYTES_INICIO_OBJETO).toBeGreaterThanOrEqual(16 + "%PDF-1.7".length);
  });
  it("objetos más cortos que la ventana (archivos diminutos) también coinciden", () => {
    for (const b of [Buffer.from("%PDF-1.7"), Buffer.from("%PDF-1."), Buffer.from("%PDF-"), Buffer.from("hola")]) expect(esPdfPorRegistrar(b)).toBe(esPdfPorIngesta(b));
  });
  it("estática: registrarDocumento importa pareceFirmaPdf de ./detectar, detectar la usa y nadie define otra firma", () => {
    const reg = readFileSync(new URL("./registrarDocumento.ts", import.meta.url), "utf8");
    const det = readFileSync(new URL("./detectar.ts", import.meta.url), "utf8");
    expect(reg).toMatch(/import \{ pareceFirmaPdf \} from "\.\/detectar"/);
    expect(det).toMatch(/if \(pareceFirmaPdf\(b\)\) return \{ ok: true, tipo: "pdf" \}/);
    expect(reg).not.toMatch(/%PDF/);
  });
});
