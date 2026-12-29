// lib/moddulo/documentos/gestionDocumentos.estatico.test.ts
// 1a-2a: ninguna operación de la lista lee archivos, lanza el lector de PDF, llama a un modelo ni toca Storage o el freno: SOLO Firestore. Eliminar vive en eliminarDocumento.ts (1a-2b; su estática es eliminarDocumento.estatico.test.ts); aquí solo se reconoce una lápida para negarse con 409.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const quitarComentarios = (s: string) => s.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
const raiz = join(__dirname, "../../..");
const archivos = {
  gestion: join(__dirname, "gestionDocumentos.ts"),
  usables: join(__dirname, "usables.ts"),
  textos: join(__dirname, "textosGestion.ts"),
  rutaLista: join(raiz, "app/api/moddulo/projects/[projectId]/documentos/route.ts"),
  // 1a-2b: la ruta de operación ya NO está en este grupo estricto: arma el almacén para «eliminar» (solo borrar); su estática propia es eliminarDocumento.estatico.test.ts.
  rutaOperacion: join(raiz, "app/api/moddulo/projects/[projectId]/documentos/[docId]/route.ts"),
};
const ESTRICTOS = ["gestion", "usables", "textos", "rutaLista"] as const satisfies ReadonlyArray<keyof typeof archivos>;
const codigo = (k: keyof typeof archivos) => quitarComentarios(readFileSync(archivos[k], "utf8"));
const PROHIBIDO = /ingerir|leerPdf|extraerPdf|\/pdf\/|ejecutorHijo|anthropic|@anthropic|lib\/ai|almacen|storage|descargar|leerInicio|guardarSiNoExiste|\.borrar|freno|semaforo|fetch\(/i;

describe("1a-2a no toca archivos, PDF, modelo, Storage ni freno", () => {
  for (const k of ESTRICTOS) {
    it(`${k}: sin imports ni llamadas de lectura de archivos, lector de PDF, modelo, Storage ni freno`, () => {
      expect(codigo(k)).not.toMatch(PROHIBIDO);
    });
  }
  it("la lógica solo importa módulos puros de documentos y el tipo de Firestore", () => {
    const imports = [...codigo("gestion").matchAll(/^import .* from "([^"]+)";?$/gm)].map((m) => m[1]);
    for (const i of imports) expect(["firebase-admin/firestore", "./constantes", "./permisos", "./resumen", "./subidas", "./textos", "./textosGestion", "./versiones"], i).toContain(i);
  });
  it("esta capa no elimina nada: ni constancias, ni borrados, ni la acción «eliminar» (solo reconoce la lápida para negarse)", () => {
    expect(codigo("gestion")).not.toMatch(/documentosEliminados|COLECCION_ELIMINADOS|\.delete\(|recursiveDelete|"eliminar"/);
  });
  it("las rutas usan la sesión y la gestión, no Firestore directo", () => {
    for (const k of ["rutaLista", "rutaOperacion"] as const) {
      expect(codigo(k)).toMatch(/getSessionFromRequest/);
      expect(codigo(k)).not.toMatch(/\.collection\(|\.runTransaction\(/);
    }
  });
  it("el escáner de esta prueba detecta lo prohibido (prueba del propio escáner)", () => {
    for (const malo of ['import { ingerir } from "./ingerir"', "await almacen.descargar(x)", "leerPdfAislado(b)", 'import Anthropic from "@anthropic-ai/sdk"', "estadoFreno(x)"]) expect(malo).toMatch(PROHIBIDO);
  });
});
