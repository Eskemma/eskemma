// 2c-1 — textos propios de la Fase 2: títulos, autoría, los cuatro casos EXCLUYENTES de la copia de los motores, número
// de versión (nunca «null» ni «NaN»), marca y nota, `aria-label`, y la regla del servidor que hace cierta la casilla.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ArtefactoDeFila, FilaHistorial } from "@/lib/versionado/lectura";
import { huellaMapaPESTEL } from "@/lib/moddulo/m1Huella";
import { marcasDeFila } from "./estadoPanelHistorial";
import {
  ariaBotonVolverF2, claveBotonPreviaF2, claveBotonVolverF2, textoExitoVolverF2, TEXTOS_VISTA_VOLVER_F2, versionDelObjetivoF2,
} from "./estadoVolverF2";
import { elegirCopiaCandidata } from "./restaurarF2";
import {
  decidirPreviaF2, destinoPreviaF2, detalleF2, estadoCopiaF2, marcasDeFilaF2, notaVersion1F2, quienF2, rotuloVersionF2,
  tituloF2, TEXTO_BOTON_PREVIA, TEXTO_COPIA_F2, versionDeFilaF2,
} from "./textosHistorialF2";
import { versionDeIdF2 } from "./textosVolverF2";

const art = (nombre: string, versionId: string | null): ArtefactoDeFila => ({ nombre, etiqueta: "x", versionId, vigente: false, recuperable: "completo" });
const fila = (o: Partial<FilaHistorial> = {}): FilaHistorial => ({
  revisionN: 3, eventoId: "e", en: null, quien: "Tú", tipo: "ajuste_manual", titulo: "t", detalleTexto: null, motivo: null,
  artefactos: [art("f2M1", "f2M1__000003")], esVigente: false, derivaAntes: false, posteriorALaLectura: false, recuperable: "completo", ...o,
});

describe("títulos", () => {
  it.each([
    ["aprobacion", "Análisis aprobado"],
    ["reapertura", "Análisis reabierto para revisarlo"],
    ["desvinculacion", "Análisis de PESTEL, la app del Hub Centinela, desvinculado"],
    ["restauracion", "Se volvió a una versión anterior del análisis"],
    ["cierre_fase", "Fase 2 cerrada"],
  ])("motivo %s", (motivo, titulo) => expect(tituloF2({ tipo: "ajuste_manual", motivo })).toBe(titulo));
  it("sin motivo conocido: reapertura y restauración por tipo; lo demás «Cambio en el análisis», nunca el código", () => {
    expect(tituloF2({ tipo: "reapertura" })).toBe("Análisis reabierto para revisarlo");
    expect(tituloF2({ tipo: "restauracion" })).toBe("Se volvió a una versión anterior del análisis");
    for (const e of [{ tipo: "ajuste_manual" }, { tipo: "raro", motivo: "raro" }, { motivo: "toString" }, {}]) {
      expect(tituloF2(e)).toBe("Cambio en el análisis");
    }
  });
});

describe("autoría", () => {
  const base = { uidQueMira: "yo", verDetalle: true };
  it("sin autor, quien mira, con nombre, sin nombre y sin permiso", () => {
    expect(quienF2({ ...base, por: null })).toBe("Sin autoría registrada");
    expect(quienF2({ ...base, por: "yo", nombreColaborador: "Raúl" })).toBe("Tú");
    expect(quienF2({ ...base, por: "yo", verDetalle: false })).toBe("Tú");
    expect(quienF2({ ...base, por: "otro", nombreColaborador: " Ana " })).toBe("Ana");
    for (const nombreColaborador of [undefined, "", "   ", 7]) {
      expect(quienF2({ ...base, por: "otro", nombreColaborador })).toBe("Autor sin nombre registrado");
    }
    expect(quienF2({ ...base, por: "otro", nombreColaborador: "Ana", verDetalle: false })).toBe("Nombre no visible");
  });
});

describe("copia de los motores: cuatro casos excluyentes", () => {
  const conCopia = ["f2M1", "f2Motores"];
  const solo = ["f2M1"];
  const casos = [
    ["guardada", { borradorDescartado: true, copiaMotores: true }, conCopia],
    // Deduplicada: el servidor dice que la copia quedó, pero el evento no crea ni lista una versión nueva.
    ["duplicada", { borradorDescartado: true, copiaMotores: true }, solo],
    // `contenidoOmitido`: la versión `f2Motores` EXISTE y se lista, pero sin contenido: no es una copia recuperable.
    ["demasiado_grande", { borradorDescartado: true, copiaMotores: false }, conCopia],
    ["sin_copia", { borradorDescartado: true }, solo],
  ] as const;
  it.each(casos)("%s: su frase y ninguna de las otras tres", (estado, detalle, artefactos) => {
    expect(estadoCopiaF2(detalle, artefactos)).toBe(estado);
    const texto = detalleF2(detalle, artefactos) ?? "";
    for (const [otro, frase] of Object.entries(TEXTO_COPIA_F2)) expect(texto.includes(frase), otro).toBe(otro === estado);
  });
  it("un segundo borrador demasiado grande (sin versión nueva) sigue siendo «demasiado grande», no «duplicada»", () => {
    expect(estadoCopiaF2({ copiaMotores: false }, solo)).toBe("demasiado_grande");
  });
  it("sin borrador no se habla de copia", () => {
    for (const d of [{ borradorDescartado: false }, { teniaAprobacion: true }, null, undefined, [], "x"]) {
      expect(estadoCopiaF2(d, conCopia)).toBeNull();
    }
  });
  it("la frase de copia va después de lo descartado y antes del resto", () => {
    expect(detalleF2({ borradorDescartado: true, motoresAprobadosDescartados: ["M2"], copiaMotores: true, teniaAprobacion: true }, conCopia)).toBe(
      `Se descartaron el borrador de los motores y 1 motor aprobado. ${TEXTO_COPIA_F2.guardada} El análisis estaba aprobado.`
    );
    expect(detalleF2({}, solo)).toBeNull();
  });
});

