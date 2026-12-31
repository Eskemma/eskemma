// docs-1b-B — Guardas ESTÁTICAS de la subida (sin DOM, H-V58): un solo adaptador con fetch y Storage, sin getDownloadURL, sin console con nombres, permisos, 44 px, aviso al salir, interruptor intacto,
// H-V205/H-V206 y sin modelo.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TEXTOS_SUBIDA } from "@/lib/documentos-cliente/textosSubida";
import { DOCUMENTOS_PANTALLA_VISIBLE } from "@/lib/moddulo/documentosPantalla";

const leer = (p: string) => readFileSync(p, "utf8");
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const DIR = "app/moddulo/proyecto/[projectId]/documentos";
const ADAPTADOR = `${DIR}/adaptadorSubida.ts`;
const HOOK_SUBIDA = `${DIR}/useSubidaDocumentos.ts`;
const HOOK_LISTA = `${DIR}/useDocumentosProyecto.ts`;
const PAGINA = `${DIR}/page.tsx`;
const TEXTO_SERVIDOR = `${DIR}/textoServidor.ts`;
const SUBIDA = "app/components/shared/documentos/SubidaDocumentos.tsx";
const AVISO = "app/components/shared/documentos/useAvisoSalida.ts";
const LISTA = "app/components/shared/documentos/ListaDocumentos.tsx";
const GENERICOS_B = ["cola", "almacenCola", "ejecutorCola", "textosSubida", "procesarSubida", "vistaSubida", "salida"].map((n) => `lib/documentos-cliente/${n}.ts`);
const NUEVOS_B = [ADAPTADOR, HOOK_SUBIDA, TEXTO_SERVIDOR, SUBIDA, AVISO, "lib/moddulo/destinoVolverDocumentos.ts", ...GENERICOS_B];
const TODOS = [...NUEVOS_B, PAGINA, HOOK_LISTA, LISTA];

