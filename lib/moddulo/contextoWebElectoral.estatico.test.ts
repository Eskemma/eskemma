// lib/moddulo/contextoWebElectoral.estatico.test.ts
// H-V112 — pruebas estáticas (sin DOM) del cableado: abrir F2 solo lee la caché; la búsqueda solo sale del modal; el
// modal genérico usa el MISMO patrón que ModalM1 (foco, Escape y confirmación única) sin tocar ModalM1.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = join(__dirname, "..", "..");
const leer = (r: string) => readFileSync(join(RAIZ, r), "utf8");
const sinComentarios = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const PAGE = sinComentarios(leer("app/moddulo/proyecto/[projectId]/exploracion/page.tsx"));
const WIDGET = sinComentarios(leer("app/moddulo/proyecto/[projectId]/exploracion/components/ContextoWebElectoral.tsx"));
const MODAL = sinComentarios(leer("app/components/shared/ModalAutorizacionIA.tsx"));
const MODAL_M1 = sinComentarios(leer("app/moddulo/proyecto/[projectId]/exploracion/components/ModalM1.tsx"));

describe("abrir F2 no paga", () => {
  it("la página ya no llama a web-context ni dispara una búsqueda por su cuenta", () => {
    expect(PAGE).not.toMatch(/\/api\/moddulo\/f2\/web-context/);
    expect(PAGE).not.toMatch(/"buscar"/);
    expect(PAGE).not.toMatch(/WebElectoralWidget|webElectoralData|webElectoralLoading/);
    expect(PAGE).toMatch(/useContextoWebElectoral\(\s*projectId,\s*isLoaded && aplicaContextoWeb\(\{ type: projectType, territorio: projectTerritory \}\)/);
  });
  it("el efecto del componente solo pide modo cache; el modo buscar solo vive en `buscar`", () => {
    const efecto = WIDGET.slice(WIDGET.indexOf("useEffect("), WIDGET.indexOf("const buscar = useCallback("));
    expect(efecto).toMatch(/modo: "cache"/);
    expect(efecto).not.toMatch(/buscar|autorizarIA/);
    expect((WIDGET.match(/modo: "buscar"/g) ?? []).length).toBe(1);
    const buscar = WIDGET.slice(WIDGET.indexOf("const buscar = useCallback("));
    expect(buscar).toMatch(/modo: "buscar", \.\.\.extra/);
  });
  it("`buscar` solo se invoca desde el onConfirmar del modal (y tiene guarda de doble envío)", () => {
    expect((WIDGET.match(/ctx\.buscar\(/g) ?? []).length).toBe(1);
    expect(WIDGET).toMatch(/onConfirmar=\{\(\) => ctx\.buscar\(\{ autorizarIA: true \}\)\}/);
    expect(WIDGET).toMatch(/if \(buscando\.current\) return;\s*buscando\.current = true;/);
  });
  it("el modal se dibuja una sola vez en la página", () => {
    expect((PAGE.match(/<ModalContextoWebElectoral /g) ?? []).length).toBe(1);
    expect((PAGE.match(/<ContextoWebElectoral ctx=\{contextoWeb\} \/>/g) ?? []).length).toBe(2);
  });
});

describe("ModalAutorizacionIA sigue el patrón de ModalM1 (sin tocar ModalM1)", () => {
  it.each([["ModalAutorizacionIA", MODAL], ["ModalM1", MODAL_M1]])("%s: foco atrapado, Escape, confirmación única y diálogo accesible", (_n, src) => {
    expect(src).toMatch(/useFocusTrap\(true\)/);
    expect(src).toMatch(/useEscapeKey\(true, cancelarSiLibre\)/);
    expect(src).toMatch(/crearConfirmacionUnica\(\)/);
    expect(src).toMatch(/role="dialog"/);
    expect(src).toMatch(/aria-modal="true"/);
    expect(src).toMatch(/aria-labelledby=\{idTitulo\}/);
  });
  it("el modal genérico SIEMPRE confirma una sola vez (es de pago) y bloquea ambos botones mientras tanto", () => {
    expect(MODAL).toMatch(/unica\.intentar\(\(\) => \{\s*setEnviado\(true\);\s*onConfirmar\(\);/);
    expect((MODAL.match(/disabled=\{bloqueado\}/g) ?? []).length).toBe(2);
    expect(MODAL).not.toMatch(/confirmarUnaVez/);
  });
  it("el modal genérico no importa nada de la exploración (es compartido)", () => {
    expect(MODAL).not.toMatch(/exploracion|ModalM1|textosModalM1/);
  });
});