describe("número de versión: si no se puede interpretar, se omite", () => {
  const MALOS = [null, undefined, "", "f2M1", "f2M1__", "f2M1__abc", "f2M1__000000", "f2M1__-1", "f2M1__1.5", "f2Motores__000002", "cierre:exploracion__000002", 3];
  it("solo `f2M1__<número>` da número", () => {
    expect(versionDeIdF2("f2M1__000012")).toBe(12);
    for (const m of MALOS) expect(versionDeIdF2(m), String(m)).toBeNull();
  });
  it("rótulo, nota, apertura, casilla y aria-label sin «null», «NaN» ni «undefined»", () => {
    for (const m of MALOS) {
      const versionId = m as string;
      const f = fila({ artefactos: [art("f2M1", versionId)] });
      const n = versionDelObjetivoF2({ versionId });
      expect(rotuloVersionF2(f)).toBeNull();
      expect(notaVersion1F2(f)).toBeNull();
      const textos = [
        TEXTOS_VISTA_VOLVER_F2.apertura("hoy", n), TEXTOS_VISTA_VOLVER_F2.casilla("hoy", n),
        ariaBotonVolverF2(n, "hoy") ?? "", ariaBotonVolverF2(n, null) ?? "",
      ];
      for (const t of textos) expect(t).not.toMatch(/null|NaN|undefined|Versión /);
    }
  });
  it("`aria-label` con número, sin número y sin nada", () => {
    expect(ariaBotonVolverF2(3, "hoy")).toBe("Volver a esta versión: Versión 3, del hoy");
    expect(ariaBotonVolverF2(3, null)).toBe("Volver a esta versión: Versión 3");
    expect(ariaBotonVolverF2(null, "hoy")).toBe("Volver a esta versión, del hoy");
    expect(ariaBotonVolverF2(null, null)).toBeUndefined();
  });
  it("solo f2M1 da número: ni las copias ni el cierre; la desvinculación dice «sin análisis»", () => {
    expect(versionDeFilaF2(fila({ artefactos: [art("f2Motores", "f2Motores__000004")] }))).toBeNull();
    expect(rotuloVersionF2(fila({ artefactos: [art("cierre:exploracion", "cierre:exploracion__000002")] }))).toBeNull();
    expect(rotuloVersionF2(fila())).toBe("Versión 3");
    expect(rotuloVersionF2(fila({ motivo: "desvinculacion" }))).toBe("Versión 3 (sin análisis)");
  });
});

