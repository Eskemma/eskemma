// C4c-2b — pruebas ESTÁTICAS PARALELAS del cableado de «Volver a una versión anterior del análisis» (Fase 2). Las de F3 están en
// `volver.estatico.test.ts` y NO se extienden: F2 y F3 son cableados paralelos (H-V100). Aquí se fija lo propio de F2 y que el
// guard de F3 sigue siendo de F3 (el botón y la vista de una fase nunca se ofrecen en la otra).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ariaBotonVolverF2, TEXTOS_VISTA_VOLVER_F2 } from "@/lib/moddulo/versionado/estadoVolverF2";

const RAIZ = join(__dirname, "..", "..", "..");
const leer = (rel: string) => readFileSync(join(RAIZ, rel), "utf8");
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const panel = sinComentarios(leer("app/moddulo/components/PanelHistorial.tsx"));
const vista = sinComentarios(leer("app/moddulo/components/VistaVolverF2.tsx"));
const hook = sinComentarios(leer("app/moddulo/components/useVolverF2.ts"));
const boton = sinComentarios(leer("app/moddulo/components/HistorialFase.tsx"));
const pagina = sinComentarios(leer("app/moddulo/proyecto/[projectId]/exploracion/page.tsx"));

describe("el botón de F2 solo existe con permiso del servidor y solo en la Fase 2", () => {
  it("`puedeVolverF2` sale de la respuesta del lector, solo en `exploracion`, y es lo que se pasa a la decisión del botón", () => {
    expect(panel).toMatch(/const puedeVolverF2 = fase === "exploracion" && estado\.primera\?\.puedeVolver === true;/);
    expect(panel).toMatch(/puedeVolverF2 && volverF2 && destinosVolverF2DeFila\(f, puedeVolverF2\)/);
  });
  it("HistorialFase pasa `volverF2` solo en la Fase 2 y `volver` solo en F3 (cada fase, su cableado)", () => {
    expect(boton).toMatch(/volverF2=\{\s*h\.fase === "exploracion"\s*\?/);
    expect(boton).toMatch(/volver=\{\s*h\.fase === "investigacion"\s*\?/);
  });
  it("la fecha del botón es la de la FILA con el formateador del panel y la clave de foco es la del reductor de F2", () => {
    expect(panel).toMatch(/versionId: d\.versionId, fechaTexto: fechaTextoDeFila\(f\.en\)/);
    expect(panel).toMatch(/data-volver-clave=\{claveBotonVolverF2\(f\.revisionN\)\}/);
    expect(vista).not.toMatch(/toLocale|new Intl|new Date/);
  });
  it("el panel elige la vista de F2 antes que la de F3 y no mezcla sus estados", () => {
    expect(panel).toMatch(/vista && volverF2 \? \(\s*<VistaVolverF2/);
    expect(panel).toMatch(/\) : vista && volver \? \(\s*<VistaVolver\b/);
    expect(panel).toMatch(/const volverActivo = volver \?\? volverF2;/);
  });
});

describe("la escritura de F2 en vuelo bloquea las salidas igual que la de F3", () => {
  it("`enEscritura` y la salida de la vista se calculan sobre la vista ACTIVA (F2 o F3)", () => {
    expect(panel).toMatch(/const enEscritura = !!volverActivo && volverActivo\.estado\.fase === "volviendo";/);
    expect(panel).toMatch(/if \(vista\) volverActivo\?\.onCancelar\(\);/);
    expect(panel).toMatch(/const faseVolver: FaseVolver = volverActivo\?\.estado\.fase \?\? "reposo";/);
    expect(panel).toMatch(/const claveBoton = volverActivo\?\.clave \?\? null;/);
  });
});

describe("el hook de F2 pide a SU ruta y avisa una sola vez", () => {
  it("POST a /api/moddulo/f2/m1/volver con el cuerpo del reductor de F2; nada de la ruta de F3", () => {
    expect(hook).toMatch(/fetch\("\/api\/moddulo\/f2\/m1\/volver"/);
    expect(hook).toMatch(/cuerpoPeticionVolverF2\(projectId, p\)/);
    expect(hook).not.toMatch(/f3\/resultados\/volver|estadoVolver"/);
  });
  it("`avisarProyectoActualizado` se llama UNA vez, detrás del guardia del efecto de éxito, y el efecto se consume", () => {
    expect((hook.match(/avisarProyectoActualizado\(/g) ?? []).length).toBe(1);
    expect(hook).toMatch(/if \(estado\.efecto !== "avisar_y_recargar" \|\| efectoHecho\.current === estado\.contador\) return;[\s\S]*avisarProyectoActualizado\(projectId\)/);
    expect(hook).toMatch(/dispatch\(\{ tipo: "efecto_hecho" \}\)/);
  });
  it("el efecto de éxito NO depende de la fase de la vista (cerrar antes de que corra no lo pierde)", () => {
    const efecto = hook.slice(hook.indexOf("if (estado.efecto"));
    expect(efecto.slice(0, efecto.indexOf("], [") + 80)).not.toMatch(/estado\.fase/);
  });
  it("tras el éxito se recarga la primera página del historial solo si el panel está abierto", () => {
    expect(boton).toMatch(/useVolverF2\(projectId, \(\) => \{\s*if \(abierto\) h\.actualizar\(\);/);
  });
});

describe("la vista de F2: casilla accesible y sin reintento a ciegas", () => {
  it("la casilla solo se pinta con `ofreceCasillaF2` y es un checkbox dentro de un <label> de al menos 44 px, con ayuda enlazada", () => {
    expect(vista).toMatch(/ofreceCasillaF2\(estado\) && copia && \(/);
    expect(vista).toMatch(/<label className="flex min-h-\[44px\]/);
    expect(vista).toMatch(/<input\s+type="checkbox"/);
    expect(vista).toMatch(/aria-describedby=\{idAyuda\}/);
    expect(vista).toMatch(/htmlFor|<label/);
  });
  it("la casilla manda su valor al reductor (no se guarda en el componente)", () => {
    expect(vista).toMatch(/checked=\{casilla\}/);
    expect(vista).toMatch(/onChange=\{\(ev\) => onCasilla\(ev\.target\.checked\)\}/);
  });
  it("el botón de confirmar solo con `ofreceConfirmarF2`; «Ver el historial» solo con `ofreceVerHistorialF2`; error en role=alert y progreso en role=status", () => {
    expect((vista.match(/onClick=\{onConfirmar\}/g) ?? []).length).toBe(1);
    expect(vista).toMatch(/ofreceConfirmarF2\(estado\) && \(/);
    expect(vista).toMatch(/ofreceVerHistorialF2\(estado\) && <button/);
    expect(vista).toMatch(/role="alert"/);
    expect(vista).toMatch(/role="status"[^>]*>\{TEXTOS_VISTA_VOLVER_F2\.volviendo\}/);
  });
  it("es una vista del mismo diálogo (sin role=dialog propio) y cada <button> usa BOTON (44 px en móvil)", () => {
    expect(vista).not.toMatch(/role="dialog"|aria-modal/);
    const botones = vista.match(/<button[\s\S]*?<\/button>/g) ?? [];
    expect(botones.length).toBeGreaterThan(0);
    for (const b of botones) expect(b).toMatch(/\$\{BOTON\}|BOTON\b/);
  });
  it("el éxito se compone con `textoExitoVolverF2` y la fecha de la fila (no se arma texto aquí)", () => {
    expect(vista).toMatch(/textoExitoVolverF2\(objetivo\?\.fechaTexto \?\? null, exito, versionN\)/);
  });
  it("2c-1: el número de versión sale del `versionId` del objetivo y llega a la apertura, la casilla y el éxito; el botón lleva `aria-label`", () => {
    expect(vista).toMatch(/const versionN = versionDelObjetivoF2\(objetivo\);/);
    expect(vista).toMatch(/apertura\(objetivo\?\.fechaTexto \?\? null, versionN\)/);
    expect(vista).toMatch(/casilla\(fechaTextoDeFila\(copia\.en\), versionN\)/);
    expect(panel).toMatch(/aria-label=\{ariaBotonVolverF2\(versionDeFilaF2\(f\), fechaTextoDeFila\(f\.en\)\)\}/);
  });
  it("2c-1: el `aria-label` empieza con el texto visible del botón (WCAG 2.5.3)", () => {
    expect(panel).toMatch(/\{TEXTOS_VISTA_VOLVER_F2\.botonFila\}/);
    for (const [n, f] of [[3, "hoy"], [3, null], [null, "hoy"]] as const) {
      expect(ariaBotonVolverF2(n, f)?.startsWith(TEXTOS_VISTA_VOLVER_F2.botonFila)).toBe(true);
    }
    expect(ariaBotonVolverF2(null, null)).toBeUndefined();
  });
  it("2c-2a: botón de la Versión 1 solo con permiso en F2, con su clave, su `aria-label` igual al texto y sin fecha", () => {
    expect(panel).toMatch(/puedeVolverF2 && volverF2 && destinoPreviaF2\(f, puedeVolverF2\) && \(/);
    expect(panel).toMatch(/data-volver-clave=\{claveBotonPreviaF2\(f\.revisionN\)\}/);
    expect(panel).toMatch(/aria-label=\{TEXTO_BOTON_PREVIA\}/);
    expect(panel).toMatch(/fechaTexto: null, esPrevia: true/);
  });
  it("2c-2a: la vista dice la línea de la Versión 1 solo si es la previa y el aviso de PESTEL solo con vínculo", () => {
    expect(vista).toMatch(/objetivo\?\.esPrevia && <p[^>]*>\{TEXTOS_VISTA_VOLVER_F2\.lineaPrevia\}/);
    expect(vista).toMatch(/vinculoPestel && <p[^>]*>\{TEXTOS_VISTA_VOLVER_F2\.avisoPestel\}/);
    expect(panel).toMatch(/vinculoPestel=\{estado\.primera\?\.vinculoPestel === true\}/);
  });
  it("2c-1: rótulo, marca propia y nota de la Versión 1 solo en la Fase 2; F1 y F3 conservan su línea", () => {
    expect(panel).toMatch(/fase === "exploracion" \? \(\s*<>\s*<p[^>]*>\{\[rotuloVersionF2\(f\), formatearFechaFila\(f\.en\)\]/);
    expect(panel).toMatch(/\{f\.quien\} · \{formatearFechaFila\(f\.en\)\}/);
    expect(panel).toMatch(/\(fase === "exploracion" \? marcasDeFilaF2\(f\) : marcasDeFila\(f\)\)/);
    expect(panel).toMatch(/fase === "exploracion" && notaVersion1F2\(f\)/);
  });
});

describe("la página de F2: una suscripción por proyecto, por la misma función que el montaje", () => {
  it("se suscribe con el id del proyecto, numera la recarga y solo aplica si sigue vigente", () => {
    expect(pagina).toMatch(/suscribirProyectoActualizado\(projectId, \(\) => \{\s*const id = control\.iniciar\(\);\s*const vigente = \(\) => control\.esVigente\(id\);/);
    expect(pagina).toMatch(/aplicarProyectoRef\.current\(data, "recarga", vigente\)/);
  });
  it("el efecto devuelve la limpieza (invalida las recargas pendientes y se desuscribe)", () => {
    expect(pagina).toMatch(/return \(\) => \{\s*control\.invalidar\(\);\s*desuscribir\(\);\s*\};\s*\}, \[projectId\]\);/);
  });
  it("la recarga NO pide al modelo: solo GET del proyecto (ningún generar/aprobar en el efecto)", () => {
    const i = pagina.indexOf("const control = crearControlRecarga();");
    const efecto = pagina.slice(i, pagina.indexOf("}, [projectId]);", i));
    expect(efecto).not.toMatch(/generate|aprobar|approve|regenerate|web-context|finalize/);
    expect((efecto.match(/fetch\(/g) ?? []).length).toBe(1);
  });
  it("el modal de «Desvincular» dice «Se guardará una copia» solo si el borrador cabe (misma regla de bytes)", () => {
    expect(pagina).toMatch(/copiaSeGuardara: draftDVS !== null && borradorCabeEnCopia\(\{/);
  });
});

describe("F3 sigue siendo F3: ninguna pieza de F3 conoce la Fase 2", () => {
  it("el reductor, el hook y la vista de F3 no mencionan F2 ni su ruta", () => {
    const f3 = [
      sinComentarios(leer("lib/moddulo/versionado/estadoVolver.ts")),
      sinComentarios(leer("app/moddulo/components/useVolver.ts")),
      sinComentarios(leer("app/moddulo/components/VistaVolver.tsx")),
    ];
    for (const s of f3) expect(s).not.toMatch(/f2\/m1\/volver|VolverF2|f2M1|exploracion/);
  });
});
