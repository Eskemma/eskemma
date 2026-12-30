// docs-1b-B — Decisión de cuándo avisar al salir por un enlace, destino de «Volver» y textos del aviso.
import { describe, expect, it } from "vitest";
import { destinoVolver } from "@/lib/moddulo/destinoVolverDocumentos";
import { PHASE_ORDER } from "@/types/moddulo.types";
import { debeAvisarAlSalir, type ClicEnlace } from "./salida";

const ACTUAL = { origin: "https://app.eskemma.test", pathname: "/moddulo/proyecto/p1/documentos", search: "" };
const clic = (c: Partial<ClicEnlace> = {}): ClicEnlace => ({ href: "/moddulo/proyecto/p1/proposito", target: null, download: false, button: 0, ctrl: false, meta: false, shift: false, alt: false, defaultPrevented: false, ...c });

describe("¿este clic sale de la página? (avisar)", () => {
  it("enlaces internos a otra ruta (barra lateral, cabecera): SÍ avisa, con ruta relativa o absoluta del mismo origen", () => {
    expect(debeAvisarAlSalir(clic(), ACTUAL)).toBe(true);
    expect(debeAvisarAlSalir(clic({ href: "https://app.eskemma.test/blog" }), ACTUAL)).toBe(true);
    expect(debeAvisarAlSalir(clic({ href: "/moddulo/proyecto/p1/documentos?x=1" }), ACTUAL)).toBe(true);
  });
  it("NO avisa: la misma página, un ancla, otro origen (lo cubre beforeunload), nueva pestaña, descarga, clic modificado, botón no principal, ya cancelado, sin href", () => {
    for (const c of [
      clic({ href: "/moddulo/proyecto/p1/documentos" }), clic({ href: "#seccion" }), clic({ href: "https://otro.example/x" }), clic({ target: "_blank" }), clic({ download: true }),
      clic({ ctrl: true }), clic({ meta: true }), clic({ shift: true }), clic({ alt: true }), clic({ button: 1 }), clic({ defaultPrevented: true }), clic({ href: null }), clic({ href: "mailto:a@b.c" }), clic({ href: "javascript:void(0)" }),
    ]) expect(debeAvisarAlSalir(c, ACTUAL), JSON.stringify(c)).toBe(false);
  });
  it("target «_self» cuenta como la misma pestaña", () => expect(debeAvisarAlSalir(clic({ target: "_self" }), ACTUAL)).toBe(true));
  it("un href imposible no rompe", () => expect(debeAvisarAlSalir(clic({ href: "http://" }), ACTUAL)).toBe(false));
});

describe("destino de «Volver»", () => {
  it("atrás SOLO si la pantalla anterior fue otra del MISMO proyecto", () => {
    expect(destinoVolver("/moddulo/proyecto/p1/exploracion", "p1")).toEqual({ tipo: "atras" });
    expect(destinoVolver("/moddulo/proyecto/p1/investigacion", "p1")).toEqual({ tipo: "atras" });
  });
  it("entrada directa, otro proyecto, fuera del proyecto o la propia pantalla: a la PRIMERA fase del proyecto (nunca fuera de él)", () => {
    const primera = { tipo: "ir", href: `/moddulo/proyecto/p1/${PHASE_ORDER[0]}` };
    for (const r of [null, undefined, "", "/moddulo", "/blog", "/moddulo/proyecto/p2/exploracion", "/moddulo/proyecto/p1", "/moddulo/proyecto/p1/documentos", "/moddulo/proyecto/p10/x", "https://otro.example/"]) expect(destinoVolver(r, "p1"), String(r)).toEqual(primera);
  });
});