describe("nota de la Versión 1 y marca de la fila actual", () => {
  const dos = [art("f2M1", "f2M1__000002")];
  const previaId = "f2M1__000001";
  const base = { versionFila: 2, derivaAntes: false, motivo: "aprobacion", vinculoPestel: false, previaId, existentes: new Set([previaId]) };
  const disponible = { estado: "disponible", versionId: previaId };

  it("solo en la fila de la Versión 2, y no si esa fila viene de un cambio sin registro", () => {
    expect(decidirPreviaF2(base)).toEqual(disponible);
    for (const versionFila of [null, 1, 3]) expect(decidirPreviaF2({ ...base, versionFila })).toBeNull();
    expect(decidirPreviaF2({ ...base, derivaAntes: true })).toBeNull();
  });
  it("podada → no se conserva, con cualquier primer evento y vínculo", () => {
    for (const motivo of ["aprobacion", "reapertura", "desvinculacion", null]) {
      for (const vinculoPestel of [true, false]) {
        expect(decidirPreviaF2({ ...base, motivo, vinculoPestel, existentes: new Set(["f2M1__000002"]) })).toEqual({ estado: "no_conservada" });
      }
    }
  });
  it("desvinculación sin vínculo de PESTEL → sin botón; con vínculo → se ofrece", () => {
    expect(decidirPreviaF2({ ...base, motivo: "desvinculacion" })).toEqual({ estado: "sin_vinculo" });
    expect(decidirPreviaF2({ ...base, motivo: "desvinculacion", vinculoPestel: true })).toEqual(disponible);
  });
  it("aprobación, reapertura y cualquier otro primer evento → se ofrece, con o sin vínculo", () => {
    for (const motivo of ["aprobacion", "reapertura", "restauracion", null]) {
      expect(decidirPreviaF2({ ...base, motivo })).toEqual(disponible);
      expect(decidirPreviaF2({ ...base, motivo, vinculoPestel: true })).toEqual(disponible);
    }
  });
  it("textos exactos y botón solo con permiso y previa disponible", () => {
    expect(notaVersion1F2({ previa: { estado: "disponible", versionId: previaId } })).toBe(
      "La Versión 1 es el análisis como estaba antes de empezar el historial. No tiene fecha ni autor registrados."
    );
    expect(notaVersion1F2({ previa: { estado: "no_conservada" } })).toBe("La Versión 1, el análisis como estaba antes de empezar el historial, ya no se conserva.");
    expect(notaVersion1F2({ previa: { estado: "sin_vinculo" } })).toBe(
      "La Versión 1 es el análisis como estaba antes de empezar el historial. Era un análisis de PESTEL, la app del Hub Centinela, y el proyecto ya no está vinculado, así que no se puede volver a ella desde aquí."
    );
    expect(notaVersion1F2({})).toBeNull();
    expect(destinoPreviaF2({ previa: { estado: "disponible", versionId: previaId } }, true)).toBe(previaId);
    expect(destinoPreviaF2({ previa: { estado: "disponible", versionId: previaId } }, false)).toBeNull();
    for (const previa of [{ estado: "no_conservada" as const }, { estado: "sin_vinculo" as const }, undefined]) {
      expect(destinoPreviaF2({ previa }, true)).toBeNull();
    }
    expect(TEXTO_BOTON_PREVIA).toBe("Volver a la Versión 1");
    expect(claveBotonPreviaF2(4)).not.toBe(claveBotonVolverF2(4));
  });
  it("la vista de la Versión 1: apertura sin fecha, línea propia, éxito y aviso de PESTEL", () => {
    expect(TEXTOS_VISTA_VOLVER_F2.apertura(null, 1)).toBe(
      "Vas a volver a la Versión 1 del análisis. El análisis como está ahora no se borra: queda en el historial y puedes volver a él."
    );
    expect(TEXTOS_VISTA_VOLVER_F2.lineaPrevia).toBe("Es el análisis como estaba antes de empezar el historial: no se sabe cuándo ni quién lo hizo.");
    expect(textoExitoVolverF2(null, null, 1)).toBe("Listo: volviste a la Versión 1 del análisis. El análisis quedó sin aprobar.");
    expect(TEXTOS_VISTA_VOLVER_F2.avisoPestel).toBe(
      "Volver cambia el análisis solo en Moddulo. En PESTEL, la app del Hub Centinela, no se actualiza nada."
    );
  });
  it("en F2 la fila actual dice «★ Último cambio»; las demás marcas y las de F1/F3 no cambian", () => {
    const f = fila({ esVigente: true, derivaAntes: true });
    expect(marcasDeFilaF2(f).map((m) => m.texto)).toEqual(["★ Último cambio", marcasDeFila(f)[1].texto]);
    expect(marcasDeFila(f)[0].texto).toBe("★ Versión actual");
  });
});

// La casilla afirma «generados con el análisis de la Versión N». Eso solo es cierto por la regla del servidor: la copia
// ofrecida es la que tiene en `m1Huella` la huella del mapa de ESA versión (`f2/m1/volver/route.casilla.test.ts`, «la
// pregunta ofrece la copia MÁS RECIENTE con la misma huella del mapa de V» y «un mapa que difiere en un carácter no
// coincide»). Aquí se ata el texto a esa regla: si la regla cambia, esta prueba falla.
describe("la casilla está atada a la regla de la copia candidata", () => {
  const mapaV = { dimensiones: { politico: { resumen: "a" } } };
  const otro = { dimensiones: { politico: { resumen: "b" } } };
  const copia = (id: string, n: number, mapa: object) => ({
    id, data: { artefacto: "f2Motores", n, contenido: { draftDVS: {}, motorAprobaciones: {}, m1Huella: huellaMapaPESTEL(mapa) } },
  });
  it("una copia más nueva de OTRO análisis nunca se ofrece; la ofrecida es la del mapa de la versión", () => {
    const c = elegirCopiaCandidata([copia("f2Motores__000001", 1, mapaV), copia("f2Motores__000002", 2, otro)], mapaV);
    expect(c?.versionId).toBe("f2Motores__000001");
    expect(c?.contenido.m1Huella).toBe(huellaMapaPESTEL(mapaV));
    expect(elegirCopiaCandidata([copia("f2Motores__000002", 2, otro)], mapaV)).toBeNull();
    expect(TEXTOS_VISTA_VOLVER_F2.casilla(null, 3)).toContain("generados con el análisis de la Versión 3");
  });
  it("las pruebas del servidor que fijan la regla siguen existiendo", () => {
    const ruta = readFileSync(join(__dirname, "..", "..", "..", "app/api/moddulo/f2/m1/volver/route.casilla.test.ts"), "utf8");
    expect(ruta).toContain("la pregunta ofrece la copia MÁS RECIENTE con la misma huella del mapa de V");
    expect(ruta).toContain("la emparejadora usa la huella del mapa de V RECALCULADA");
  });
});
