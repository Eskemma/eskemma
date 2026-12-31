// docs-1b-C2 — Pruebas ESTÁTICAS y de textos de C2 (sin DOM, H-V58): el diálogo «Eliminar definitivamente», la constancia (el texto dice lo que el servidor guarda de verdad), la persona co-consultora (H-V221: NO elimina y nada lo sugiere),
// el diálogo de salida con operaciones y el cableado del hook y la página. Los textos de cada resultado están en `ejecutarOperacion.c2.test.ts`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEXTOS_GESTION } from "../moddulo/documentos/textosGestion";
import { ANALISTA, COCONSULTOR, DUENA, respuestaDeEjemplo } from "./__tests__/ejemplos";
import { ESTADO_INICIAL_DOCUMENTOS } from "./estado";
import { CONSTANCIA, TEXTOS_OPERACIONES as TO } from "./textosOperaciones";
import { TEXTOS_PANTALLA as TP } from "./textos";
import { vistaDeLista } from "./vista";

const raiz = join(__dirname, "..", "..");
const leer = (r: string) => readFileSync(join(raiz, r), "utf8");
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const DIALOGO = "app/components/shared/documentos/DialogoConfirmar.tsx";
const LISTA = "app/components/shared/documentos/ListaDocumentos.tsx";
const PAGINA = "app/moddulo/proyecto/[projectId]/documentos/page.tsx";
const HOOK = "app/moddulo/proyecto/[projectId]/documentos/useOperacionesDocumentos.ts";
const ADAPTADOR = "app/moddulo/proyecto/[projectId]/documentos/adaptadorOperaciones.ts";

describe("«Eliminar definitivamente»: título y botón EXACTOS (H-V225), sin pedir escribir el nombre", () => {
  it("título y botón dicen «Eliminar definitivamente»; nunca «para siempre»", () => {
    expect(TO.dialogoTitulo).toBe("Eliminar definitivamente");
    expect(TO.eliminar).toBe("Eliminar definitivamente");
    const todo = [leer(LISTA), leer(DIALOGO), leer("lib/documentos-cliente/textosOperaciones.ts"), leer("lib/documentos-cliente/textos.ts"), leer("lib/moddulo/documentos/textosGestion.ts")].join("\n");
    expect(sinComentarios(todo)).not.toMatch(/para siempre/i);
  });
  it("el cuerpo nombra el archivo, cuenta las versiones (N = 1 + anteriores y quitadas), avisa que no se puede deshacer y que libera espacio", () => {
    expect(TO.dialogoCuerpo("Informe.pdf", 1)).toBe(`Se borrarán «Informe.pdf» y su archivo. No se puede deshacer. ${CONSTANCIA} Al eliminar se libera espacio en el total de documentos.`);
    expect(TO.dialogoCuerpo("Informe.pdf", 4)).toBe(`Se borrarán «Informe.pdf», sus 4 versiones y sus archivos. No se puede deshacer. ${CONSTANCIA} Al eliminar se libera espacio en el total de documentos.`);
  });
  it("NO se pide escribir el nombre del archivo (ni campo de texto en el diálogo)", () => {
    expect(sinComentarios(leer(DIALOGO))).not.toMatch(/<input|<textarea|onChange/);
  });
  it("N de la vista: la fila cuenta 1 + sus versiones (anteriores Y quitadas); un nombre sin actual cuenta las suyas", () => {
    const v = (permisos = DUENA) => {
      const r = vistaDeLista({ ...ESTADO_INICIAL_DOCUMENTOS, fase: "listo", datos: respuestaDeEjemplo({
        permisos,
        documentos: [{ ...respuestaDeEjemplo().documentos[0], versiones: [{ docId: "d_a", version: 1, fecha: "2026-12-01T00:00:00Z", estado: "anterior", estadoTexto: "Versión anterior" }, { docId: "d_q", version: 0, fecha: "2026-11-01T00:00:00Z", estado: "quitado", estadoTexto: "Quitado" }] }],
        quitados: [{ clave: "viejo.pdf", nombre: "Viejo.pdf", versiones: [{ docId: "d_x", version: 2, fecha: "2026-12-01T00:00:00Z", estado: "quitado", estadoTexto: "Quitado" }, { docId: "d_y", version: 1, fecha: "2026-11-01T00:00:00Z", estado: "anterior", estadoTexto: "Versión anterior" }] }],
      }) });
      if (r.tipo !== "lista") throw new Error("no es lista");
      return r;
    };
    expect(v().filas[0].totalVersiones).toBe(3);
    expect(v().quitados?.items[0].totalVersiones).toBe(2);
  });
});

