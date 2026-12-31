// docs-1b-C1 — Guardas ESTÁTICAS de las operaciones (sin DOM, H-V58): bloqueo síncrono en el hook, botones con `aria-disabled` y no `disabled`, 44 px, nombres accesibles con el nombre del archivo, UNA región viva,
// errores en la fila, foco, textos sin promesas de lectura, y la vista (permisos, claves y nombres recortados).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { respuestaDeEjemplo, ANALISTA, COCONSULTOR, DUENA } from "./__tests__/ejemplos";
import { ESTADO_INICIAL_DOCUMENTOS } from "./estado";
import { TEXTOS_OPERACIONES } from "./textosOperaciones";
import { normalizarRespuestaLista, type RespuestaLista } from "./tipos";
import { vistaDeLista } from "./vista";
import { TEXTOS_GESTION, TEXTO_AVISO_NO_USAR } from "@/lib/moddulo/documentos/textosGestion";

const leer = (f: string) => readFileSync(f, "utf8");
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const DIR = "app/moddulo/proyecto/[projectId]/documentos";
const HOOK = `${DIR}/useOperacionesDocumentos.ts`;
const LISTA = "app/components/shared/documentos/ListaDocumentos.tsx";
const lista = sinComentarios(leer(LISTA));
const hook = sinComentarios(leer(HOOK));

describe("bloqueo por nombre: SÍNCRONO, en el mismo clic", () => {
  it("el hook toma el bloqueo (ref síncrono) ANTES de despachar nada o de llamar al ejecutor, y lo suelta al final", () => {
    const i = hook.indexOf("const ejecutar = useCallback");
    const cuerpo = hook.slice(i);
    expect(cuerpo.indexOf("if (!bloqueo.tomar(p.clave)) return;")).toBeGreaterThan(-1);
    expect(cuerpo.indexOf("if (!bloqueo.tomar(p.clave)) return;")).toBeLessThan(cuerpo.indexOf("despachar({ t: \"iniciar\""));
    expect(cuerpo.indexOf("if (!bloqueo.tomar(p.clave)) return;")).toBeLessThan(cuerpo.indexOf("ejecutarOperacion("));
    expect(cuerpo).toMatch(/\.finally\(\(\) => bloqueo\.soltar\(p\.clave\)\)/);
    expect(hook).toMatch(/const \[bloqueo\] = useState\(\(\) => crearBloqueo\(\)\)/);
  });
  it("el hook nunca espera antes de tomar el bloqueo (ni async ni await entre el clic y `tomar`)", () => {
    const antes = hook.slice(hook.indexOf("const ejecutar = useCallback"), hook.indexOf("bloqueo.tomar("));
    expect(antes).not.toMatch(/\bawait\b|\basync\b/);
  });
});

