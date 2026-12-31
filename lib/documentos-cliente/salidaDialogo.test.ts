// docs-1b-B3a — Diálogo propio de salida, fila del encabezado, nombre largo en la cola, botones de 44 px y «Qué cuenta en el total». Lógica pura + guardas estáticas (sin DOM, H-V58).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nombreParaMostrar } from "@/lib/moddulo/documentos/nombres";
import { rutaDeDestino } from "./salida";
import { TEXTOS_SUBIDA } from "./textosSubida";
import { COLA_INICIAL as estadoInicial, reducirCola } from "./cola";
import { vistaDeSubida } from "./vistaSubida";

const leer = (p: string) => readFileSync(p, "utf8");
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const PAGINA = "app/moddulo/proyecto/[projectId]/documentos/page.tsx";
const DIALOGO = "app/components/shared/documentos/DialogoSalida.tsx";
const AVISO = "app/components/shared/documentos/useAvisoSalida.ts";
const LISTA = "app/components/shared/documentos/ListaDocumentos.tsx";
const SUBIDA = "app/components/shared/documentos/SubidaDocumentos.tsx";
const ACTUAL = { origin: "https://app.eskemma.test", pathname: "/moddulo/proyecto/p1/documentos", search: "" };

describe("destino al que navega «Salir y cancelar»", () => {
  it("ruta + búsqueda + ancla de un enlace interno, relativo o absoluto", () => {
    expect(rutaDeDestino("/moddulo", ACTUAL)).toBe("/moddulo");
    expect(rutaDeDestino("/blog?x=1#a", ACTUAL)).toBe("/blog?x=1#a");
    expect(rutaDeDestino("https://app.eskemma.test/moddulo/proyecto/p1/proposito", ACTUAL)).toBe("/moddulo/proyecto/p1/proposito");
  });
  it("otro origen, vacío o imposible: null (no se navega con el router)", () => {
    expect(rutaDeDestino("https://otro.example/x", ACTUAL)).toBeNull();
    expect(rutaDeDestino(null, ACTUAL)).toBeNull();
    expect(rutaDeDestino("http://", ACTUAL)).toBeNull();
  });
});

describe("textos del diálogo", () => {
  it("son los pedidos, exactos", () => {
    expect(TEXTOS_SUBIDA.avisoSalida).toBe("Hay archivos subiéndose. Si sales ahora, se cancelan. ¿Quieres salir?");
    expect(TEXTOS_SUBIDA.seguirSubiendo).toBe("Seguir subiendo");
    expect(TEXTOS_SUBIDA.salirYCancelar).toBe("Salir y cancelar");
  });
});

