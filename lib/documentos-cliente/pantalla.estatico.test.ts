// docs-1b-A — Guardas ESTÁTICAS de la pantalla de documentos (sin DOM, H-V58): interruptor, 404 directo, enlaces ocultos, seguridad (nombres solo como texto), solo lectura, 44 px, H-V201 y rol cliente.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { faseDeRuta } from "@/lib/moddulo/versionado/estadoHookHistorial";
import { PHASE_ORDER } from "@/types/moddulo.types";
import { calcularVisibilidadDocumentos, DOCUMENTOS_PANTALLA_VISIBLE } from "@/lib/moddulo/documentosPantalla";
import { rolEnColaboradores } from "@/app/moddulo/components/RolProyectoContext";
import * as estilosShared from "@/app/components/shared/documentos/estilos";

const leer = (p: string) => readFileSync(p, "utf8");
const PAGINA = "app/moddulo/proyecto/[projectId]/documentos/page.tsx";
const HOOK = "app/moddulo/proyecto/[projectId]/documentos/useDocumentosProyecto.ts";
const LAYOUT = "app/moddulo/proyecto/[projectId]/layout.tsx";
const LISTA = "app/components/shared/documentos/ListaDocumentos.tsx";
const ESTILOS = "app/components/shared/documentos/estilos.ts";
const NUEVOS = [PAGINA, HOOK, LISTA, ESTILOS, "app/moddulo/components/RolProyectoContext.tsx", "lib/moddulo/documentosPantalla.ts", ...["estado", "tipos", "vista", "textos"].map((n) => `lib/documentos-cliente/${n}.ts`)];
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("interruptor de la pantalla", () => {
  it("la constante está APAGADA (se enciende en el corte de consumo del chat, no antes)", () => {
    expect(DOCUMENTOS_PANTALLA_VISIBLE).toBe(false);
  });
  it("tabla de verdad: solo la constante, o (development Y variable «1» exacta); en producción y vistas previas la variable NO tiene efecto", () => {
    const v = calcularVisibilidadDocumentos;
    expect(v(false, "production", "1")).toBe(false);
    expect(v(false, "test", "1")).toBe(false);
    expect(v(false, undefined, "1")).toBe(false);
    expect(v(false, "development", undefined)).toBe(false);
    for (const x of ["0", "true", "", "si", " 1", "1 "]) expect(v(false, "development", x), x).toBe(false);
    expect(v(false, "development", "1")).toBe(true);
    expect(v(true, "production", undefined)).toBe(true);
  });
  it("las lecturas de process.env van literales y solo hay dos; el nombre de la variable aparece únicamente en documentosPantalla.ts (y en esta prueba)", () => {
    const src = sinComentarios(leer("lib/moddulo/documentosPantalla.ts"));
    expect(src).toContain("process.env.NODE_ENV");
    expect(src).toContain("process.env.NEXT_PUBLIC_DOCUMENTOS_PANTALLA");
    expect((src.match(/process\.env/g) ?? []).length).toBe(2);
    for (const f of NUEVOS.filter((x) => x !== "lib/moddulo/documentosPantalla.ts")) expect(leer(f), f).not.toMatch(/NEXT_PUBLIC_DOCUMENTOS_PANTALLA/);
    expect(leer(LAYOUT)).not.toMatch(/NEXT_PUBLIC_DOCUMENTOS_PANTALLA/);
  });
  it("la página directa responde notFound() ANTES de montar nada si está apagada", () => {
    const src = sinComentarios(leer(PAGINA));
    expect(src).toMatch(/if \(!documentosPantallaVisible\(\)\) notFound\(\);\s*return <Documentos \/>;/);
    expect(src.indexOf("notFound()")).toBeLessThan(src.indexOf("useDocumentosProyecto("));
  });
  it("enlace del encabezado y de la barra lateral SOLO detrás del interruptor y sin rol cliente; el ancla no se pinta si no hay href", () => {
    const l = sinComentarios(leer(LAYOUT));
    expect(l).toContain('const mostrarDocumentos = documentosPantallaVisible() && rolProyecto !== "client";');
    expect(l).toMatch(/\{mostrarDocumentos && \(\s*<Link/);
    expect((l.match(/documentosHref=\{mostrarDocumentos \?/g) ?? []).length).toBe(2);
    expect(sinComentarios(leer("app/moddulo/components/PhaseNav.tsx"))).toMatch(/\{documentosHref && \(/);
  });
});

describe("H-V201: la ruta nueva no rompe la barra de fases", () => {
  it("«/documentos» no contiene ningún id de fase, así que ninguna fase se marca activa; y el historial no la toma por fase", () => {
    const ruta = "/moddulo/proyecto/abc/documentos";
    for (const f of PHASE_ORDER) expect(ruta.includes(`/${f}`), f).toBe(false);
    expect(faseDeRuta(ruta)).toBeNull();
    expect(leer("app/moddulo/components/PhaseNav.tsx")).toContain("pathname.includes(`/${phaseId}`)");
  });
});

describe("rol del proyecto (sale de project.collaborators del layout)", () => {
  const col = [{ uid: "a", role: "owner" }, { uid: "b", role: "co-consultant" }, { uid: "c", role: "analyst" }, { uid: "d", role: "client" }, { uid: "e", role: "raro" }, null];
  it("cada rol; rol raro, uid ausente, lista inválida o persona ajena → null", () => {
    expect(["a", "b", "c", "d"].map((u) => rolEnColaboradores(col, u))).toEqual(["owner", "co-consultant", "analyst", "client"]);
    for (const [c, u] of [[col, "e"], [col, "z"], [col, undefined], [null, "a"], ["x", "a"], [{}, "a"], [undefined, "a"]] as const) expect(rolEnColaboradores(c, u as string | undefined)).toBeNull();
  });
  it("el layout lee el rol del proyecto con el uid de la sesión (useAuth) y lo comparte; el hook de la pantalla no llama a la lista con rol cliente", () => {
    const l = leer(LAYOUT);
    expect(l).toMatch(/collaborators/);
    expect(l).toMatch(/useAuth\(\)/);
    expect(l).toMatch(/RolProyectoProvider/);
    const h = sinComentarios(leer(HOOK));
    expect(h).toMatch(/rol === "client"/);
    expect(h).toMatch(/sin_rol_documentos/);
    expect(h).toMatch(/rol === undefined/);
  });
});

describe("seguridad y alcance del corte A", () => {
  it("nombres de archivo siempre como TEXTO: nada de HTML crudo en los archivos nuevos", () => {
    for (const f of NUEVOS) expect(leer(f), f).not.toMatch(/dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  });
  it("ningún console.* de la pantalla escribe nombres, ids ni cuerpos (solo la clase del error)", () => {
    for (const f of NUEVOS) {
      for (const linea of sinComentarios(leer(f)).split("\n").filter((x) => /console\.(log|warn|error|info|debug)/.test(x))) {
        expect(linea, `${f}: ${linea}`).toMatch(/clase|\.name|constructor/);
        expect(linea, f).not.toMatch(/nombre|docId|projectId|cuerpo|body|datos|uid/i);
      }
    }
  });
  it("SOLO LECTURA (los archivos de la lista y su hook; las operaciones tienen su propio adaptador desde C1): un único fetch (la lista, GET sin escritura), sin Storage, sin POST ni «poner como actual»/«eliminar»", () => {
    const todo = NUEVOS.map((f) => sinComentarios(leer(f))).join("\n");
    expect((todo.match(/fetch\(/g) ?? []).length).toBe(1);
    expect(sinComentarios(leer(HOOK))).toMatch(/fetch\(`\/api\/moddulo\/projects\/\$\{[^}]+\}\/documentos`/);
    expect(todo).not.toMatch(/method:\s*["']?(POST|PUT|PATCH|DELETE)/i);
    expect(todo).not.toMatch(/uploadMedia|getDownloadURL|uploadBytes|firebase\/storage|solicitar-subida|\/registrar/);
    expect(todo).not.toMatch(/confirmar:\s*true/); // la confirmación de «eliminar» solo la manda el adaptador de operaciones, nunca la lista ni su hook
    expect(todo).not.toMatch(/from "@\/lib\/moddulo\/documentos\//);
  });
  it("la capa genérica no importa React, Firebase, next ni nada de Moddulo", () => {
    for (const n of ["estado", "tipos", "vista", "textos"]) expect(sinComentarios(leer(`lib/documentos-cliente/${n}.ts`)), n).not.toMatch(/from "(react|next|firebase|@\/app|@\/lib\/moddulo)|from "firebase/);
  });
  it("accesibilidad: todo <button> mide al menos 44 px, los desplegables llevan aria-expanded y el h1 es único (la lista no pinta ninguno)", () => {
    const src = leer(LISTA);
    const botones = src.split("<button").slice(1).map((t) => t.slice(0, t.indexOf("</button>")));
    expect(botones.length).toBeGreaterThan(0);
    for (const b of botones) expect(b, b).toMatch(/BOTON|min-h-\[44px\]/);
    expect(estilosShared.BOTON).toMatch(/min-h-\[44px\]/);
    expect(src).toMatch(/aria-expanded/);
    expect(src).toMatch(/aria-controls/);
    expect(src).not.toMatch(/<h1/);
    expect((sinComentarios(leer(PAGINA)).match(/<h1/g) ?? []).length).toBe(1);
  });
  it("los estilos compartidos repiten EXACTAMENTE los del panel de historial (misma identidad visual)", async () => {
    const panel = await import("@/app/moddulo/components/estilosPanel");
    for (const k of Object.keys(estilosShared)) {
      if (k in panel) expect((estilosShared as Record<string, unknown>)[k], k).toBe((panel as Record<string, unknown>)[k]);
    }
  });
});