describe("botones de la lista", () => {
  it("ningún botón usa `disabled`: el nombre ocupado usa `aria-disabled` (el foco no se pierde) y el clic no hace nada", () => {
    expect(lista).not.toMatch(/(?<![-\w])disabled=/);
    expect((lista.match(/aria-disabled=\{bloqueado \|\| undefined\}/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect((lista.match(/if \(!bloqueado\)/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
  it("todo botón nuevo es `BOTON_44` y lleva `aria-label` con el nombre del archivo (nombre recortado)", () => {
    const botones = lista.split("<button").slice(1).map((t) => t.slice(0, t.indexOf("</button>")));
    for (const b of botones) expect(b, b).toMatch(/BOTON_44/);
    for (const clave of ["usarDe", "quitarDe", "quitarVersionDe", "restaurarVersionDe", "deshacerDe"]) expect(lista, clave).toContain(`TO.${clave}(`);
    expect(lista).toMatch(/TO\.usarDe\(f\.nombreCorto\)/);
    expect(lista).toMatch(/title=\{f\.nombre\}/); // el nombre completo, solo en el title
  });
  it("el interruptor es role=switch con aria-checked", () => {
    expect(lista).toMatch(/role="switch" aria-checked=\{f\.gestion\.usar\}/);
  });
  it("UNA sola región viva con SOLO el texto del resultado, siempre montada; «Deshacer» y «Cerrar» van FUERA de ella (A3); sin temporizador; los errores van en la fila con role=alert", () => {
    expect((lista.match(/aria-live="polite" aria-atomic="true"/g) ?? []).length).toBe(1);
    expect(lista).toMatch(/<span role="status" aria-live="polite" aria-atomic="true">\{ops\.aviso\?\.texto\}<\/span>/);
    // Los botones NO están dentro del `<span role="status">` (que solo contiene el texto).
    const region = lista.slice(lista.indexOf('<span role="status" aria-live="polite" aria-atomic="true">'));
    expect(region.slice(0, region.indexOf("</span>"))).not.toMatch(/<button/);
    expect((lista.match(/role="alert"/g) ?? []).length).toBeGreaterThanOrEqual(3);
    for (const f of [LISTA, HOOK, "lib/documentos-cliente/operaciones.ts", "lib/documentos-cliente/ejecutarOperacion.ts"]) expect(sinComentarios(leer(f)), f).not.toMatch(/setTimeout\(\(\) => .*cerrar|ocultarAviso|autoCerrar/);
  });
  it("el foco: «Deshacer» y el nombre de la fila tienen a dónde recibirlo; el encabezado, tabIndex=-1", () => {
    expect(lista).toMatch(/botonDeshacer\.current\.focus\(\)/);
    expect(lista).toMatch(/data-nombre-clave=\{f\.clave\}/);
    expect(lista).toMatch(/ref=\{encabezado\} tabIndex=\{-1\}/);
    expect((lista.match(/tabIndex=\{-1\}/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
  it("sin `window.confirm`; C2: «Poner como actual», «Eliminar definitivamente» (con diálogo propio) y «Terminar de eliminar» entran por el mismo patrón", () => {
    expect(lista).not.toMatch(/confirm\(/);
    expect(lista).toMatch(/accion: "poner_vigente"/);
    expect(lista).toMatch(/TO\.ponerDe\(nombreCorto, v\.numero\)/);
    expect(lista).toMatch(/TO\.eliminarDe\(/);
    expect(lista).toMatch(/TO\.terminarEliminarDe\(/);
    expect(lista).toMatch(/<DialogoConfirmar/);
  });
});

describe("textos: ninguno promete ni niega que un análisis lea el documento (H-V204)", () => {
  const textos = (o: unknown): string[] => (typeof o === "function" ? [(o as (...a: never[]) => string)(...([ "Informe.pdf", 2 ] as never[]))] : typeof o === "string" ? [o] : []);
  const propios = Object.values(TEXTOS_OPERACIONES).flatMap(textos);
  it("los textos propios de las operaciones", () => {
    expect(propios.length).toBeGreaterThan(30);
    for (const t of propios) expect(t, t).not.toMatch(/an[aá]lisis|\blee\b|\bleer\b|leyó|lectura|\bleído/i);
  });
  it("los textos del servidor que muestra la pantalla para «usar» y el aviso fijo, y la etiqueta «No usar»", () => {
    for (const t of [TEXTOS_GESTION.usar_si, TEXTOS_GESTION.usar_no, TEXTO_AVISO_NO_USAR]) expect(t, t).not.toMatch(/an[aá]lisis|\blee\b|\bleer\b|lectura/i);
    expect(TEXTOS_GESTION.usar_si).toBe("Marcamos este documento para usar.");
    expect(TEXTOS_GESTION.usar_no).toBe("Marcamos este documento como «no usar». Se queda en la lista.");
    expect(TEXTO_AVISO_NO_USAR).toBe("Los documentos marcados «no usar» se quedan en la lista.");
  });
  it("los textos aprobados de «usar» y el aviso fijo bajo la lista", () => {
    expect(TEXTOS_OPERACIONES.usarSi("X")).toBe("Marcamos «X» para usar.");
    expect(TEXTOS_OPERACIONES.usarNo("X")).toBe("Marcamos «X» como «no usar». Se queda en la lista.");
  });
  it("el texto de restaurar sobre un nombre con actual nombra «Poner como actual» y ese botón EXISTE con ese mismo rótulo (C2, H-V224 resuelto)", () => {
    expect(TEXTOS_GESTION.restaurado_anterior).toContain("«Poner como actual»");
    expect(TEXTOS_OPERACIONES.restauradoAnterior("X")).toContain("«X»");
    expect(TEXTOS_OPERACIONES.restauradoAnterior("X")).toContain(`«${TEXTOS_OPERACIONES.ponerComoActual}»`);
    expect(leer(LISTA)).toContain("TO.ponerComoActual");
  });
});

describe("la vista: permisos, clave estable y nombres recortados", () => {
  const v = (l: RespuestaLista, formatearNombre?: (n: string) => string) => {
    const r = vistaDeLista({ ...ESTADO_INICIAL_DOCUMENTOS, fase: "listo", datos: l }, { formatearNombre });
    if (r.tipo !== "lista") throw new Error("no es lista");
    return r;
  };
  const conVersiones = respuestaDeEjemplo({
    documentos: [{ ...respuestaDeEjemplo().documentos[0], versiones: [{ docId: "d_a", version: 1, fecha: "2026-12-01T00:00:00Z", estado: "anterior" as const, estadoTexto: "Versión anterior" }, { docId: "d_q", version: 0, fecha: "2026-11-01T00:00:00Z", estado: "quitado" as const, estadoTexto: "Quitado" }] }],
    quitados: [{ clave: "viejo.pdf", nombre: "Viejo.pdf", versiones: [{ docId: "d_x", version: 2, fecha: "2026-12-01T00:00:00Z", estado: "quitado" as const, estadoTexto: "Quitado" }, { docId: "d_y", version: 1, fecha: "2026-11-01T00:00:00Z", estado: "anterior" as const, estadoTexto: "Versión anterior" }] }],
  });
  it("dueña y co-consultor: interruptor y «Quitar» en la actual, «Quitar» en las anteriores y «Restaurar» en las quitadas; «Poner como actual» en las anteriores y en las quitadas de un nombre con actual; solo la dueña elimina", () => {
    for (const [permisos, eliminar] of [[DUENA, true], [COCONSULTOR, false]] as const) {
      const r = v({ ...conVersiones, permisos });
      expect(r.filas[0].gestion).toEqual({ usar: true, eliminar });
      expect(r.filas[0].versiones?.items.map((i) => i.accion)).toEqual(["quitar", "restaurar"]);
      expect(r.filas[0].versiones?.items.map((i) => i.poner)).toEqual([true, true]);
      expect(r.quitados?.items[0].versiones.map((i) => i.accion)).toEqual(["restaurar", null]);
      // En un nombre SIN actual, restaurar ya la deja como actual: solo la «anterior» ofrece «Poner como actual».
      expect(r.quitados?.items[0].versiones.map((i) => i.poner)).toEqual([false, true]);
      expect(r.quitados?.items[0].eliminar).toBe(eliminar);
    }
  });
  it("analista: ningún botón (solo ver); la vista no lleva «eliminar» ni «poner como actual»", () => {
    const r = v({ ...conVersiones, permisos: ANALISTA });
    expect(r.filas[0].gestion).toBeNull();
    expect(r.filas[0].versiones?.items.every((i) => i.accion === null && !i.poner)).toBe(true);
    expect(r.quitados?.items[0].versiones.every((i) => i.accion === null && !i.poner)).toBe(true);
    expect(r.quitados?.items[0].eliminar).toBe(false);
  });
  it("la fila y la versión abierta se identifican por la CLAVE del nombre (no por el docId de la actual, que cambia)", () => {
    const l = respuestaDeEjemplo({ documentos: [{ ...respuestaDeEjemplo().documentos[0], clave: "informe.pdf" }] });
    const a = vistaDeLista({ ...ESTADO_INICIAL_DOCUMENTOS, fase: "listo", datos: l, versionesAbiertas: ["informe.pdf"] });
    expect(a.tipo === "lista" && a.filas[0].clave).toBe("informe.pdf");
    const otro = respuestaDeEjemplo({ documentos: [{ ...l.documentos[0], docId: "d_otra_version" }] });
    expect(v(otro).filas[0].clave).toBe("informe.pdf");
    expect(v(conVersiones).quitados?.items[0].clave).toBe("viejo.pdf");
  });
  it("los nombres de mensajes y botones salen recortados (`formatearNombre`); el nombre completo se conserva para el title", () => {
    const largo = "N".repeat(300) + ".pdf";
    const l = respuestaDeEjemplo({ documentos: [{ ...respuestaDeEjemplo().documentos[0], nombre: largo }] });
    const r = v(l, (n) => n.slice(0, 20));
    expect(r.filas[0].nombre).toBe(largo);
    expect(r.filas[0].nombreCorto).toHaveLength(20);
  });
  it("un servidor anterior sin `clave`: se usa el nombre en minúsculas", () => {
    const crudo = JSON.parse(JSON.stringify(respuestaDeEjemplo()));
    delete crudo.documentos[0].clave;
    expect(normalizarRespuestaLista(crudo)?.documentos[0].clave).toBe("informe de prueba.pdf");
  });
});

describe("el hook de Moddulo", () => {
  it("usa `nombreParaMostrar` para los nombres, el texto del servidor por código y el adaptador de operaciones (un solo POST por documento)", () => {
    expect(hook).toMatch(/nombreParaMostrar\(nombre\)/);
    expect(hook).toMatch(/TEXTOS_GESTION/);
    expect(sinComentarios(leer(`${DIR}/adaptadorOperaciones.ts`))).toMatch(/method: "POST"/);
    expect((sinComentarios(leer(`${DIR}/adaptadorOperaciones.ts`)).match(/fetch\(/g) ?? []).length).toBe(1);
    expect(sinComentarios(leer(`${DIR}/page.tsx`))).toMatch(/formatearNombre: formatearNombreDocumento/);
  });
  it("la capa genérica de operaciones no importa React, Firebase, next ni Moddulo", () => {
    for (const n of ["operaciones", "ejecutarOperacion", "textosOperaciones"]) expect(sinComentarios(leer(`lib/documentos-cliente/${n}.ts`)), n).not.toMatch(/from "(react|next|firebase|@\/app|@\/lib\/moddulo|@\/firebase)/);
  });
  it("si el ejecutor llegara a lanzar, el nombre no se queda «en curso» para siempre", () => {
    expect(hook).toMatch(/\.catch\(\(\) => \{[\s\S]*despachar\(\{ t: "terminar"/);
  });
});
