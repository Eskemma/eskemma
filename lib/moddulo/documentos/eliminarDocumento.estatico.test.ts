// lib/moddulo/documentos/eliminarDocumento.estatico.test.ts
// 1a-2b: «eliminar» solo BORRA objetos de Storage. No ingiere, no lee archivos, no lanza el lector de PDF, no llama a un modelo ni toca el freno ni el semáforo. Lo único que puede usar
// del almacén es `borrar`; la ruta solo arma el almacén (`almacenStorage` / `adminStorage`) y lo entrega.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const quitarComentarios = (s: string) => s.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
const raiz = join(__dirname, "../../..");
const archivos = {
  logica: join(__dirname, "eliminarDocumento.ts"),
  ruta: join(raiz, "app/api/moddulo/projects/[projectId]/documentos/[docId]/route.ts"),
};
const codigo = (k: keyof typeof archivos) => quitarComentarios(readFileSync(archivos[k], "utf8"));
const PROHIBIDO = /ingerir|leerPdf|leerPdfAislado|extraerPdf|extraerDocx|extraerXlsx|extraerTexto|\/pdf\/|ejecutorHijo|anthropic|@anthropic|lib\/ai|\.descargar\b|\.leerInicio\b|\.guardarSiNoExiste\b|\.metadatos\b|\.listar\b|freno|semaforo|fetch\(/i;

describe("1a-2b: eliminar solo BORRA", () => {
  for (const k of Object.keys(archivos) as Array<keyof typeof archivos>) {
    it(`${k}: sin ingesta, lectores, lector de PDF, modelo, descarga, lectura de inicio, escritura de objetos, freno ni semáforo`, () => {
      expect(codigo(k)).not.toMatch(PROHIBIDO);
    });
  }
  it("la lógica solo usa del almacén `borrar` (y nada más sobre `almacen.`)", () => {
    const usos = [...codigo("logica").matchAll(/almacen\.(\w+)/g)].map((m) => m[1]);
    expect(usos.length).toBeGreaterThan(0);
    for (const u of usos) expect(u).toBe("borrar");
  });
  it("la lógica importa solo módulos puros de documentos, el tipo del almacén y el tipo de Firestore", () => {
    const imports = [...codigo("logica").matchAll(/^import .* from "([^"]+)";?$/gm)].map((m) => m[1]);
    for (const i of imports) expect(["firebase-admin/firestore", "./almacen", "./permisos", "./resumen", "./subidas", "./textosGestion", "./gestionDocumentos"], i).toContain(i);
    expect(codigo("logica")).toMatch(/import type \{ AlmacenDocumentos \} from "\.\/almacen"/);
  });
  it("la ruta solo arma el almacén (almacenStorage + adminStorage.bucket) y se lo da a eliminarDocumento", () => {
    const c = codigo("ruta");
    expect(c).toMatch(/almacenStorage\(\(\) => adminStorage\.bucket\(\)\)/);
    expect(c).toMatch(/eliminarDocumento\(/);
    expect(c).not.toMatch(/\.collection\(|\.runTransaction\(|\.delete\(/);
    expect(c).toMatch(/getSessionFromRequest/);
  });
  it("la eliminación borra con `almacen.borrar` y tiene su constancia en la colección nueva; no hay `recursiveDelete` ni escrituras fuera de Firestore", () => {
    const c = codigo("logica");
    expect(c).toMatch(/almacen\.borrar\(/);
    expect(c).toMatch(/COLECCION_ELIMINADOS/);
    expect(c).not.toMatch(/recursiveDelete/);
  });
  it("el escáner detecta lo prohibido (prueba del propio escáner)", () => {
    for (const malo of ["await almacen.descargar(x)", "await almacen.leerInicio(x)", "leerPdfAislado(b)", 'import Anthropic from "@anthropic-ai/sdk"', "estadoFreno(x)", "await ingerir(b)", "almacen.guardarSiNoExiste(r, b)"]) expect(malo).toMatch(PROHIBIDO);
  });
});
