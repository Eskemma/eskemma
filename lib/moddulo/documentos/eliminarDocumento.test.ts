// lib/moddulo/documentos/eliminarDocumento.test.ts
// 1a-2b: ELIMINAR DEFINITIVAMENTE (lápida → Storage → limpieza). Firestore simulado todo-o-nada y almacén en memoria con fallos inyectables. Por paso (A, Storage, B): fallo y reintento.
import { beforeEach, describe, expect, it } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { eliminarDocumento, terminarEliminacion } from "./eliminarDocumento";
import { listarDocumentos } from "./gestionDocumentos";
import { resumenDeDocumentos } from "./resumen";
import { rutaDefinitiva } from "./subidas";
import { TEXTOS_GESTION } from "./textosGestion";
import { documentosUsables } from "./usables";

const db = createMockAdminDb();
const P = "moddulo_projects/p1";
const COLABS = [{ uid: "owner", role: "owner" }, { uid: "coco", role: "co-consultant" }, { uid: "anal", role: "analyst" }, { uid: "cli", role: "client" }];
const id = (n: number) => "d_" + n.toString(16).padStart(24, "0");
const T = Date.UTC(2026, 11, 28, 12, 0, 0);
let alm = crearAlmacenMemoria(() => T);
const lineas: string[] = [];

type Sem = { n: number; nombre: string; version: number; estado: "vigente" | "anterior" | "quitado" | "eliminando"; tieneTexto?: boolean; eliminandoEnMs?: number };
function sembrar(docs: Sem[], extra: Record<string, unknown> = {}, proyecto: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = { [P]: { name: "Proyecto", userId: "owner", collaborators: COLABS, ...proyecto } };
  alm = crearAlmacenMemoria(() => T);
  for (const d of docs) {
    base[`${P}/documentos/${id(d.n)}`] = {
      docId: id(d.n), nombre: d.nombre, nombreClave: d.nombre.toLowerCase(), version: d.version, estado: d.estado, huella: "h".repeat(64), tipo: "docx", bytes: 100, chars: 50, tokens: 15,
      avisos: [], estadoIngesta: d.tieneTexto === false ? "escaneo_pendiente" : "listo", tieneTexto: d.tieneTexto !== false, creadoEnMs: T + d.n * 1000, creadoPor: "owner",
      ...(d.eliminandoEnMs !== undefined ? { eliminandoEnMs: d.eliminandoEnMs } : {}),
    };
    alm.poner(rutaDefinitiva("owner", "p1", id(d.n), "original"), Buffer.from("o" + d.n));
    if (d.tieneTexto !== false) alm.poner(rutaDefinitiva("owner", "p1", id(d.n), "texto.txt"), Buffer.from("t" + d.n));
  }
  base[`${P}/documentosResumen/actual`] = resumenDeDocumentos(docs);
  db.reset({ ...base, ...extra });
  db.atomico(true);
  db.rechazarUndefined(true);
  lineas.length = 0;
}
const snap = () => db.snapshot() as Record<string, any>;
const docsDe = () => Object.entries(snap()).filter(([k]) => k.startsWith(`${P}/documentos/d_`)).map(([k, v]) => ({ ...v, docId: k.split("/").pop() as string }));
const constancias = () => Object.entries(snap()).filter(([k]) => k.startsWith(`${P}/documentosEliminados/`)).map(([k, v]) => ({ ...v, id: k.split("/").pop() as string }));
const subidasDe = () => Object.entries(snap()).filter(([k]) => k.startsWith(`${P}/documentosSubidas/`)).map(([k, v]) => ({ ...v, id: k.split("/").pop() as string }));
const resumen = () => snap()[`${P}/documentosResumen/actual`];
const objetos = (n: number) => alm.rutas().filter((r) => r.includes(`/documentos/${id(n)}/`));
const eliminar = (n: number, uid = "owner", confirmar: unknown = true) =>
  eliminarDocumento({ proyectoId: "p1", uid, docId: id(n), confirmar }, { db: db as never, almacen: alm.almacen, ahora: () => T + 5000, registrar: (l) => lineas.push(l) });
