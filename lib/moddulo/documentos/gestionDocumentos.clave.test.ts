// docs-1b-C1 — La lista trae `clave` por fila y por quitado: el nombre-CLAVE (`nombreClave`), estable aunque cambie la versión actual. Solo una transformación del nombre que ya se muestra: nada de uid, proyecto ni hash.
import { describe, expect, it } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { listarDocumentos } from "./gestionDocumentos";
import { nombreClave } from "./nombres";
import { resumenDeDocumentos } from "./resumen";

const db = createMockAdminDb();
const P = "moddulo_projects/p1";
const id = (n: number) => "d_" + n.toString(16).padStart(24, "0");
const doc = (n: number, nombre: string, version: number, estado: string) => ({ docId: id(n), nombre, nombreClave: nombreClave(nombre), version, estado, huella: "h".repeat(64), tipo: "docx", bytes: 1, chars: 1, tokens: 1, avisos: [], estadoIngesta: "listo", tieneTexto: true, creadoEnMs: Date.UTC(2026, 11, 1) + n, creadoPor: "uid-sintetico" });
function sembrar(docs: ReturnType<typeof doc>[]) {
  db.reset({ [P]: { name: "Proyecto", userId: "owner", collaborators: [{ uid: "owner", role: "owner" }] }, ...Object.fromEntries(docs.map((d) => [`${P}/documentos/${d.docId}`, d])), [`${P}/documentosResumen/actual`]: resumenDeDocumentos(docs as never) });
  db.atomico(true);
}

describe("`clave` en la lista", () => {
  it("la fila con actual y el nombre quitado traen la clave del nombre; se calcula con `nombreClave` (sin mayúsculas ni acentos, conserva la ñ y la extensión)", async () => {
    sembrar([doc(1, "Informe Año.PDF", 2, "vigente"), doc(2, "Informe Año.PDF", 1, "anterior"), doc(3, "Ánimo ÉXITO.pdf", 1, "quitado")]);
    const b = (await listarDocumentos({ proyectoId: "p1", uid: "owner" }, { db: db as never })).body as any;
    expect(b.documentos[0].clave).toBe(nombreClave("Informe Año.PDF"));
    expect(b.documentos[0].clave).toBe("informe an\u0303o.pdf"); // la «ñ» queda como «n» + tilde (NFD): es una letra distinta de «n»
    expect(b.quitados[0].clave).toBe("animo exito.pdf");
  });
  it("es estable: al cambiar cuál es la versión actual, `docId` cambia y `clave` NO", async () => {
    sembrar([doc(1, "Plan.pdf", 1, "vigente"), doc(2, "Plan.pdf", 2, "anterior")]);
    const a = ((await listarDocumentos({ proyectoId: "p1", uid: "owner" }, { db: db as never })).body as any).documentos[0];
    sembrar([doc(1, "Plan.pdf", 1, "anterior"), doc(2, "Plan.pdf", 2, "vigente")]);
    const b = ((await listarDocumentos({ proyectoId: "p1", uid: "owner" }, { db: db as never })).body as any).documentos[0];
    expect(a.docId).not.toBe(b.docId);
    expect(a.clave).toBe(b.clave);
  });
  it("no expone nada más que el nombre: no contiene el uid de quien subió, el id del proyecto, ni nada que parezca un hash; sale solo del nombre", async () => {
    sembrar([doc(1, "Plan.pdf", 1, "vigente")]);
    const b = (await listarDocumentos({ proyectoId: "p1", uid: "owner" }, { db: db as never })).body as any;
    expect(b.documentos[0].clave).toBe("plan.pdf");
    expect(JSON.stringify(b.documentos[0].clave)).not.toMatch(/uid-sintetico|p1|[0-9a-f]{16,}/);
  });
  // Para C2 («Eliminar definitivamente» dirá cuántas versiones se borran): N sale de la lista y CUENTA también las versiones quitadas de un nombre que tiene actual.
  it("N de versiones de un nombre = 1 + `versiones` de su fila (incluye anteriores Y quitadas); en un nombre sin actual, `versiones` de su grupo", async () => {
    sembrar([doc(1, "Plan.pdf", 3, "vigente"), doc(2, "Plan.pdf", 2, "anterior"), doc(3, "Plan.pdf", 1, "quitado"), doc(4, "Otro.pdf", 2, "quitado"), doc(5, "Otro.pdf", 1, "anterior")]);
    const b = (await listarDocumentos({ proyectoId: "p1", uid: "owner" }, { db: db as never })).body as any;
    expect(1 + b.documentos[0].versiones.length).toBe(3);
    expect(b.documentos[0].versiones.map((v: any) => v.estado).sort()).toEqual(["anterior", "quitado"]);
    expect(b.quitados[0].versiones).toHaveLength(2);
  });
});
