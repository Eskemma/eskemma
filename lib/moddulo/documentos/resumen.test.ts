// lib/moddulo/documentos/resumen.test.ts
// `decidirVersionConResumen` debe dar EXACTAMENTE lo que `decidirVersion` sobre la lista completa (equivalencia sobre miles de estados generados con una
// semilla fija) y `resumenDeDocumentos` es el invariante que se compara tras cada operación (H-V165).
import { describe, expect, it } from "vitest";
import { TOPES_PROYECTO } from "./constantes";
import { decidirVersionConResumen, resumenDeDocumentos, RESUMEN_VACIO } from "./resumen";
import { decidirVersion, type DocumentoExistente } from "./versiones";

function prng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const ESTADOS = ["vigente", "anterior", "quitado"] as const;

function adaptado(lista: DocumentoExistente[], nueva: { docId: string; nombreClave: string }, topes: { visibles: number; versionesPorNombre: number; total: number }) {
  return decidirVersionConResumen(
    resumenDeDocumentos(lista),
    lista.filter((d) => d.nombreClave === nueva.nombreClave),
    lista.find((d) => d.docId === nueva.docId) ?? null,
    nueva,
    topes
  );
}

describe("resumenDeDocumentos (el invariante)", () => {
  it("vacío y con una mezcla", () => {
    expect(resumenDeDocumentos([])).toEqual(RESUMEN_VACIO);
    expect(resumenDeDocumentos([{ estado: "vigente" }, { estado: "anterior" }, { estado: "quitado" }, { estado: "vigente" }])).toEqual({ visibles: 2, total: 4 });
  });
});

describe("decidirVersionConResumen ≡ decidirVersion", () => {
  it("equivalencia sobre 6 000 estados aleatorios con topes chicos (se llegan a todos los rechazos)", () => {
    const r = prng(20261224);
    const topes = { visibles: 4, versionesPorNombre: 3, total: 7 };
    const vistos = new Set<string>();
    for (let i = 0; i < 6000; i++) {
      const n = Math.floor(r() * 9);
      const lista: DocumentoExistente[] = Array.from({ length: n }, (_, k) => ({
        docId: `d${k}`,
        nombreClave: `n${Math.floor(r() * 4)}`,
        estado: ESTADOS[Math.floor(r() * 3)],
        version: 1 + Math.floor(r() * 5),
      }));
      const nueva = { docId: r() < 0.2 && n > 0 ? `d${Math.floor(r() * n)}` : `nuevo${i}`, nombreClave: `n${Math.floor(r() * 5)}` };
      const esperado = decidirVersion(lista, nueva, topes);
      expect(adaptado(lista, nueva, topes)).toEqual(esperado);
      vistos.add(esperado.decision === "rechazo" ? esperado.motivo : esperado.decision);
    }
    expect([...vistos].sort()).toEqual(["duplicado", "nuevo", "tope_total", "tope_versiones", "tope_visibles", "version_nueva"]);
  });
  it("con los topes reales (40 / 10 / 120) en los bordes", () => {
    const lista = (v: number, q: number): DocumentoExistente[] => [
      ...Array.from({ length: v }, (_, i) => ({ docId: `v${i}`, nombreClave: `v${i}`, estado: "vigente" as const, version: 1 })),
      ...Array.from({ length: q }, (_, i) => ({ docId: `q${i}`, nombreClave: `q${i}`, estado: "quitado" as const, version: 1 })),
    ];
    const nueva = { docId: "x", nombreClave: "nuevo" };
    for (const [v, q] of [[39, 0], [40, 0], [39, 80], [39, 81], [0, 119], [0, 120]] as const) {
      expect(adaptado(lista(v, q), nueva, TOPES_PROYECTO)).toEqual(decidirVersion(lista(v, q), nueva, TOPES_PROYECTO));
    }
  });
  it("el duplicado gana aunque el resumen esté en los topes", () => {
    const igual: DocumentoExistente = { docId: "d1", nombreClave: "a", estado: "quitado", version: 1 };
    expect(decidirVersionConResumen({ visibles: 40, total: 120 }, [igual], igual, { docId: "d1", nombreClave: "a" })).toEqual({ decision: "duplicado", docId: "d1", estado: "quitado" });
  });
});