const sinCambios = (a: unknown) => expect(snap()).toEqual(a);
/** Quita los fallos inyectados con `failUpdateOn` (solo `reset` los limpia): vuelve a sembrar el MISMO estado con los modos de prueba. */
const sanarFirestore = () => {
  const s = snap();
  db.reset(s);
  db.atomico(true);
  db.rechazarUndefined(true);
};
const eliminarCon = (n: number, confirmar: unknown) =>
  eliminarDocumento({ proyectoId: "p1", uid: "owner", docId: id(n), confirmar }, { db: db as never, almacen: alm.almacen, ahora: () => T + 5000, registrar: (l) => lineas.push(l) });

/** Tres versiones del nombre «Informe» (vigente 3, anterior 2, quitada 1) más otro documento «Otro» que no debe tocarse. */
const sembrarTres = () =>
  sembrar([
    { n: 1, nombre: "Informe", version: 1, estado: "quitado" },
    { n: 2, nombre: "Informe", version: 2, estado: "anterior" },
    { n: 3, nombre: "Informe", version: 3, estado: "vigente" },
    { n: 9, nombre: "Otro", version: 1, estado: "vigente", tieneTexto: false },
  ]);

beforeEach(() => sembrar([]));

describe("camino feliz", () => {
  it("una versión sola: documento, archivos y cupo desaparecen; queda SOLO la constancia (nombre, versión y fecha)", async () => {
    sembrar([{ n: 1, nombre: "Informe", version: 1, estado: "vigente" }]);
    const r = await eliminar(1);
    expect(r).toMatchObject({ status: 200, body: { ok: true, versiones: 1, texto: TEXTOS_GESTION.eliminado } });
    expect(docsDe()).toEqual([]);
    expect(objetos(1)).toEqual([]);
    expect(resumen()).toEqual({ visibles: 0, total: 0 });
    expect(constancias()).toEqual([{ id: id(1), docId: id(1), nombre: "Informe", version: 1, eliminadoEnMs: T + 5000 }]);
  });
  it("un nombre con varias versiones (vigente, anterior y quitada): se van TODAS, con sus objetos; el resumen baja por vigentes y por total; otro nombre intacto", async () => {
    sembrarTres();
    const r = await eliminar(3);
    expect(r).toMatchObject({ status: 200, body: { ok: true, versiones: 3 } });
    expect(docsDe().map((d) => d.docId)).toEqual([id(9)]);
    for (const n of [1, 2, 3]) expect(objetos(n), String(n)).toEqual([]);
    expect(objetos(9).length).toBe(1); // escaneo: solo original
    expect(resumen()).toEqual({ visibles: 1, total: 1 });
    expect(constancias().map((c) => c.id).sort()).toEqual([id(1), id(2), id(3)]);
    expect(constancias().map((c) => c.version).sort()).toEqual([1, 2, 3]);
  });
  it("sirve el docId de CUALQUIER versión del nombre (también una anterior o quitada): actúa siempre sobre todas", async () => {
    sembrarTres();
    expect((await eliminar(1)).body).toMatchObject({ ok: true, versiones: 3 });
    expect(docsDe().map((d) => d.docId)).toEqual([id(9)]);
    expect(resumen()).toEqual({ visibles: 1, total: 1 });
  });
  it("un nombre sin versión vigente (todo quitado): `visibles` no baja, `total` sí", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "quitado" }, { n: 2, nombre: "B", version: 1, estado: "vigente" }]);
    await eliminar(1);
    expect(resumen()).toEqual({ visibles: 1, total: 1 });
    expect(docsDe().map((d) => d.docId)).toEqual([id(2)]);
  });
  it("la constancia no lleva autor, huella, uid, ruta ni contenido: solo cinco campos", async () => {
    sembrar([{ n: 1, nombre: "Informe", version: 1, estado: "vigente" }]);
    await eliminar(1);
    expect(Object.keys(constancias()[0]).sort()).toEqual(["docId", "eliminadoEnMs", "id", "nombre", "version"]);
    expect(JSON.stringify(constancias())).not.toMatch(/owner|hhhh|moddulo\//);
  });
  it("borra los registros de subida CONSUMIDOS con ese docId y deja los de otros documentos y los que aún no se consumieron", async () => {
    const sub = (estado: string, docId: string | null) => ({ uid: "owner", nombre: "x", bytesDeclarados: 1, estado, creadaEnMs: T, expiraEnMs: T + 1e6, leaseHastaMs: null, docId });
    sembrar([{ n: 1, nombre: "Informe", version: 1, estado: "vigente" }, { n: 9, nombre: "Otro", version: 1, estado: "vigente" }], {
      [`${P}/documentosSubidas/s1`]: sub("consumida", id(1)),
      [`${P}/documentosSubidas/s2`]: sub("consumida", id(1)),
      [`${P}/documentosSubidas/s3`]: sub("consumida", id(9)),
      [`${P}/documentosSubidas/s4`]: sub("pendiente", id(1)),
      [`${P}/documentosSubidas/s5`]: sub("registrando", null),
    });
    await eliminar(1);
    expect(subidasDe().map((s) => s.id).sort()).toEqual(["s3", "s4", "s5"]);
  });
  it("las líneas de registro llevan solo el resultado: sin ids, nombres ni rutas", async () => {
    sembrarTres();
    await eliminar(3);
    expect(lineas).toEqual(["[documentos] eliminar resultado=ok"]);
  });
});

