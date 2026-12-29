// lib/moddulo/documentos/barridoHuerfanos.lapidas.test.ts
// 1a-2b — el barrido oportunista que corre tras `registrar` TERMINA las lápidas de más de 1 h (consulta de UN solo campo, antigüedad filtrada en memoria, mismo tope de elementos)
// y NO borra la carpeta de un documento con lápida mientras se completa.
import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { barrerHuerfanos } from "./barridoHuerfanos";
import { HUERFANO_ANTIGUEDAD_MS } from "./constantes";
import { rutaDefinitiva } from "./subidas";

const AHORA = Date.UTC(2026, 11, 28, 12, 0, 0);
const VIEJA = AHORA - HUERFANO_ANTIGUEDAD_MS - 1;
const JOVEN = AHORA - 1000;
const db = createMockAdminDb();
let alm = crearAlmacenMemoria(() => AHORA);
const P = "moddulo_projects/p1";
const id = (n: number) => "d_" + n.toString(16).padStart(24, "0");
const lineas: string[] = [];
const snap = () => db.snapshot() as Record<string, any>;
const docsDe = () => Object.keys(snap()).filter((k) => k.startsWith(`${P}/documentos/d_`)).map((k) => k.split("/").pop());
const correr = (extra: Record<string, unknown> = {}) =>
  barrerHuerfanos({ db: db as never, almacen: alm.almacen, proyectoId: "p1", uids: ["owner"], dueno: "owner", ahora: () => AHORA, registrar: (l) => lineas.push(l), ...extra });

function lapida(n: number, eliminandoEnMs: number) {
  db.reset({
    ...snap(),
    [`${P}/documentos/${id(n)}`]: { docId: id(n), nombre: "A", nombreClave: "a", version: n, estado: "eliminando", tieneTexto: true, creadoEnMs: 1, eliminandoEnMs },
  });
  db.atomico(true);
  alm.poner(rutaDefinitiva("owner", "p1", id(n), "original"), Buffer.from("o"), eliminandoEnMs);
  alm.poner(rutaDefinitiva("owner", "p1", id(n), "texto.txt"), Buffer.from("t"), eliminandoEnMs);
}
const objetos = () => alm.rutas().filter((r) => r.includes("/documentos/d_"));

beforeEach(() => {
  db.reset({ [P]: { name: "P" } });
  db.atomico(true);
  alm = crearAlmacenMemoria(() => AHORA);
  lineas.length = 0;
});

describe("A2) lápidas viejas", () => {
  it("termina una lápida de MÁS de 1 h: borra sus objetos y el documento, y cuenta como un elemento borrado", async () => {
    lapida(1, VIEJA);
    const r = await correr();
    expect(r.borrados).toBe(1);
    expect(docsDe()).toEqual([]);
    expect(objetos()).toEqual([]);
  });
  it("NO toca una lápida más joven (puede haber una eliminación en curso): documento y objetos siguen", async () => {
    lapida(1, JOVEN);
    const r = await correr();
    expect(r.borrados).toBe(0);
    expect(docsDe()).toEqual([id(1)]);
    expect(objetos()).toHaveLength(2);
  });
  it("mezcla: termina las viejas y deja las jóvenes y los documentos vivos", async () => {
    lapida(1, VIEJA);
    lapida(2, JOVEN);
    db.reset({ ...snap(), [`${P}/documentos/${id(3)}`]: { docId: id(3), nombre: "B", nombreClave: "b", version: 1, estado: "vigente", tieneTexto: true, creadoEnMs: 1 } });
    db.atomico(true);
    alm.poner(rutaDefinitiva("owner", "p1", id(3), "original"), Buffer.from("o"), VIEJA);
    alm.poner(rutaDefinitiva("owner", "p1", id(3), "texto.txt"), Buffer.from("t"), VIEJA);
    await correr();
    expect(docsDe().sort()).toEqual([id(2), id(3)]);
    expect(objetos().filter((r) => r.includes(id(3)))).toHaveLength(2);
  });
  it("respeta el tope de elementos (mismo tope que el resto del barrido): con tope 2 y 3 lápidas viejas termina 2; la siguiente pasada la 3.ª", async () => {
    for (const n of [1, 2, 3]) lapida(n, VIEJA);
    expect((await correr({ maxElementos: 2 })).borrados).toBe(2);
    expect(docsDe()).toHaveLength(1);
    expect((await correr({ maxElementos: 2 })).borrados).toBe(1);
    expect(docsDe()).toEqual([]);
  });
  it("una lápida SIN fecha de eliminación (dato incompleto) se considera vieja y se termina", async () => {
    lapida(1, 0);
    await correr();
    expect(docsDe()).toEqual([]);
  });
  it("si Storage falla, el barrido no lanza: cuenta el error, deja la lápida y la próxima pasada la termina; el registro no lleva ids ni rutas", async () => {
    lapida(1, VIEJA);
    alm.fallos.borrar = () => true;
    const r = await correr();
    expect(r.errores).toBe(1);
    expect(docsDe()).toEqual([id(1)]);
    expect(lineas.join("\n")).toMatch(/error clase=ErrorDeAlmacen/);
    expect(lineas.join("\n")).not.toMatch(/d_[0-9a-f]{24}|moddulo\//);
    alm.fallos.borrar = undefined;
    await correr();
    expect(docsDe()).toEqual([]);
  });
  it("borra también las subidas CONSUMIDAS con ese docId", async () => {
    lapida(1, VIEJA);
    db.reset({ ...snap(), [`${P}/documentosSubidas/s1`]: { uid: "owner", nombre: "x", bytesDeclarados: 1, estado: "consumida", creadaEnMs: 1, expiraEnMs: 2, leaseHastaMs: null, docId: id(1) } });
    db.atomico(true);
    await correr();
    expect(Object.keys(snap()).filter((k) => k.includes("documentosSubidas/"))).toEqual([]);
  });
  it("la consulta de lápidas es por UN solo campo (sin índice compuesto): una sola condición `where` sobre `estado` y sin orden", () => {
    const src = readFileSync(join(__dirname, "barridoHuerfanos.ts"), "utf8");
    const bloque = src.slice(src.indexOf("// A2) LÁPIDAS"), src.indexOf("// B) carpetas `{docId}/` sin documento."));
    expect([...bloque.matchAll(/\.where\(/g)]).toHaveLength(1);
    expect(bloque).toMatch(/\.where\("estado", "==", ESTADO_ELIMINANDO\)/);
    expect(bloque).not.toMatch(/orderBy/);
  });
});

describe("B) carpetas sin documento y lápidas", () => {
  it("la carpeta VIEJA de un documento con lápida joven NO se borra (la lápida es un documento)", async () => {
    lapida(1, JOVEN);
    // Los objetos son viejos (los dejó una subida de hace horas), pero la lápida es joven.
    alm.poner(rutaDefinitiva("owner", "p1", id(1), "original"), Buffer.from("o"), VIEJA);
    alm.poner(rutaDefinitiva("owner", "p1", id(1), "texto.txt"), Buffer.from("t"), VIEJA);
    const r = await correr();
    expect(r.borrados).toBe(0);
    expect(objetos()).toHaveLength(2);
    expect(docsDe()).toEqual([id(1)]);
  });
  it("una carpeta vieja SIN documento ni lápida sigue barriéndose como antes", async () => {
    alm.poner(rutaDefinitiva("owner", "p1", id(5), "original"), Buffer.from("o"), VIEJA);
    expect((await correr()).borrados).toBe(1);
    expect(objetos()).toEqual([]);
  });
});