describe("diálogo propio: ya no hay window.confirm/alert/prompt en la pantalla", () => {
  const ARCHIVOS: string[] = [];
  const recorrer = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) recorrer(p);
      else if (/\.tsx?$/.test(n) && !/\.test\./.test(n)) ARCHIVOS.push(p);
    }
  };
  recorrer("app/moddulo/proyecto/[projectId]/documentos");
  recorrer("app/components/shared/documentos");
  recorrer("lib/documentos-cliente");
  it("ningún archivo de la pantalla usa confirm/alert/prompt del navegador", () => {
    expect(ARCHIVOS.length).toBeGreaterThan(10);
    for (const f of ARCHIVOS) expect(sinComentarios(leer(f)), f).not.toMatch(/\b(window\.)?(confirm|alert|prompt)\(/);
  });
  it("el diálogo es alertdialog, enfoca «Seguir subiendo», Escape = seguir, el Tab da la vuelta y el foco vuelve a quien lo abrió", () => {
    const d = sinComentarios(leer(DIALOGO));
    expect(d).toMatch(/role="alertdialog"/);
    expect(d).toMatch(/aria-modal="true"/);
    expect(d).toMatch(/seguirRef\.current\?\.focus\(\)/);
    expect(d).toMatch(/e\.key === "Escape"[\s\S]*onSeguirRef\.current\(\)/);
    expect(d).toMatch(/e\.key !== "Tab"/);
    expect(d).toMatch(/quienAbrio\?\.focus\(\)/);
    expect(d).toMatch(/BOTON_44/);
    expect(d).toMatch(/min-h-\[44px\]/);
    expect(d).toMatch(/dark:bg-\[#18324A\]/);
  });
  it("el hook abre el diálogo en un clic interno (sin navegar) y mantiene beforeunload; sin trabajo se cierra", () => {
    const a = sinComentarios(leer(AVISO));
    expect(a).toMatch(/addEventListener\("beforeunload"/);
    expect(a).toMatch(/if \(!activo\) \{\s*setPendiente\(null\);\s*confirmacion\.reiniciar\(\);/);
    expect(a).toMatch(/if \(!activo\) ejecutar\(\);\s*else \{\s*confirmacion\.reiniciar\(\);\s*setPendiente\(\{ ejecutar \}\);/);
  });
  it("la página usa el diálogo para «Volver» y para los enlaces, con los tres textos", () => {
    const p = sinComentarios(leer(PAGINA));
    expect(p).toMatch(/<DialogoSalida textos=\{textosSalida\}/);
    expect(p).toMatch(/mensaje: TEXTOS_SUBIDA\.avisoSalida, seguir: TEXTOS_SUBIDA\.seguirSubiendo, salir: TEXTOS_SUBIDA\.salirYCancelar/); // con subidas manda el texto de las subidas (C2: con solo operaciones, el suyo)
    expect(p).toMatch(/aviso\.pedirSalir\(/);
  });
});

describe("fila del encabezado: título a la izquierda y «Volver» a la derecha, en una sola fila", () => {
  const p = sinComentarios(leer(PAGINA));
  it("el h1 va ANTES que el botón en el DOM (orden visual = orden del lector)", () => {
    expect(p.indexOf("<h1")).toBeGreaterThan(-1);
    expect(p.indexOf("<h1")).toBeLessThan(p.indexOf("onClick={volver}"));
  });
  it("la fila NO se envuelve (sin flex-wrap), reparte con justify-between y el botón no se encoge ni baja de 44 px", () => {
    expect(p).toMatch(/<div className="flex items-start justify-between gap-3">\s*<h1/);
    expect(p).not.toMatch(/flex-wrap[^"]*"\s*>\s*<h1|<button[^>]*onClick=\{volver\}[^>]*flex-wrap/);
    expect(p).toMatch(/min-h-\[44px\] shrink-0/);
  });
  it("el título se parte en dos líneas (break-words), nunca con puntos suspensivos, y no baja de 24 px en negritas", () => {
    expect(p).toMatch(/<h1 className="min-w-0 break-words text-2xl font-bold /);
    expect(p).not.toMatch(/<h1[^>]*truncate/);
  });
});

describe("botones de la lista y «Qué cuenta en el total»", () => {
  const l = sinComentarios(leer(LISTA));
  it("todos los botones de la lista usan BOTON_44 (44 px también en escritorio); el panel de historial sigue con BOTON", () => {
    const botones = l.split("<button").slice(1).map((t) => t.slice(0, t.indexOf("</button>")));
    expect(botones.length).toBeGreaterThanOrEqual(4);
    for (const b of botones) expect(b, b).toMatch(/BOTON_44/);
    expect(l).not.toMatch(/\bBOTON\b[^_]/);
    const panel = sinComentarios(leer("app/moddulo/components/estilosPanel.ts"));
    expect(panel).not.toMatch(/BOTON_44/);
  });
  it("el botón de «Qué cuenta en el total» queda alineado al MISMO borde izquierdo que los contadores de arriba (A2: sin margen negativo) y conserva su área de toque", () => {
    expect(l).toMatch(/aria-controls=\{idInfo\} className=\{`\$\{BOTON_44\} gap-2 border-transparent`\}/);
    expect(l).not.toMatch(/-ml-3/);
  });
});

describe("nombre largo en la cola", () => {
  const largo = `${"A".repeat(200)}.pdf`;
  it("se recorta como en la lista (misma función, conserva la extensión) y el nombre completo queda para el title", () => {
    const cola = reducirCola(estadoInicial, { t: "agregar", archivos: [{ id: "a1", nombre: largo }] });
    const v = vistaDeSubida(null, cola, () => null, "PDF", (n) => nombreParaMostrar(n));
    expect(Array.from(v.items[0].nombre).length).toBeLessThanOrEqual(120);
    expect(v.items[0].nombre.endsWith(".pdf")).toBe(true);
    expect(v.items[0].nombreCompleto).toBe(largo);
    expect(v.items[0].etiquetaProgreso).toContain(v.items[0].nombre);
  });
  it("sin formateador el nombre no cambia (la capa genérica no importa nada de Moddulo)", () => {
    const cola = reducirCola(estadoInicial, { t: "agregar", archivos: [{ id: "a1", nombre: largo }] });
    expect(vistaDeSubida(null, cola, () => null, "PDF").items[0].nombre).toBe(largo);
  });
  it("la pantalla pone el nombre completo en title y el hook usa nombreParaMostrar", () => {
    expect(sinComentarios(leer(SUBIDA))).toMatch(/<p title=\{i\.nombreCompleto\}/);
    expect(sinComentarios(leer("app/moddulo/proyecto/[projectId]/documentos/useSubidaDocumentos.ts"))).toMatch(/\(n\) => nombreParaMostrar\(n\)/);
  });
});

describe("agregar archivos no quita filas existentes (pregunta 1.1)", () => {
  it("las filas «listo» y las fallidas con «Reintentar» se conservan al elegir más archivos (incluso el mismo)", () => {
    let c = reducirCola(estadoInicial, { t: "agregar", archivos: [{ id: "a1", nombre: "x.pdf" }, { id: "a2", nombre: "y.pdf" }] });
    c = { ...c, items: c.items.map((i) => (i.id === "a1" ? { ...i, estado: "listo" as const } : { ...i, estado: "fallo" as const, reintentable: true, codigo: "red_subida", ambiguo: false })) };
    const n = reducirCola(c, { t: "agregar", archivos: [{ id: "a3", nombre: "y.pdf" }] });
    expect(n.items.map((i) => i.id)).toEqual(["a1", "a2", "a3"]);
  });
});