describe("quién puede y entradas inválidas", () => {
  it("el co-consultor recibe 403 solo_duenio con su texto, sin escribir ni borrar nada", async () => {
    sembrarTres();
    const antes = snap();
    const objs = alm.rutas();
    const r = await eliminar(3, "coco");
    expect(r).toEqual({ status: 403, body: { error: "solo_duenio", texto: TEXTOS_GESTION.solo_duenio } });
    sinCambios(antes);
    expect(alm.rutas()).toEqual(objs);
  });
  it("analista, cliente, ajeno, proyecto en papelera y proyecto inexistente: el MISMO 404 «Proyecto no encontrado» (y confirmar no cambia nada)", async () => {
    sembrarTres();
    const antes = snap();
    const esperado = { status: 404, body: { error: "Proyecto no encontrado" } };
    for (const uid of ["anal", "cli", "ajeno"]) {
      expect(await eliminar(3, uid), uid).toEqual(esperado);
      expect(await eliminar(3, uid, false), `${uid} sin confirmar`).toEqual(esperado);
    }
    sinCambios(antes);
    sembrarTres();
    db.reset({ ...snap(), [P]: { ...snap()[P], deletedAt: 1 } });
    expect(await eliminar(3)).toEqual(esperado);
    db.reset({});
    expect(await eliminar(3)).toEqual(esperado);
  });
  it("sin confirmar (ausente, false, «true», 1, null) → 400 falta_confirmar con su texto, sin escribir", async () => {
    sembrarTres();
    const antes = snap();
    for (const c of [undefined, false, "true", 1, null, {}]) {
      expect(await eliminarCon(3, c), String(c)).toEqual({ status: 400, body: { error: "falta_confirmar", texto: TEXTOS_GESTION.falta_confirmar } });
    }
    sinCambios(antes);
  });
  it("docId mal formado → 400 solicitud_invalida sin leer nada; documento inexistente → 404 documento_no_encontrado", async () => {
    sembrarTres();
    const antes = snap();
    for (const docId of ["x", "d_", "../d", 5, null, undefined, "d_" + "g".repeat(24)]) {
      const r = await eliminarDocumento({ proyectoId: "p1", uid: "owner", docId, confirmar: true }, { db: db as never, almacen: alm.almacen });
      expect(r.status, String(docId)).toBe(400);
    }
    expect(await eliminar(77)).toMatchObject({ status: 404, body: { error: "documento_no_encontrado", texto: TEXTOS_GESTION.documento_no_encontrado } });
    sinCambios(antes);
  });
});