describe("la constancia: el texto dice lo que el servidor guarda de verdad", () => {
  const servidor = readFileSync(join(raiz, "lib/moddulo/documentos/eliminarDocumento.ts"), "utf8");
  it("el servidor guarda EXACTAMENTE docId, nombre, versión y fecha (sin autor, huella ni contenido) y el texto nombra el nombre, los números de versión y la fecha", () => {
    expect(servidor).toMatch(/tx\.set\(constancias\.doc\(x\.docId\), \{ docId: x\.docId, nombre: x\.nombre, version: x\.version, eliminadoEnMs: fecha \}\)/);
    expect(CONSTANCIA).toBe("Solo queda constancia de que existió: su nombre, sus números de versión y la fecha.");
    expect(TEXTOS_GESTION.eliminado).toContain(CONSTANCIA);
  });
  it("el identificador interno del documento (que sale del contenido y no se muestra) es lo único que la constancia guarda además: se declara aquí, no en pantalla", () => {
    expect(servidor).toMatch(/docId: x\.docId/);
  });
});

describe("H-V221: la persona co-consultora NO elimina y ningún texto lo sugiere", () => {
  it("sin botones de eliminar ni de «Terminar de eliminar» para co-consultora y analista, aunque la lista trajera pendientes", () => {
    for (const permisos of [COCONSULTOR, ANALISTA]) {
      const r = vistaDeLista({ ...ESTADO_INICIAL_DOCUMENTOS, fase: "listo", datos: respuestaDeEjemplo({ permisos, eliminacionesPendientes: [{ docId: "d_p", clave: "plan.pdf", nombre: "Plan.pdf", segundos: 999 }], quitados: [{ clave: "v.pdf", nombre: "V.pdf", versiones: [] }] }) });
      if (r.tipo !== "lista") throw new Error("no es lista");
      expect(r.pendientes[0].terminar).toBeNull();
      expect(r.quitados?.items[0].eliminar).toBe(false);
      for (const f of r.filas) expect(f.gestion === null || f.gestion.eliminar === false).toBe(true);
    }
  });
  it("el aviso de total lleno dice QUIÉN libera espacio: la persona dueña", () => {
    expect(TP.totalCerca(108, 120)).toBe("Este proyecto guarda 108 de 120 documentos (cuentan también las versiones anteriores y los quitados). Quitar no libera espacio. Para liberarlo, la persona dueña debe eliminar definitivamente alguno de los documentos quitados.");
    expect(TP.infoTotal).toContain("lo puede hacer la persona dueña");
  });
  it("los botones de eliminar solo se pintan con el permiso de la vista (`gestion.eliminar`, `q.eliminar`, `p.terminar`)", () => {
    const l = sinComentarios(leer(LISTA));
    expect(l).toMatch(/f\.gestion\.eliminar && \(/);
    expect(l).toMatch(/ops && q\.eliminar && \(/);
    expect(l).toMatch(/if \(!p\.terminar \|\| !ops\) return/);
  });
  it("el texto de la respuesta 403 `solo_duenio` existe y dice lo mismo que la regla", () => {
    expect(TEXTOS_GESTION.solo_duenio).toBe("Solo la persona dueña del proyecto puede eliminar un documento de forma definitiva.");
  });
});

describe("el diálogo `DialogoConfirmar`", () => {
  const d = sinComentarios(leer(DIALOGO));
  it("alertdialog modal con título y cuerpo enlazados; foco inicial en «Cancelar»; Tab circular entre sus dos botones; Escape = cancelar", () => {
    expect(d).toMatch(/role="alertdialog" aria-modal="true" aria-labelledby=\{idTitulo\} aria-describedby=\{idCuerpo\}/);
    expect(d).toMatch(/cancelarRef\.current\?\.focus\(\)/);
    expect(d).toMatch(/e\.key !== "Tab"/);
    expect(d).toMatch(/e\.key === "Escape"/);
    expect(d).toMatch(/quienAbrio\?\.focus\(\)/);
  });
  it("mientras la petición va: botones `aria-disabled` (NO `disabled`: el foco no se pierde), Escape y los botones no cierran, y el botón dice «Eliminando…»", () => {
    expect(d).not.toMatch(/(?<!aria-)\bdisabled=/);
    expect((d.match(/aria-disabled=\{enCurso \|\| undefined\}/g) ?? []).length).toBe(2);
    expect(d).toMatch(/if \(!estado\.current\.enCurso\) estado\.current\.onCancelar\(\)/);
    expect(d).toMatch(/if \(!enCurso\) onCancelar\(\)/);
    expect(d).toMatch(/if \(!enCurso\) onConfirmar\(\)/);
    expect(TO.eliminando).toBe("Eliminando…");
  });
  it("el fondo NO es clicable (no hay manejador de clic en el fondo) y no hay `window.confirm`", () => {
    expect(d).not.toMatch(/window\.confirm|\bconfirm\(/);
    expect(d.split('className="fixed inset-0')[1].split(">")[0]).not.toMatch(/onClick/);
  });
  it("botones de 44 px y el error dentro del diálogo con role=alert", () => {
    expect(d).toMatch(/BOTON_44/);
    expect(d).toMatch(/min-h-\[44px\]/);
    expect(d).toMatch(/\{error && <p role="alert"/);
  });
  it("es genérico: no importa nada de Moddulo ni de Firebase", () => {
    expect(d).not.toMatch(/@\/app\/moddulo|@\/lib\/moddulo|firebase/);
  });
  it("la lista lo abre con el pedido del reductor y le pasa el error y el «en curso» de ESE nombre", () => {
    const l = sinComentarios(leer(LISTA));
    expect(l).toMatch(/<DialogoConfirmar/);
    expect(l).toMatch(/enCurso=\{!!ops\.enCurso\[ops\.confirmando\.clave\]\}/);
    expect(l).toMatch(/error=\{ops\.confirmando\.error\}/);
    expect(l).toMatch(/TO\.dialogoCuerpo\(ops\.confirmando\.nombre, ops\.confirmando\.versiones\)/);
  });
});

describe("cada botón de operación nuevo respeta el bloqueo por nombre (nunca manda una segunda petición con el nombre ocupado)", () => {
  const l = sinComentarios(leer(LISTA));
  it("«Poner como actual», «Eliminar definitivamente» (fila y quitados) y «Terminar de eliminar» comprueban el bloqueo ANTES de operar y usan `aria-disabled`", () => {
    expect(l).toMatch(/if \(!bloqueado\) ops\.onOperar\(\{ accion: "poner_vigente"/);
    expect(l).toMatch(/if \(!bloqueado\) ops\.onPedirEliminar\(\{ docId: f\.docId/);
    expect(l).toMatch(/if \(!ops\.enCurso\[q\.clave\]\) ops\.onPedirEliminar\(/);
    expect(l).toMatch(/if \(!bloqueado\) ops\.onOperar\(\{ accion: "eliminar"/);
    expect(l).not.toMatch(/(?<!aria-)\bdisabled=/);
  });
});

describe("«Terminar de eliminar»: sin diálogo, con la frase de que no se puede deshacer en la propia fila", () => {
  it("la fila trae el texto nuevo de «quedó a medias», la nota y el botón con el nombre del archivo; manda `eliminar` con el origen «pendiente»", () => {
    const l = sinComentarios(leer(LISTA));
    expect(l).toMatch(/TO\.terminarEliminarDe\(p\.nombreCorto\)/);
    expect(l).toMatch(/accion: "eliminar", docId: p\.docId, clave: p\.clave, nombre: p\.nombreCorto, origen: "pendiente"/);
    expect(l).toMatch(/\{p\.terminar\.nota\}/);
    expect(TO.terminarEliminarDe("X")).toBe("Terminar de eliminar «X»");
  });
});

describe("el diálogo de salida cuenta también las operaciones (B4, H-V219)", () => {
  const p = sinComentarios(leer(PAGINA));
  it("la página avisa con subidas O con operaciones en curso; con subidas manda el texto de las subidas; con solo operaciones, el suyo", () => {
    expect(p).toMatch(/useAvisoSalida\(subida\.hayTrabajo \|\| operaciones\.hayOperaciones, navegar\)/);
    expect(p).toMatch(/subida\.hayTrabajo\s*\?\s*\{ mensaje: TEXTOS_SUBIDA\.avisoSalida, seguir: TEXTOS_SUBIDA\.seguirSubiendo, salir: TEXTOS_SUBIDA\.salirYCancelar \}\s*:\s*\{ mensaje: TEXTOS_OPERACIONES\.salidaOperaciones, seguir: TEXTOS_OPERACIONES\.esperar, salir: TEXTOS_OPERACIONES\.salir \}/);
  });
  it("el texto de las operaciones NO dice «se cancelan» (sería falso: el servidor las termina) y sus botones son «Esperar» y «Salir»", () => {
    expect(TO.salidaOperaciones).toBe("Hay un cambio en marcha en tus documentos. Si sales ahora, se terminará de guardar igual, pero no verás el resultado. ¿Quieres salir?");
    expect(TO.salidaOperaciones).not.toMatch(/cancel/i);
    expect([TO.esperar, TO.salir]).toEqual(["Esperar", "Salir"]);
  });
});

describe("cableado del hook y del adaptador", () => {
  it("«Poner como actual» y «eliminar» pasan por el MISMO ejecutor y el mismo bloqueo síncrono por nombre", () => {
    const h = sinComentarios(leer(HOOK));
    expect(h).toMatch(/ponerComoActual: \(p: Pedido\) => ejecutar\(p, \{ accion: "poner_vigente" \}\)/);
    expect(h).toMatch(/eliminar: \(p: Pedido\) => ejecutar\(p, \{ accion: "eliminar" \}\)/);
    expect(h).toMatch(/if \(!bloqueo\.tomar\(p\.clave\)\) return;/);
    expect(h).toMatch(/version: p\.version,/);
  });
  it("confirmar el diálogo lee el pedido del ESTADO más reciente (no de un cierre viejo) y ejecuta «eliminar» con ese nombre", () => {
    const h = sinComentarios(leer(HOOK));
    expect(h).toMatch(/const c = ultimo\.current\.confirmando;/);
    expect(h).toMatch(/ejecutar\(\{ docId: c\.docId, clave: c\.clave, nombre: c\.nombre, origen: "fila" \}, \{ accion: "eliminar" \}\)/);
  });
  it("solo «eliminar» manda `confirmar: true` (siempre; la confirmación la pone la persona en el diálogo o ya la puso antes de la lápida)", () => {
    const a = sinComentarios(leer(ADAPTADOR));
    expect((a.match(/confirmar: true/g) ?? []).length).toBe(1);
    expect(a).toMatch(/peticion\.accion === "eliminar" \? \{ accion: "eliminar", confirmar: true \}/);
  });
  it("«Poner como actual» no necesita diálogo (es reversible poniendo otra) y manda el número de versión para el texto", () => {
    const l = sinComentarios(leer(LISTA));
    expect(l).toMatch(/accion: "poner_vigente", version: v\.numero/);
  });
});