describe("un solo adaptador con fetch de escritura y Storage", () => {
  it("firebase/storage solo en el adaptador; ni getDownloadURL ni uploadMedia en ningún archivo de la pantalla (las reglas no dejan leer ahí)", () => {
    for (const f of TODOS) {
      const src = sinComentarios(leer(f));
      expect(src, f).not.toMatch(/getDownloadURL|uploadMedia|\buploadBytes\(|firebase\/storageUtils/);
      if (f !== ADAPTADOR) expect(src, f).not.toMatch(/firebase\/storage|@\/firebase\/firebaseConfig/);
    }
    const a = sinComentarios(leer(ADAPTADOR));
    expect(a).toMatch(/uploadBytesResumable\(/);
    expect(a).toMatch(/from "firebase\/storage"/);
  });
  it("los POST (solicitar-subida y registrar) solo existen en el adaptador; la lista conserva su único GET", () => {
    for (const f of TODOS.filter((x) => x !== ADAPTADOR)) {
      const src = sinComentarios(leer(f));
      expect(src, f).not.toMatch(/method:\s*["']?(POST|PUT|PATCH|DELETE)|solicitar-subida|\/registrar/);
      if (f !== HOOK_LISTA) expect(src, f).not.toMatch(/\bfetch\(/);
    }
    const a = sinComentarios(leer(ADAPTADOR));
    expect((a.match(/\bfetch\(/g) ?? []).length).toBe(1);
    expect(a).toMatch(/`\$\{base\}\/solicitar-subida`/);
    expect(a).toMatch(/`\$\{base\}\/registrar`/);
  });
  it("la subida no manda operaciones sobre documentos (usar, quitar, restaurar, poner como actual ni eliminar): solo la lista y su adaptador de operaciones lo hacen", () => {
    for (const f of NUEVOS_B) expect(sinComentarios(leer(f)), f).not.toMatch(/accion:\s*["'](usar|quitar|restaurar|poner_vigente|eliminar)|confirmar:\s*true/);
    expect(sinComentarios(leer(HOOK_LISTA))).not.toMatch(/confirmar:\s*true/);
  });
  it("ningún archivo toca un modelo ni rutas que lo llamen", () => {
    for (const f of TODOS) expect(sinComentarios(leer(f)), f).not.toMatch(/anthropic|claude|generate-|\/api\/moddulo\/chat|autorizarIA|messages\.create/i);
  });
});

describe("la capa genérica de la subida no conoce React, Firebase, next ni Moddulo", () => {
  it("cola, textos, runner y vista", () => {
    for (const f of GENERICOS_B) expect(sinComentarios(leer(f)), f).not.toMatch(/from "(react|next|firebase|@\/app|@\/lib\/moddulo|@\/firebase)/);
  });
  it("tipos, tamaños y topes se IMPORTAN: el selector usa ACCEPT_DOCUMENTOS y la extensión no se copia en los componentes", () => {
    expect(leer(HOOK_SUBIDA)).toMatch(/ACCEPT_DOCUMENTOS/);
    expect(sinComentarios(leer(SUBIDA))).not.toMatch(/\.pdf|\.docx|\.xlsx|50\s*\*|BYTES_MAX|\b50 MB/);
    expect(sinComentarios(leer("lib/documentos-cliente/vistaSubida.ts"))).toMatch(/MAX_ARCHIVOS_POR_TANDA/);
  });
});

describe("seguridad: nada de nombres, rutas ni ids en consola; nombres solo como texto", () => {
  it("ningún console.* de los archivos nuevos escribe nombres, rutas, ids ni cuerpos (solo la clase)", () => {
    for (const f of TODOS) {
      for (const linea of sinComentarios(leer(f)).split("\n").filter((x) => /console\.(log|warn|error|info|debug)/.test(x))) {
        expect(linea, `${f}: ${linea}`).toMatch(/clase|\.name|constructor/);
        expect(linea, f).not.toMatch(/nombre|docId|projectId|ruta|subidaId|cuerpo|body|datos|uid|archivo|\bfile\b/i);
      }
    }
  });
  it("sin HTML crudo", () => {
    for (const f of NUEVOS_B) expect(leer(f), f).not.toMatch(/dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  });
});

describe("permisos y cupo", () => {
  it("el control solo se pinta con permiso de subir (la vista lo decide de permisos.subir); sin permiso, el componente no pinta nada", () => {
    expect(sinComentarios(leer("lib/documentos-cliente/vistaSubida.ts"))).toMatch(/permisos\.subir === true/);
    expect(sinComentarios(leer(SUBIDA))).toMatch(/if \(!vista\.visible\) return null;/);
  });
  it("el botón solo se desactiva con el TOTAL lleno (con la lista llena una versión nueva sí cabe: el servidor decide siempre)", () => {
    const v = sinComentarios(leer("lib/documentos-cliente/vistaSubida.ts"));
    expect(v).toMatch(/if \(lista\.resumen\.total >= lista\.topes\.total\) motivoDesactivado/);
    expect(v).toMatch(/else if \(lista\.resumen\.visibles >= lista\.topes\.visibles\) avisoCupo/);
  });
  it("el botón se desactiva con el cupo, pero el servidor decide siempre (no hay comprobación de tamaño ni de tipo en el cliente)", () => {
    const s = sinComentarios(leer(SUBIDA));
    expect(s).toMatch(/disabled=\{vista\.desactivado\}/);
    for (const f of [...GENERICOS_B, HOOK_SUBIDA, SUBIDA]) expect(sinComentarios(leer(f)), f).not.toMatch(/\.size\s*[<>]|file\.type|\.type\s*===|\.size\s*>\s*BYTES/);
  });
});

describe("accesibilidad", () => {
  it("todo <button> mide al menos 44 px (BOTON)", () => {
    const botones = leer(SUBIDA).split("<button").slice(1).map((t) => t.slice(0, t.indexOf("</button>")));
    expect(botones.length).toBeGreaterThan(0);
    for (const b of botones) expect(b, b).toMatch(/BOTON|min-h-\[44px\]/);
  });
  it("progreso con role=progressbar y valores; región aria-live=polite; el porcentaje visible va oculto a lectores (la barra lo anuncia)", () => {
    const s = sinComentarios(leer(SUBIDA));
    expect(s).toMatch(/role="progressbar"/);
    expect(s).toMatch(/aria-valuemin=\{0\}/);
    expect(s).toMatch(/aria-valuemax=\{100\}/);
    expect(s).toMatch(/aria-valuenow=\{i\.progreso\}/);
    expect(s).toMatch(/aria-label=\{i\.etiquetaProgreso\}/);
    expect(s).toMatch(/aria-live="polite"/);
    expect(s).toMatch(/aria-hidden="true" className=\{`w-10/);
  });
  it("el selector de archivos admite varios, usa accept y el foco lo recibe el botón visible (el input real va oculto y fuera del orden de tabulación)", () => {
    const s = sinComentarios(leer(SUBIDA));
    expect(s).toMatch(/type="file"/);
    expect(s).toMatch(/\bmultiple\b/);
    expect(s).toMatch(/accept=\{accept\}/);
    expect(s).toMatch(/hidden\s+tabIndex=\{-1\}/);
    expect(s).toMatch(/onClick=\{\(\) => entrada\.current\?\.click\(\)\}/);
    // El botón de quitar nombra el archivo para lectores de pantalla.
    expect(s).toMatch(/sr-only">: \{i\.nombre\}/);
  });
  it("un solo <h1> (el de la página); la subida no pinta ninguno", () => {
    expect(leer(SUBIDA)).not.toMatch(/<h1/);
    expect((sinComentarios(leer(PAGINA)).match(/<h1/g) ?? []).length).toBe(1);
  });
});

describe("cola serial, cancelación al desmontar y recarga de la lista", () => {
  it("al salir de la página se cancelan las subidas en curso (el controlador se aborta al desmontar)", () => {
    const h = sinComentarios(leer(HOOK_SUBIDA));
    expect(h).toMatch(/mia\.abort\(\)/);
    expect(h).toMatch(/aborto\.current = new AbortController\(\)/);
  });
  it("el BUCLE de la cola no vive en un efecto de React: el hook solo lo arranca al agregar o reintentar (el bucle se EJECUTA en ejecutorCola.test.ts)", () => {
    const h = sinComentarios(leer(HOOK_SUBIDA));
    expect(h).not.toMatch(/corriendo|useReducer|setLatido|siguienteEnCola/);
    expect((h.match(/ejecutor\.arrancar\(\)/g) ?? []).length).toBe(2);
    expect(h).toMatch(/useSyncExternalStore\(almacen\.suscribir, almacen\.leer, almacen\.leer\)/);
    const e = sinComentarios(leer("lib/documentos-cliente/ejecutorCola.ts"));
    expect(e).toMatch(/while \(!deps\.signal\(\)\.aborted\)/);
    expect(e).toMatch(/if \(corriendo\) return;/);
  });
  it("tras cada archivo se recarga la lista con el mismo hook de la lista (A), antes del siguiente", () => {
    expect(sinComentarios(leer("lib/documentos-cliente/ejecutorCola.ts"))).toMatch(/await deps\.recargar\(\)/);
    expect(sinComentarios(leer(PAGINA))).toMatch(/useSubidaDocumentos\(projectId, d\.estado\.datos, d\.recargar\)/);
  });
  it("el foco no se pierde al quitar un archivo de la cola: vuelve al botón «Elegir archivos»", () => {
    const s = sinComentarios(leer(SUBIDA));
    expect(s).toMatch(/onQuitar\(i\.clave\);\s*botonElegir\.current\?\.focus\(\);/);
    expect(s).toMatch(/<button ref=\{botonElegir\}/);
  });
  it("los archivos terminados se sueltan de la memoria (al quedar «listo» y al «Quitar los terminados»)", () => {
    expect(sinComentarios(leer(HOOK_SUBIDA))).toMatch(/soltar: \(id\) => void archivos\.current\.delete\(id\)/);
    expect(sinComentarios(leer(HOOK_SUBIDA))).toMatch(/estado === "listo" \|\| esDescartable\(i\)\) archivos\.current\.delete\(i\.id\)/);
    expect(sinComentarios(leer("lib/documentos-cliente/ejecutorCola.ts"))).toContain('final && (final.estado === "listo" || esDescartable(final))) deps.soltar(sig.id)');
  });
});

describe("aviso al salir y «Volver»", () => {
  it("la página avisa mientras haya trabajo (cerrar/recargar y enlaces internos) con el texto pedido", () => {
    const p = sinComentarios(leer(PAGINA));
    expect(p).toMatch(/useAvisoSalida\(subida\.hayTrabajo \|\| operaciones\.hayOperaciones, navegar\)/); // C2: cuenta también las operaciones
    expect(TEXTOS_SUBIDA.avisoSalida).toBe("Hay archivos subiéndose. Si sales ahora, se cancelan. ¿Quieres salir?");
    const a = sinComentarios(leer(AVISO));
    expect(a).toMatch(/addEventListener\("beforeunload"/);
    expect(a).toMatch(/document\.addEventListener\("click", alHacerClic, true\)/);
    expect(a).toMatch(/if \(!activo\) return;/);
    expect(a).toMatch(/removeEventListener\("beforeunload"/);
    expect(a).toMatch(/removeEventListener\("click", alHacerClic, true\)/);
    expect(a).toMatch(/debeAvisarAlSalir\(/);
    // B3: el clic se cancela del todo (no llega al enlace de Next) y se abre el diálogo propio; «Salir y cancelar» navega con el router.
    expect(a).toMatch(/e\.preventDefault\(\);\s*e\.stopPropagation\(\);\s*confirmacion\.reiniciar\(\);\s*setPendiente\(\{ ejecutar: \(\) => reintentarClicEnlace\(a, omitir\.current, \(\) => navegar\(ruta\)\) \}\)/);
  });
  it("«Volver» pregunta antes si hay trabajo y usa el destino calculado (atrás solo dentro del proyecto; si no, a la primera fase)", () => {
    const p = sinComentarios(leer(PAGINA));
    expect(p).toMatch(/aviso\.pedirSalir\(\(\) => \{/);
    expect(p).toMatch(/destinoVolver\(rutaAnterior, projectId\)/);
    expect(p).toMatch(/router\.back\(\)/);
    expect(p).toMatch(/router\.push\(destino\.href\)/);
  });
  it("al salir de la página se cancelan las subidas en curso (el controlador se aborta al desmontar)", () => {
    const h = sinComentarios(leer(HOOK_SUBIDA));
    expect(h).toMatch(/mia\.abort\(\)/);
    expect(h).toMatch(/aborto\.current = new AbortController\(\)/);
  });
});

describe("H-V212: descartar un fallo sin reintento", () => {
  it("el botón «Descartar» solo existe para filas que lo piden, nombra el archivo, mide 44 px y devuelve el foco a «Elegir archivos»", () => {
    const s = sinComentarios(leer(SUBIDA));
    expect(s).toMatch(/\{i\.puedeDescartar && \(/);
    expect(s).toMatch(/onDescartar\(i\.clave\);\s*\/\/[^\n]*\n?\s*botonElegir\.current\?\.focus\(\);|onDescartar\(i\.clave\);\s*botonElegir\.current\?\.focus\(\);/);
    expect(s).toMatch(/\{TEXTOS_SUBIDA\.descartar\}\s*<span className="sr-only">: \{i\.nombre\}<\/span>/);
  });
  it("el hook libera el archivo al descartar y la página conecta el botón", () => {
    expect(sinComentarios(leer(HOOK_SUBIDA))).toMatch(/descartar: \(id: string\) => \{\s*almacen\.despachar\(\{ t: "descartar", id \}\);\s*if \(!almacen\.leer\(\)\.items\.some\(\(i\) => i\.id === id\)\) archivos\.current\.delete\(id\);/);
    expect(sinComentarios(leer(PAGINA))).toMatch(/onDescartar=\{subida\.descartar\}/);
  });
});

describe("1.4: los botones de la subida miden 44 px en TODOS los anchos", () => {
  it("BOTON_44 no tiene el `sm:min-h-[36px]` del panel; todos los botones de la subida lo usan", async () => {
    const e = await import("@/app/components/shared/documentos/estilos");
    expect(e.BOTON_44).toMatch(/min-h-\[44px\]/);
    expect(e.BOTON_44).not.toMatch(/sm:min-h/);
    expect(e.BOTON).toMatch(/sm:min-h-\[36px\]/); // la causa: BOTON baja a 36 px desde `sm` (estilos.ts)
    const s = sinComentarios(leer(SUBIDA));
    const botones = s.split("<button").slice(1).map((t) => t.slice(0, t.indexOf("</button>")));
    expect(botones.length).toBe(5);
    for (const b of botones) expect(b, b).toMatch(/BOTON_44/);
    expect(s).not.toMatch(/\bBOTON\b[^_]/);
  });
});

describe("Parte 2: placa y encabezado del listado", () => {
  const l = sinComentarios(leer(LISTA));
  it("la frase es el h2 del listado, dentro de la placa suave, con peso medio (no negritas) y color primario, SIN aspecto de enlace", () => {
    expect(l).toMatch(/<div className="rounded-lg bg-blue-eske\/10 px-4 py-3">\s*<h2 id=\{idTitulo\} ref=\{encabezado\} tabIndex=\{-1\} className="m-0 text-base font-medium text-bluegreen-eske dark:text-blue-eske-30">\{vista\.subtitulo\}<\/h2>/);
    expect(l).not.toMatch(/underline|cursor-pointer|→|›|<a\b/);
  });
  it("el listado queda asociado a ese encabezado (aria-labelledby) y el nivel no salta: h1 de la página → h2", () => {
    expect(l).toMatch(/<section aria-busy=\{vista\.recargando\} aria-labelledby=\{idTitulo\}/);
    expect(l).not.toMatch(/<h1|<h3/);
    expect((l.match(/<h2/g) ?? []).length).toBe(2); // el del listado y el de «Quitados»
  });
  it("la tarjeta de subida lleva sombra muy ligera (shadow-sm, la que ya usa el sitio)", () => {
    expect(sinComentarios(leer(SUBIDA))).toMatch(/space-y-3 p-4 shadow-sm/);
  });
});

describe("interruptor intacto y enlaces", () => {
  it("la constante sigue en false y B no agrega otra forma de encender la pantalla", () => {
    expect(DOCUMENTOS_PANTALLA_VISIBLE).toBe(false);
    for (const f of [...TODOS, "app/moddulo/proyecto/[projectId]/layout.tsx"]) expect(leer(f), f).not.toMatch(/NEXT_PUBLIC_DOCUMENTOS_PANTALLA|DOCUMENTOS_PANTALLA_VISIBLE\s*=/);
    expect(sinComentarios(leer(PAGINA))).toMatch(/if \(!documentosPantallaVisible\(\)\) notFound\(\);/);
  });
  it("el layout espera a la sesión para calcular el rol (corrección heredada a)", () => {
    const l = sinComentarios(leer("app/moddulo/proyecto/[projectId]/layout.tsx"));
    expect(l).toMatch(/calcularRolProyecto\(colaboradores, user\?\.uid\)/);
    expect(l).not.toMatch(/rolEnColaboradores\(/);
    // «Volver»: la ruta anterior DENTRO del proyecto se guarda al cambiar de pantalla y se comparte por contexto.
    expect(l).toMatch(/if \(rutaPrevia\.current !== null && rutaPrevia\.current !== pathname\) setRutaAnterior\(rutaPrevia\.current\);\s*rutaPrevia\.current = pathname;/);
    expect(l).toMatch(/RutaAnteriorProvider value=\{rutaAnterior\}/);
  });
});

describe("H-V205: a ancho angosto la etiqueta pasa debajo del nombre y el nombre se parte", () => {
  const src = sinComentarios(leer(LISTA));
  it("el nombre usa break-words y NO truncate (ni en vigentes ni en quitados)", () => {
    expect(src).not.toMatch(/\btruncate\b/);
    expect((src.match(/break-words font-semibold/g) ?? []).length).toBe(2);
  });
  it("la fila apila nombre y etiqueta en columna y solo desde `sm` los pone lado a lado; la etiqueta no encoge", () => {
    expect(src).toMatch(/flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between/);
    expect(src).toMatch(/w-fit shrink-0 rounded-full/);
  });
});

describe("H-V206: el enlace «Documentos» tiene nombre accesible a 360 px", () => {
  it("cabecera: el ícono es decorativo y el texto «Documentos» queda para lectores de pantalla (sr-only) cuando se oculta a ancho angosto", () => {
    const l = leer("app/moddulo/proyecto/[projectId]/layout.tsx");
    const bloque = l.slice(l.indexOf("{mostrarDocumentos && ("), l.indexOf("</Link>", l.indexOf("{mostrarDocumentos && (")));
    expect(bloque).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(bloque).toMatch(/<span className="hidden sm:inline">Documentos<\/span>/);
    expect(bloque).toMatch(/<span className="sm:hidden sr-only">Documentos<\/span>/);
  });
  it("barra de fases: el enlace tiene el texto visible «Documentos» y su ícono es decorativo", () => {
    const p = leer("app/moddulo/components/PhaseNav.tsx");
    const bloque = p.slice(p.indexOf("{documentosHref && ("), p.indexOf("</Link>", p.indexOf("{documentosHref && (")));
    expect(bloque).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(bloque).toMatch(/\n\s+Documentos\n/);
  });
});

describe("la carpeta no creció de más", () => {
  it("la página y los hooks siguen siendo archivos de la pantalla (sin lógica de cola en la página)", () => {
    expect(readdirSync(DIR).sort()).toEqual(["adaptadorOperaciones.ts", "adaptadorSubida.ts", "page.tsx", "textoServidor.ts", "useDocumentosProyecto.ts", "useOperacionesDocumentos.ts", "useSubidaDocumentos.ts"]);
    expect(sinComentarios(leer(PAGINA))).not.toMatch(/reducirCola|procesarArchivo/);
  });
});