describe("la lápida: invisible desde el primer paso", () => {
  it("con Storage caído, los documentos quedan como lápidas: fuera de la lista y de `documentosUsables`, el resumen YA bajó y las constancias existen", async () => {
    sembrarTres();
    alm.fallos.borrar = () => true;
    const r = await eliminar(3);
    expect(r).toMatchObject({ status: 500, body: { error: "eliminacion_incompleta", texto: TEXTOS_GESTION.eliminacion_incompleta } });
    expect(docsDe().filter((d) => d.estado === "eliminando").map((d) => d.docId).sort()).toEqual([id(1), id(2), id(3)]);
    expect(resumen()).toEqual({ visibles: 1, total: 1 });
    expect(constancias()).toHaveLength(3);
    const l = (await listarDocumentos({ proyectoId: "p1", uid: "owner" }, { db: db as never })).body as any;
    // docs-1b-A: la lápida sigue FUERA de `documentos` y `quitados`; solo la persona dueña la ve como «eliminación pendiente» (campo aditivo nuevo).
    expect(JSON.stringify({ documentos: l.documentos, quitados: l.quitados })).not.toMatch(/Informe/);
    expect(l.eliminacionesPendientes.map((x: any) => x.nombre)).toEqual(["Informe"]);
    expect(l.documentos.map((d: any) => d.nombre)).toEqual(["Otro"]);
    expect(documentosUsables(docsDe()).map((d) => d.docId)).toEqual([]); // «Otro» es escaneo sin texto
    expect(lineas.at(-1)).toMatch(/^\[documentos\] eliminar resultado=error:ErrorDeAlmacen$/);
  });
});

