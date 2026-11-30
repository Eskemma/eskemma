// C4c-2b — la frase «Se guardará una copia en el historial.» del modal de «Desvincular»: solo cuando de verdad se va a guardar.
import { describe, expect, it } from "vitest";
import { firmaImpactoM1, FRASE_COPIA_HISTORIAL, lineasImpactoM1, type AccionM1, type EstadoParaImpactoM1 } from "./impactoM1";
import { decidirCandadoM1Servidor } from "./candadoM1Servidor";
import { estadoImpactoDesdePantalla, textoModalM1 } from "./textosModalM1";
import { LIMITE_CONTENIDO_BYTES } from "@/lib/versionado/tipos";

const base: EstadoParaImpactoM1 = {
  estado: "aprobado", hayPayload: true, aprobada: true, huellaPayload: "p", huellaAprobacion: "a", huellaGeneracion: "g",
  dimensionesEditadas: [], totalDimensiones: 6, motoresAprobados: [], hayBorrador: true, hayDvs: false,
};
const conCopia = { ...base, copiaSeGuardara: true };

describe("impactoM1: la frase de la copia", () => {
  it("la frase exacta es «Se guardará una copia en el historial.»", () => {
    expect(FRASE_COPIA_HISTORIAL).toBe("Se guardará una copia en el historial.");
  });
  it("desvincular con borrador que cabe: la línea del borrador la lleva", () => {
    expect(lineasImpactoM1(conCopia, "desvincular")).toContain("Se descartará el borrador de motores. Se guardará una copia en el historial.");
  });
  it("con borrador y aprobaciones de motores: una sola línea, con la frase al final", () => {
    const l = lineasImpactoM1({ ...conCopia, motoresAprobados: ["M2", "M3"] }, "desvincular");
    expect(l).toContain("Se descartarán el borrador de motores y las aprobaciones de M2, M3. Se guardará una copia en el historial.");
  });
  it("sin la bandera (o en false) NUNCA promete copia: el texto es el de siempre", () => {
    expect(lineasImpactoM1(base, "desvincular")).toContain("Se descartará el borrador de motores.");
    expect(lineasImpactoM1({ ...base, copiaSeGuardara: false }, "desvincular").join(" ")).not.toMatch(/copia/);
  });
  it("sin borrador no hay copia aunque la bandera venga en true (las aprobaciones sueltas no se copian: H-V104)", () => {
    const l = lineasImpactoM1({ ...conCopia, hayBorrador: false, motoresAprobados: ["M2"] }, "desvincular");
    expect(l.join(" ")).not.toMatch(/copia/);
  });
  it("las demás acciones NO prometen copia (todavía no la guardan: C4c-0b)", () => {
    for (const a of ["reabrir", "nuevo_analisis", "vincular"] as AccionM1[]) {
      expect(lineasImpactoM1(conCopia, a).join(" "), a).not.toMatch(/copia/);
    }
  });
  it("la bandera no entra a la huella de confirmación (no puede invalidar una confirmación)", () => {
    expect(firmaImpactoM1(conCopia, "desvincular")).toBe(firmaImpactoM1(base, "desvincular"));
  });
  it("textoModalM1 de «desvincular» usa esa línea; con las líneas del servidor usa las del servidor", () => {
    const t = textoModalM1("desvincular", conCopia);
    expect(JSON.stringify(t)).toContain("Se guardará una copia en el historial.");
    const s = textoModalM1("desvincular", conCopia, { lineasServidor: ["Línea del servidor."] });
    expect(JSON.stringify(s)).toContain("Línea del servidor.");
  });
  it("estadoImpactoDesdePantalla pasa la bandera solo si la pantalla la calculó", () => {
    const d = { estado: "aprobado" as const, aprobacionValida: true, dimensionesEditadas: [], totalDimensiones: 6, motoresAprobados: [], hayBorrador: true, hayDvs: false };
    expect("copiaSeGuardara" in estadoImpactoDesdePantalla(d)).toBe(false);
    expect(estadoImpactoDesdePantalla({ ...d, copiaSeGuardara: true }).copiaSeGuardara).toBe(true);
  });
});

describe("candado de desvincular (servidor): la frase sale de la MISMA regla de bytes que la copia real", () => {
  const exp = (draftDVS: unknown) => ({
    linkedSource: { kind: "T22", payload: { P: { code: "P" } } }, draftDVS, motorAprobaciones: { M2: true },
  }) as unknown as Parameters<typeof decidirCandadoM1Servidor>[0];
  const lineas = (e: ReturnType<typeof exp>, accion: "desvincular" | "vincular" | "nuevo_analisis") => {
    const d = decidirCandadoM1Servidor(e, accion, { confirmar: false, huella: null, siempre: true });
    return d.accion === "continuar" ? [] : d.lineas;
  };
  it("borrador normal: el 409 de desvincular lleva la frase", () => {
    expect(lineas(exp({ hei: { tensionCentral: "x" }, pip: [] }), "desvincular").join(" ")).toContain("Se guardará una copia en el historial.");
  });
  it("borrador por encima del límite del historial: NO se promete una copia no restaurable", () => {
    const enorme = { hei: { tensionCentral: "x".repeat(LIMITE_CONTENIDO_BYTES + 10) } };
    const l = lineas(exp(enorme), "desvincular").join(" ");
    expect(l).toContain("el borrador de motores");
    expect(l).not.toMatch(/copia/);
  });
  it("sin borrador: ninguna copia", () => {
    expect(lineas(exp(undefined), "desvincular").join(" ")).not.toMatch(/copia/);
  });
  it("«vincular» y «nuevo análisis» NO prometen copia aunque el borrador quepa (todavía no la guardan: C4c-0b)", () => {
    for (const a of ["vincular", "nuevo_analisis"] as const) expect(lineas(exp({ hei: { tensionCentral: "x" } }), a).join(" "), a).not.toMatch(/copia/);
  });
  it("la huella de confirmación NO cambia con el tamaño del borrador por esta frase", () => {
    const huella = (e: ReturnType<typeof exp>) => {
      const d = decidirCandadoM1Servidor(e, "desvincular", { confirmar: false, huella: null, siempre: true });
      return d.accion === "continuar" ? null : d.huella;
    };
    const chico = huella(exp({ hei: { tensionCentral: "x" } }));
    const enorme = huella(exp({ hei: { tensionCentral: "x".repeat(LIMITE_CONTENIDO_BYTES + 10) } }));
    expect(chico).not.toBeNull();
    expect(enorme).toBe(chico);
  });
});
