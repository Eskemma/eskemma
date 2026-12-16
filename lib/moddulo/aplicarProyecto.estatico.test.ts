// C4c-2b — pruebas ESTÁTICAS de `aplicarProyecto` (página de la Fase 2): el repo no tiene pruebas de DOM, así que se lee el
// código con el compilador de TypeScript y se exige lo que no puede perderse sin que nadie lo note:
//   1. el MONTAJE ejecuta exactamente las mismas llamadas en el mismo orden que el cuerpo original (f23fc0d, congelado aquí);
//   2. cada `set*` del cuerpo está clasificado (limpiar / saltar / aplicar) y la clasificación es cierta en el código;
//   3. el cuerpo no lee ningún VALOR de estado del componente (solo `projectId`, `m1`, `alReabrirRef`): el cierre del último
//      render es equivalente al del primero para el montaje;
//   4. el montaje y la recarga llaman a la MISMA función por la misma ref, y la ref se asigna antes del efecto de montaje.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { APLICAR_SIEMPRE, LIMPIAR_AL_RECARGAR, SALTAR_AL_RECARGAR } from "./clasificacionAplicarProyecto";

const RUTA = join(__dirname, "..", "..", "app/moddulo/proyecto/[projectId]/exploracion/page.tsx");
const fuente = readFileSync(RUTA, "utf8");
const sf = ts.createSourceFile(RUTA, fuente, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** Secuencia de llamadas del cuerpo ORIGINAL del `.then` del efecto de montaje, tomada de f23fc0d (47 llamadas). */
const SECUENCIA_ORIGINAL_F23FC0D = [
  "setProjectType", "setProjectName", "setProjectColor", "setProjectTerritory", "setXpcto", "setForm", "setEditForm", "setMode",
  "setReportText", "aplicarNotaOrigen", "setDvs", "setShowLanding", "setShowReporte", "setDraftDVS", "m1.aplicarGet",
  "setMotorAprobaciones", "setMapaPESTEL", "setXpctoStaleChanges", "setTerritorioStaleChanges", "setLastUnlinkedPestAnalysisId",
  "setPestAnalysisId", "setPestProjectId", "setPestlVia", "setPestStageLoading", "fetch", "setPestCurrentStage", "setOrigenPestel",
  "setPestStageLoading", "setPestPendienteId", "setPestlVia", "setPestStageLoading", "fetch", "setPendienteHuerfano",
  "setPestCurrentStage", "setPendienteArchivado", "setPestStageLoading", "setPestlVia", "setPestlVia", "setPestStageLoading",
  "fetch", "setPestPendienteId", "setPestlVia", "setPestCurrentStage", "setPendienteArchivado", "setPestStageLoading",
  "setShowLanding", "setPhaseStatusF1",
];
/** H-V140: el montaje agrega dos llamadas AL FINAL (historial del chat y bandera de listo); el resto sigue idéntico a f23fc0d. */
const SECUENCIA_VIGENTE = [...SECUENCIA_ORIGINAL_F23FC0D, "setChatMessages", "setChatListo"];

let funcion: ts.FunctionDeclaration | undefined;
const estadosDelComponente = new Set<string>();
(function visitar(n: ts.Node) {
  if (ts.isFunctionDeclaration(n) && n.name?.text === "aplicarProyecto") funcion = n;
  if (
    ts.isVariableDeclaration(n) && ts.isArrayBindingPattern(n.name) && n.initializer && ts.isCallExpression(n.initializer) &&
    n.initializer.expression.getText() === "useState"
  ) {
    for (const e of n.name.elements) if (ts.isBindingElement(e) && ts.isIdentifier(e.name)) estadosDelComponente.add(e.name.text);
  }
  ts.forEachChild(n, visitar);
})(sf);

interface Llamada { nombre: string; nodo: ts.CallExpression }
const nombreDeLlamada = (c: ts.CallExpression): string | null => {
  const e = c.expression;
  if (ts.isIdentifier(e)) return /^(set[A-Z]\w*|aplicarNotaOrigen|fetch)$/.test(e.text) ? e.text : null;
  if (ts.isPropertyAccessExpression(e) && e.expression.getText() === "m1") return `m1.${e.name.text}`;
  return null;
};
const llamadas: Llamada[] = [];
if (funcion) {
  (function recoger(n: ts.Node) {
    if (ts.isCallExpression(n)) {
      const nombre = nombreDeLlamada(n);
      if (nombre) llamadas.push({ nombre, nodo: n });
    }
    ts.forEachChild(n, recoger);
  })(funcion);
}

/** ¿La llamada está dentro del `then` de un `if` cuya condición cumple `pred`? */
function bajoIf(l: Llamada, pred: (cond: string) => boolean): boolean {
  let n: ts.Node = l.nodo;
  while (n.parent && n.parent !== funcion) {
    const padre: ts.Node = n.parent;
    if (ts.isIfStatement(padre) && padre.thenStatement === n && pred(padre.expression.getText())) return true;
    n = padre;
  }
  return false;
}
const bajoMontaje = (l: Llamada) => bajoIf(l, (c) => /(^|[^!])\bmontaje\b/.test(c) && !c.startsWith("!montaje"));
const bajoRecarga = (l: Llamada) => bajoIf(l, (c) => c === "!montaje");

describe("aplicarProyecto existe y la página lo usa por una sola ref", () => {
  it("la función está declarada con el modo y el predicado de vigencia", () => {
    expect(funcion).toBeDefined();
    expect(funcion?.getText()).toMatch(/^function aplicarProyecto\(data: any, modo: "montaje" \| "recarga", vigente: \(\) => boolean = \(\) => true\)/);
  });
  it("el efecto de montaje y el de recarga llaman a la MISMA función por `aplicarProyectoRef.current`, y no hay otro llamador", () => {
    expect((fuente.match(/aplicarProyectoRef\.current\(/g) ?? []).length).toBe(2);
    expect(fuente).toMatch(/\.then\(\(data\) => aplicarProyectoRef\.current\(data, "montaje"\)\)/);
    expect(fuente).toMatch(/aplicarProyectoRef\.current\(data, "recarga", vigente\)/);
    // la única aparición de `aplicarProyecto(` es su declaración: nadie la llama directo (se llama siempre por la ref)
    expect((fuente.match(/\baplicarProyecto\(/g) ?? []).length).toBe(1);
  });
  it("la ref se asigna con un efecto SIN dependencias declarado ANTES del efecto de montaje (el montaje ve el cierre del primer render)", () => {
    const asignar = fuente.indexOf("useEffect(() => { aplicarProyectoRef.current = aplicarProyecto; });");
    const montaje = fuente.indexOf("// Cargar proyecto al montar");
    expect(asignar).toBeGreaterThan(-1);
    expect(montaje).toBeGreaterThan(asignar);
    expect((fuente.match(/aplicarProyectoRef\.current = /g) ?? []).length).toBe(1); // solo en ese efecto, nunca durante el render
  });
});

describe("1. el montaje ejecuta las mismas llamadas, en el mismo orden, que el cuerpo original", () => {
  it("fuera del bloque exclusivo de recarga la secuencia es EXACTAMENTE la de f23fc0d (set*, m1.aplicarGet, aplicarNotaOrigen, fetch)", () => {
    const delMontaje = llamadas.filter((l) => !bajoRecarga(l)).map((l) => l.nombre);
    expect(delMontaje).toEqual(SECUENCIA_VIGENTE);
  });
  it("la secuencia congelada tiene 47 llamadas (si cambia, alguien editó la prueba, no el código)", () => {
    expect(SECUENCIA_ORIGINAL_F23FC0D).toHaveLength(47);
    expect(SECUENCIA_VIGENTE).toHaveLength(49);
    expect(SECUENCIA_VIGENTE.slice(0, 47)).toEqual(SECUENCIA_ORIGINAL_F23FC0D);
  });
});

describe("2. cada actualización de estado está clasificada y la clasificación es cierta", () => {
  const nombres = [...new Set(llamadas.map((l) => l.nombre).filter((n) => n !== "fetch"))];
  const todas = new Set<string>([...LIMPIAR_AL_RECARGAR, ...SALTAR_AL_RECARGAR, ...APLICAR_SIEMPRE]);

  it("FALLA si el cuerpo usa un set*/acción que no está en ninguna de las tres listas", () => {
    expect(nombres.filter((n) => !todas.has(n))).toEqual([]);
  });
  it("FALLA si una lista nombra algo que el cuerpo ya no usa (la clasificación no se pudre)", () => {
    expect([...todas].filter((n) => !nombres.includes(n))).toEqual([]);
  });
  it("una misma acción no está a la vez en «saltar» y en «aplicar» o «limpiar» (serían contradictorias)", () => {
    const saltar = new Set<string>(SALTAR_AL_RECARGAR);
    expect([...LIMPIAR_AL_RECARGAR, ...APLICAR_SIEMPRE].filter((n) => saltar.has(n))).toEqual([]);
  });
  it("SALTAR: toda llamada está bajo un `if (montaje …)` (nunca corre en recarga)", () => {
    const saltar = new Set<string>(SALTAR_AL_RECARGAR);
    const sueltas = llamadas.filter((l) => saltar.has(l.nombre) && !bajoMontaje(l)).map((l) => `${l.nombre}@${l.nodo.getStart(sf)}`);
    expect(sueltas).toEqual([]);
  });
  it("LIMPIAR: cada acción se reinicia en el bloque exclusivo de recarga (`if (!montaje)`)", () => {
    for (const n of LIMPIAR_AL_RECARGAR) expect(llamadas.some((l) => l.nombre === n && bajoRecarga(l)), n).toBe(true);
  });
  it("APLICAR: cada acción corre sin guarda de montaje al menos una vez fuera del bloque de recarga", () => {
    for (const n of APLICAR_SIEMPRE) {
      expect(llamadas.some((l) => l.nombre === n && !bajoMontaje(l) && !bajoRecarga(l)), n).toBe(true);
    }
  });
  it("lo que el cuerpo NO limpia ni salta se reconoce: el bloque de recarga solo contiene reinicios de la lista LIMPIAR", () => {
    const lim = new Set<string>(LIMPIAR_AL_RECARGAR);
    expect(llamadas.filter(bajoRecarga).filter((l) => !lim.has(l.nombre)).map((l) => l.nombre)).toEqual([]);
  });
});

describe("3. el cuerpo no lee valores de estado del componente (solo sus setters, `projectId`, `m1` y `alReabrirRef`)", () => {
  it("ningún identificador del cuerpo es una variable de `useState` (los nombres de propiedad no cuentan)", () => {
    const leidos = new Set<string>();
    if (funcion) {
      (function ir(n: ts.Node) {
        if (ts.isIdentifier(n)) {
          const p = n.parent;
          const esPropiedad = (ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isPropertyAssignment(p) && p.name === n);
          if (!esPropiedad && !/^set[A-Z]/.test(n.text) && estadosDelComponente.has(n.text)) leidos.add(n.text);
        }
        ts.forEachChild(n, ir);
      })(funcion);
    }
    expect([...leidos]).toEqual([]);
  });
  it("lo único de fuera que usa el cuerpo es `projectId`, `m1`, `alReabrirRef` y `aplicarNotaOrigen`", () => {
    const cuerpo = funcion?.getText() ?? "";
    expect(cuerpo).toMatch(/\$\{projectId\}/);
    expect(cuerpo).toMatch(/alReabrirRef\.current\(\)/);
    expect(cuerpo).not.toMatch(/\b(router|searchParams|pathname)\b/);
  });
});

describe("4. la recarga: una sola suscripción por proyecto, limpieza al desmontar y respuestas tardías descartadas", () => {
  it("se suscribe con el id del proyecto y el efecto devuelve la limpieza (invalidar + desuscribir)", () => {
    expect(fuente).toMatch(/suscribirProyectoActualizado\(projectId, \(\) => \{\s*const id = control\.iniciar\(\);/);
    expect(fuente).toMatch(/return \(\) => \{\s*control\.invalidar\(\);\s*desuscribir\(\);\s*\};\s*\}, \[projectId\]\);/);
  });
  it("la respuesta solo se aplica si sigue vigente, y el predicado viaja a la función (para el find-linked-pestel)", () => {
    expect(fuente).toMatch(/if \(!vigente\(\)\) return;\s*if \(data\?\.project\) aplicarProyectoRef\.current\(data, "recarga", vigente\);/);
    const cuerpo = funcion?.getText() ?? "";
    expect((cuerpo.match(/if \(!vigente\(\)\) return;/g) ?? []).length).toBe(3); // los 3 find-linked-pestel
    expect((cuerpo.match(/if \(vigente\(\)\) setPestStageLoading\(false\)/g) ?? []).length).toBe(3);
  });
  it("tras aplicar en recarga la pantalla sale de la edición/reporte como al reabrir el M1", () => {
    expect(funcion?.getText()).toMatch(/if \(!montaje\) alReabrirRef\.current\(\);\s*\}$/);
  });
  it("si el GET falla se avisa en el encabezado (no queda una pantalla vieja sin decirlo)", () => {
    expect(fuente).toMatch(/else setSaveError\(TEXTO_RECARGA_FALLIDA\)/);
    expect(fuente).toMatch(/\.catch\(\(\) => \{\s*if \(vigente\(\)\) setSaveError\(TEXTO_RECARGA_FALLIDA\);/);
  });
});