describe("fallo en cada paso y reintento", () => {
  it("A (la transacción de la lápida) falla: nada cambia (todo o nada), 500 error_interno; el reintento sí elimina", async () => {
    sembrarTres();
    const antes = snap();
    const objs = alm.rutas();
    db.failUpdateOn(`${P}/documentosResumen/actual`);
    const r = await eliminar(3);
    expect(r).toMatchObject({ status: 500, body: { error: "error_interno", texto: TEXTOS_GESTION.error_interno } });
    sinCambios(antes);
    expect(alm.rutas()).toEqual(objs);
    sanarFirestore();
    const ok = await eliminar(3);
    expect(ok.body).toMatchObject({ ok: true, texto: TEXTOS_GESTION.eliminado });
    expect(docsDe().map((d) => d.docId)).toEqual([id(9)]);
  });
  it("Storage falla a la mitad (el 2.º objeto): quedan lápidas y objetos; repetir completa (200 «Terminamos…»), con cero lápidas y cero objetos del nombre", async () => {
    sembrarTres();
    let n = 0;
    alm.fallos.borrar = () => ++n === 2;
    expect((await eliminar(3)).status).toBe(500);
    expect(docsDe().filter((d) => d.estado === "eliminando")).toHaveLength(3);
    alm.fallos.borrar = undefined;
    const antesResumen = JSON.stringify(resumen());
    const r = await eliminar(3);
    expect(r).toMatchObject({ status: 200, body: { ok: true, versiones: 3, texto: TEXTOS_GESTION.eliminado_terminado } });
    expect(JSON.stringify(resumen())).toBe(antesResumen); // el reintento NO vuelve a bajar el resumen
    expect(docsDe().filter((d) => d.estado === "eliminando")).toEqual([]);
    for (const k of [1, 2, 3]) expect(objetos(k)).toEqual([]);
    expect(constancias()).toHaveLength(3);
    expect(lineas.at(-1)).toBe("[documentos] eliminar resultado=terminado");
  });
  it("B (borrar las lápidas) falla: los objetos ya no están y la lápida queda; repetir termina", async () => {
    sembrarTres();
    // El fallo se arma DESPUÉS de A (en el primer borrado de Storage): así solo la transacción B lo encuentra.
    alm.fallos.borrar = () => {
      db.failUpdateOn(`${P}/documentos/${id(2)}`);
      return false;
    };
    expect((await eliminar(3)).body).toMatchObject({ error: "eliminacion_incompleta" });
    expect(docsDe().filter((d) => d.estado === "eliminando")).toHaveLength(3); // B es todo o nada: ninguna se borró
    for (const k of [1, 2, 3]) expect(objetos(k)).toEqual([]);
    sanarFirestore();
    alm.fallos.borrar = undefined;
    expect((await eliminar(3)).body).toMatchObject({ ok: true, texto: TEXTOS_GESTION.eliminado_terminado });
    expect(docsDe().map((d) => d.docId)).toEqual([id(9)]);
  });
  it("el reintento NO reescribe la constancia ni la fecha de la lápida", async () => {
    sembrarTres();
    alm.fallos.borrar = () => true;
    await eliminar(3);
    const antes = JSON.stringify(constancias());
    alm.fallos.borrar = undefined;
    await eliminarDocumento({ proyectoId: "p1", uid: "owner", docId: id(1), confirmar: true }, { db: db as never, almacen: alm.almacen, ahora: () => T + 999999 });
    expect(JSON.stringify(constancias())).toBe(antes);
  });
  it("repetir cuando ya terminó todo → 404 documento_no_encontrado (la constancia se queda)", async () => {
    sembrarTres();
    await eliminar(3);
    expect(await eliminar(3)).toMatchObject({ status: 404, body: { error: "documento_no_encontrado" } });
    expect(constancias()).toHaveLength(3);
  });
  it("una lápida de un intento anterior y una versión nueva del mismo nombre: un solo eliminar acaba con las dos", async () => {
    sembrar([
      { n: 1, nombre: "Informe", version: 1, estado: "eliminando", eliminandoEnMs: T },
      { n: 2, nombre: "Informe", version: 2, estado: "vigente" },
    ]);
    db.reset({ ...snap(), [`${P}/documentosResumen/actual`]: { visibles: 1, total: 1 } });
    const r = await eliminar(2);
    expect(r.body).toMatchObject({ ok: true, versiones: 2 });
    expect(docsDe()).toEqual([]);
    expect(resumen()).toEqual({ visibles: 0, total: 0 });
  });
});

describe("terminarEliminacion solo toca lápidas", () => {
  it("un documento que YA NO es lápida (vigente) no se borra, ni sus subidas consumidas; una lápida y un documento ya inexistente sí se limpian", async () => {
    const sub = (docId: string) => ({ uid: "owner", nombre: "x", bytesDeclarados: 1, estado: "consumida", creadaEnMs: T, expiraEnMs: T + 1e6, leaseHastaMs: null, docId });
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }, { n: 2, nombre: "B", version: 1, estado: "eliminando", eliminandoEnMs: T }], {
      [`${P}/documentosSubidas/s1`]: sub(id(1)),
      [`${P}/documentosSubidas/s2`]: sub(id(2)),
      [`${P}/documentosSubidas/s3`]: sub(id(3)),
    });
    await terminarEliminacion({ db: db as never, almacen: alm.almacen, proyectoId: "p1", dueno: "owner", docIds: [id(1), id(2), id(3)] });
    expect(docsDe().map((d) => d.docId)).toEqual([id(1)]);
    expect(subidasDe().map((x) => x.id)).toEqual(["s1"]);
  });
});
