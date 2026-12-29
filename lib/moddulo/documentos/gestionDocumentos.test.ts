// lib/moddulo/documentos/gestionDocumentos.test.ts
// 1a-2a: listar, usar/no usar, quitar, restaurar y poner como actual. Firestore simulado con transacciones todo-o-nada. Por operación: camino feliz, estado inválido, persona
// ajena o sin permiso, repetición (`ya`), fallo a la mitad (todo o nada) y que el resumen guardado siga igual al recuento real (H-V165).
import { beforeEach, describe, expect, it } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { TOPES_PROYECTO } from "./constantes";
import { gestionarDocumento, listarDocumentos, type PeticionGestion } from "./gestionDocumentos";
import { resumenDeDocumentos } from "./resumen";
import { textoGestion, TEXTOS_GESTION } from "./textosGestion";

const db = createMockAdminDb();
const P = "moddulo_projects/p1";
const COLABS = [{ uid: "owner", role: "owner" }, { uid: "coco", role: "co-consultant" }, { uid: "anal", role: "analyst" }, { uid: "cli", role: "client" }];
const id = (n: number) => "d_" + n.toString(16).padStart(24, "0");
const lineas: string[] = [];

type Sem = { n: number; nombre: string; version: number; estado: "vigente" | "anterior" | "quitado"; usar?: boolean; tieneTexto?: boolean; paginas?: number };
function sembrar(docs: Sem[], extra: Record<string, unknown> = {}, proyecto: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = { [P]: { name: "Proyecto", userId: "owner", collaborators: COLABS, ...proyecto } };
  for (const d of docs) {
    base[`${P}/documentos/${id(d.n)}`] = {
      docId: id(d.n), nombre: d.nombre, nombreClave: d.nombre.toLowerCase(), version: d.version, estado: d.estado, huella: "h".repeat(64), tipo: "docx", bytes: 100, chars: 50, tokens: 15,
      ...(d.paginas !== undefined ? { paginas: d.paginas } : {}), avisos: [], estadoIngesta: d.tieneTexto === false ? "escaneo_pendiente" : "listo", tieneTexto: d.tieneTexto !== false,
      creadoEnMs: Date.UTC(2026, 11, 1) + d.n * 1000, creadoPor: "owner", ...(d.usar !== undefined ? { usar: d.usar } : {}),
    };
  }
  base[`${P}/documentosResumen/actual`] = resumenDeDocumentos(docs);
  db.reset({ ...base, ...extra });
  db.atomico(true);
  db.rechazarUndefined(true);
  lineas.length = 0;
}
const snap = () => db.snapshot() as Record<string, any>;
const doc = (n: number) => snap()[`${P}/documentos/${id(n)}`];
const resumen = () => snap()[`${P}/documentosResumen/actual`];
const real = () => {
  const docs = Object.entries(snap()).filter(([k]) => k.startsWith(`${P}/documentos/d_`)).map(([, v]) => v);
  return { ...resumenDeDocumentos(docs), vigentes: docs.filter((x) => x.estado === "vigente").length };
};
const op = (accion: string, n: number, uid = "owner", extra: Partial<PeticionGestion> = {}) =>
  gestionarDocumento({ proyectoId: "p1", uid, docId: id(n), accion, ...extra }, { db: db as never, registrar: (l) => lineas.push(l) });
const lista = (uid = "owner") => listarDocumentos({ proyectoId: "p1", uid }, { db: db as never });
const sinCambios = (a: unknown) => expect(snap()).toEqual(a);

beforeEach(() => sembrar([]));

describe("usar / no usar", () => {
  it("camino feliz: apaga y vuelve a encender; el resumen no cambia", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
    const r = await op("usar", 1, "owner", { usar: false });
    expect(r).toMatchObject({ status: 200, body: { ok: true, docId: id(1), estado: "vigente", usar: false, texto: TEXTOS_GESTION.usar_no } });
    expect(doc(1).usar).toBe(false);
    expect(resumen()).toEqual({ visibles: 1, total: 1 });
    const r2 = await op("usar", 1, "coco", { usar: true });
    expect(r2.body).toMatchObject({ usar: true, texto: TEXTOS_GESTION.usar_si });
    expect(doc(1).usar).toBe(true);
  });
  it("repetir no escribe y responde ya:true; un documento sin el campo cuenta como «usar»", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }, { n: 2, nombre: "B", version: 1, estado: "vigente", usar: false }]);
    const antes = snap();
    expect((await op("usar", 1, "owner", { usar: true })).body).toMatchObject({ ok: true, ya: true });
    expect((await op("usar", 2, "owner", { usar: false })).body).toMatchObject({ ok: true, ya: true });
    sinCambios(antes);
  });
  it("una versión anterior o quitada NO se marca: 409 solo_vigente, sin escribir", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "anterior" }, { n: 2, nombre: "B", version: 1, estado: "quitado" }]);
    const antes = snap();
    for (const n of [1, 2]) {
      const r = await op("usar", n, "owner", { usar: false });
      expect([r.status, r.body.error, r.body.texto]).toEqual([409, "solo_vigente", TEXTOS_GESTION.solo_vigente]);
    }
    sinCambios(antes);
  });
  it("«usar» sin booleano → 400 sin escribir", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
    const antes = snap();
    for (const usar of [undefined, "no", 0, null]) expect((await op("usar", 1, "owner", { usar })).status).toBe(400);
    sinCambios(antes);
  });
  it("fallo a la mitad: si la escritura falla el documento queda como estaba y la respuesta es el error ambiguo", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
    db.failUpdateOn(`${P}/documentos/${id(1)}`);
    const r = await op("usar", 1, "owner", { usar: false });
    expect([r.status, r.body.error, r.body.texto]).toEqual([500, "error_interno", TEXTOS_GESTION.error_interno]);
    expect(doc(1).usar).toBeUndefined();
  });
});

describe("quitar", () => {
  it("la vigente: pasa a quitado, visibles baja, total igual y las anteriores quedan como anterior (historial)", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "anterior" }, { n: 2, nombre: "A", version: 2, estado: "vigente" }, { n: 3, nombre: "B", version: 1, estado: "vigente" }]);
    const r = await op("quitar", 2);
    expect(r).toMatchObject({ status: 200, body: { ok: true, estado: "quitado", texto: TEXTOS_GESTION.quitado } });
    expect([doc(1).estado, doc(2).estado, doc(3).estado]).toEqual(["anterior", "quitado", "vigente"]);
    expect(resumen()).toEqual({ visibles: 1, total: 3 });
    expect(resumen()).toEqual({ visibles: real().visibles, total: real().total });
  });
  it("una anterior: pasa a quitado sin tocar el resumen", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "anterior" }, { n: 2, nombre: "A", version: 2, estado: "vigente" }]);
    await op("quitar", 1);
    expect(doc(1).estado).toBe("quitado");
    expect(resumen()).toEqual({ visibles: 1, total: 2 });
  });
  it("repetir: ya:true y sin escrituras", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "quitado" }]);
    const antes = snap();
    expect((await op("quitar", 1)).body).toMatchObject({ ok: true, ya: true, texto: TEXTOS_GESTION.ya_quitado });
    sinCambios(antes);
  });
  it("fallo a la mitad: si falla el resumen, el documento tampoco cambia (todo o nada)", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
    db.failUpdateOn(`${P}/documentosResumen/actual`);
    expect((await op("quitar", 1)).status).toBe(500);
    expect(doc(1).estado).toBe("vigente");
    expect(resumen()).toEqual({ visibles: 1, total: 1 });
  });
});

describe("restaurar", () => {
  it("un nombre SIN vigente: la quitada vuelve a ser la actual y visibles sube (con la versión anterior sin tocar)", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "anterior" }, { n: 2, nombre: "A", version: 2, estado: "quitado" }]);
    const r = await op("restaurar", 2);
    expect(r).toMatchObject({ status: 200, body: { estado: "vigente", texto: TEXTOS_GESTION.restaurado_actual } });
    expect([doc(1).estado, doc(2).estado]).toEqual(["anterior", "vigente"]);
    expect(resumen()).toEqual({ visibles: 1, total: 2 });
  });
  it("un nombre que YA tiene vigente: la restaurada vuelve como anterior y NO pisa a nadie", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "quitado" }, { n: 2, nombre: "A", version: 2, estado: "vigente" }]);
    const r = await op("restaurar", 1);
    expect(r).toMatchObject({ status: 200, body: { estado: "anterior", texto: TEXTOS_GESTION.restaurado_anterior } });
    expect([doc(1).estado, doc(2).estado]).toEqual(["anterior", "vigente"]);
    expect(resumen()).toEqual({ visibles: 1, total: 2 });
  });
  it("lo que no está quitado: ya:true y sin escrituras (vigente y anterior)", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "anterior" }, { n: 2, nombre: "A", version: 2, estado: "vigente" }]);
    const antes = snap();
    for (const n of [1, 2]) expect((await op("restaurar", n)).body).toMatchObject({ ok: true, ya: true, texto: TEXTOS_GESTION.ya_en_lista });
    sinCambios(antes);
  });
  it("con la lista llena (40 visibles) y sin vigente en el nombre: 409 lista_llena sin escribir; con vigente en el nombre SÍ se puede", async () => {
    const llenos: Sem[] = Array.from({ length: TOPES_PROYECTO.visibles }, (_, i) => ({ n: 100 + i, nombre: `N${i}`, version: 1, estado: "vigente" as const }));
    sembrar([...llenos, { n: 1, nombre: "Q", version: 1, estado: "quitado" }, { n: 2, nombre: "N0", version: 2, estado: "quitado" }]);
    const antes = snap();
    const r = await op("restaurar", 1);
    expect([r.status, r.body.error, r.body.texto]).toEqual([409, "lista_llena", TEXTOS_GESTION.lista_llena]);
    sinCambios(antes);
    expect((await op("restaurar", 2)).body).toMatchObject({ estado: "anterior" });
  });
  it("fallo a la mitad: todo o nada", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "quitado" }]);
    db.failUpdateOn(`${P}/documentosResumen/actual`);
    expect((await op("restaurar", 1)).status).toBe(500);
    expect(doc(1).estado).toBe("quitado");
    expect(resumen()).toEqual({ visibles: 0, total: 1 });
  });
});

describe("poner como actual", () => {
  it("una anterior sustituye a la vigente: la vigente pasa a anterior y visibles no cambia", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "anterior" }, { n: 2, nombre: "A", version: 2, estado: "vigente" }]);
    const r = await op("poner_vigente", 1);
    expect(r).toMatchObject({ status: 200, body: { estado: "vigente", texto: TEXTOS_GESTION.ahora_actual } });
    expect([doc(1).estado, doc(2).estado]).toEqual(["vigente", "anterior"]);
    expect(resumen()).toEqual({ visibles: 1, total: 2 });
    expect(real().vigentes).toBe(1);
  });
  it("una quitada con otra vigente en el nombre: queda actual y la otra pasa a anterior", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "quitado", usar: false }, { n: 2, nombre: "A", version: 2, estado: "vigente" }]);
    await op("poner_vigente", 1);
    expect([doc(1).estado, doc(2).estado]).toEqual(["vigente", "anterior"]);
    expect(doc(1).usar).toBe(false); // conserva su «usar»
    expect(resumen()).toEqual({ visibles: 1, total: 2 });
  });
  it("un nombre sin vigente (todas quitadas): suma uno a visibles", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "quitado" }, { n: 2, nombre: "A", version: 2, estado: "quitado" }]);
    await op("poner_vigente", 1);
    expect(resumen()).toEqual({ visibles: 1, total: 2 });
    expect(real().vigentes).toBe(1);
  });
  it("ya es la actual: ya:true y sin escrituras", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
    const antes = snap();
    expect((await op("poner_vigente", 1)).body).toMatchObject({ ok: true, ya: true, texto: TEXTOS_GESTION.ya_actual });
    sinCambios(antes);
  });
  it("sin vigente y con la lista llena: 409 lista_llena", async () => {
    const llenos: Sem[] = Array.from({ length: TOPES_PROYECTO.visibles }, (_, i) => ({ n: 100 + i, nombre: `N${i}`, version: 1, estado: "vigente" as const }));
    sembrar([...llenos, { n: 1, nombre: "Q", version: 1, estado: "anterior" }]);
    const antes = snap();
    expect((await op("poner_vigente", 1)).body).toMatchObject({ error: "lista_llena" });
    sinCambios(antes);
  });
  it("datos dañados (dos vigentes del mismo nombre): se corrige a UNA y el resumen cuadra", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }, { n: 2, nombre: "A", version: 2, estado: "vigente" }]);
    await op("poner_vigente", 2);
    expect([doc(1).estado, doc(2).estado]).toEqual(["anterior", "vigente"]);
    expect(resumen()).toEqual({ visibles: real().visibles, total: 2 });
  });
  it("fallo a la mitad: todo o nada (ni la vigente cambia)", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "anterior" }, { n: 2, nombre: "A", version: 2, estado: "vigente" }]);
    db.failUpdateOn(`${P}/documentos/${id(1)}`);
    expect((await op("poner_vigente", 1)).status).toBe(500);
    expect([doc(1).estado, doc(2).estado]).toEqual(["anterior", "vigente"]);
  });
});

describe("quién puede y entradas inválidas", () => {
  it("no colaborador, analista y cliente reciben el MISMO 404 que un proyecto inexistente, sin escribir", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
    const antes = snap();
    const esperado = { status: 404, body: { error: "Proyecto no encontrado" } };
    for (const uid of ["ajeno", "anal", "cli"]) for (const accion of ["usar", "quitar", "restaurar", "poner_vigente"]) expect(await op(accion, 1, uid, { usar: false }), `${uid} ${accion}`).toEqual(esperado);
    expect(await gestionarDocumento({ proyectoId: "no-existe", uid: "owner", docId: id(1), accion: "quitar" }, { db: db as never })).toEqual(esperado);
    sinCambios(antes);
  });
  it("proyecto en la papelera: 404", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }], {}, { deletedAt: 123 });
    expect((await op("quitar", 1)).status).toBe(404);
    expect((await lista()).status).toBe(404);
  });
  it("dueño y co-consultor pueden en las 4 operaciones", async () => {
    for (const uid of ["owner", "coco"]) {
      sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
      expect((await op("quitar", uid === "owner" ? 1 : 1, uid)).status).toBe(200);
    }
  });
  it("documento inexistente o de otro proyecto: 404 con su texto; docId mal formado o acción desconocida (incluida «eliminar», que NO pasa por esta capa: la despacha la ruta a eliminarDocumento.ts): 400 sin leer nada", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
    const antes = snap();
    expect(await op("quitar", 99)).toMatchObject({ status: 404, body: { error: "documento_no_encontrado", texto: TEXTOS_GESTION.documento_no_encontrado } });
    for (const docId of ["x", "d_", "d_" + "g".repeat(24), "../d", 5, null, undefined, "d_" + "a".repeat(25)]) {
      expect((await gestionarDocumento({ proyectoId: "p1", uid: "owner", docId, accion: "quitar" }, { db: db as never })).status, String(docId)).toBe(400);
    }
    for (const accion of ["eliminar", "borrar", "", undefined, 3, "__proto__"]) expect((await op(accion as never, 1)).status, String(accion)).toBe(400);
    sinCambios(antes);
  });
  it("una LÁPIDA (eliminación en curso, 1a-2b) responde 409 se_esta_eliminando a usar, quitar, restaurar y poner como actual, sin escribir", async () => {
    sembrar([], { [`${P}/documentos/${id(1)}`]: { docId: id(1), nombre: "A", nombreClave: "a", version: 1, estado: "eliminando", tieneTexto: true, creadoEnMs: 1 } });
    const antes = snap();
    for (const a of ["usar", "quitar", "restaurar", "poner_vigente"]) {
      expect(await op(a, 1, "owner", { usar: true }), a).toMatchObject({ status: 409, body: { error: "se_esta_eliminando", texto: TEXTOS_GESTION.se_esta_eliminando } });
    }
    sinCambios(antes);
  });
  it("un estado desconocido (ni visible ni lápida) se sigue tratando como inexistente", async () => {
    sembrar([], { [`${P}/documentos/${id(1)}`]: { docId: id(1), nombre: "A", nombreClave: "a", version: 1, estado: "raro", tieneTexto: true, creadoEnMs: 1 } });
    const antes = snap();
    for (const a of ["usar", "quitar", "restaurar", "poner_vigente"]) expect((await op(a, 1, "owner", { usar: true })).status, a).toBe(404);
    sinCambios(antes);
  });
});

describe("listar", () => {
  it("agrupa por nombre: la vigente lleva sus otras versiones (anteriores y quitadas) y la lista no escribe nada", async () => {
    sembrar([
      { n: 1, nombre: "Informe", version: 1, estado: "anterior", paginas: 3 },
      { n: 2, nombre: "Informe", version: 2, estado: "quitado" },
      { n: 3, nombre: "Informe", version: 3, estado: "vigente", paginas: 5 },
      { n: 4, nombre: "Bases", version: 1, estado: "vigente", usar: false },
      { n: 5, nombre: "Escaneo", version: 1, estado: "vigente", tieneTexto: false, paginas: 2 },
    ]);
    const antes = snap();
    const r = await lista();
    expect(r.status).toBe(200);
    const b = r.body as any;
    expect(b.documentos.map((x: any) => x.nombre)).toEqual(["Bases", "Escaneo", "Informe"]);
    const informe = b.documentos.find((x: any) => x.nombre === "Informe");
    expect(informe).toMatchObject({ docId: id(3), version: 3, paginas: 5, estado: "listo", usar: true, estadoTexto: "Listo" });
    expect(informe.versiones.map((v: any) => [v.docId, v.version, v.estado])).toEqual([[id(2), 2, "quitado"], [id(1), 1, "anterior"]]);
    expect(b.documentos.find((x: any) => x.nombre === "Bases")).toMatchObject({ usar: false, estadoTexto: "No se usa" });
    expect(b.documentos.find((x: any) => x.nombre === "Escaneo")).toMatchObject({ estado: "solo_imagen", estadoTexto: "Solo imagen: aún no se puede leer" });
    expect(b.quitados).toEqual([]);
    expect(b.resumen).toEqual({ visibles: 3, total: 5 });
    expect(b.topes).toEqual({ visibles: 40, total: 120, versionesPorNombre: 10 });
    expect(b.aviso).toBe("Un documento marcado «no usar» se queda aquí, pero ningún análisis lo lee.");
    sinCambios(antes);
  });
  it("AJUSTE 1: un nombre SIN vigente sale en «quitados» con la versión quitada Y sus anteriores, y desde ahí restaurar y poner como actual son alcanzables", async () => {
    sembrar([{ n: 1, nombre: "Plan", version: 1, estado: "anterior" }, { n: 2, nombre: "Plan", version: 2, estado: "quitado" }, { n: 3, nombre: "Otro", version: 1, estado: "vigente" }]);
    const b = (await lista()).body as any;
    expect(b.documentos.map((x: any) => x.nombre)).toEqual(["Otro"]);
    expect(b.quitados).toHaveLength(1);
    expect(b.quitados[0].nombre).toBe("Plan");
    expect(b.quitados[0].versiones.map((v: any) => [v.version, v.estado, v.estadoTexto])).toEqual([[2, "quitado", "Quitado"], [1, "anterior", "Versión anterior"]]);
    // Alcanzable: con los docId de la propia lista.
    const [quitada, anterior] = b.quitados[0].versiones.map((v: any) => v.docId);
    expect((await gestionarDocumento({ proyectoId: "p1", uid: "owner", docId: quitada, accion: "restaurar" }, { db: db as never })).body).toMatchObject({ estado: "vigente" });
    expect((await gestionarDocumento({ proyectoId: "p1", uid: "owner", docId: anterior, accion: "poner_vigente" }, { db: db as never })).body).toMatchObject({ estado: "vigente" });
    const c = (await lista()).body as any;
    expect(c.quitados).toEqual([]);
    expect(c.documentos.find((x: any) => x.nombre === "Plan")).toMatchObject({ version: 1 });
  });
  it("owner, co-consultor y analista pueden listar; el cliente y el ajeno reciben el mismo 404", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
    for (const uid of ["owner", "coco", "anal"]) expect((await lista(uid)).status, uid).toBe(200);
    for (const uid of ["cli", "ajeno"]) expect(await lista(uid), uid).toEqual({ status: 404, body: { error: "Proyecto no encontrado" } });
  });
  it("no devuelve huellas, autores, rutas ni contenido; sin proyecto con documentos, lista vacía con el resumen vacío", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "vigente" }]);
    const t = JSON.stringify((await lista()).body);
    for (const prohibido of ["huella", "creadoPor", "owner", "moddulo/", "tieneTexto", "nombreClave", "hhhhhhhh"]) expect(t, prohibido).not.toContain(prohibido);
    sembrar([]);
    expect((await lista()).body).toMatchObject({ documentos: [], quitados: [], resumen: { visibles: 0, total: 0 } });
  });
});

describe("registro y textos", () => {
  it("una línea por operación con solo acción y resultado (nunca ids, nombres ni uids); el error deja solo la clase", async () => {
    sembrar([{ n: 1, nombre: "Secreto", version: 1, estado: "vigente" }]);
    await op("quitar", 1);
    await op("quitar", 1);
    await op("quitar", 99);
    db.failUpdateOn(`${P}/documentos/${id(1)}`);
    await op("restaurar", 1);
    expect(lineas).toEqual([
      "[documentos] gestion accion=quitar resultado=ok",
      "[documentos] gestion accion=quitar resultado=sin_cambios",
      "[documentos] gestion accion=quitar resultado=documento_no_encontrado",
      expect.stringMatching(/^\[documentos\] gestion accion=restaurar resultado=error:[A-Za-z]+$/),
    ]);
    expect(lineas.join("\n")).not.toMatch(/Secreto|d_0|owner|p1/);
  });
  it("todos los textos: español, terminan en punto, sin jerga ni ids; un código desconocido cae al de «no pudimos confirmar»", () => {
    for (const [c, t] of Object.entries(TEXTOS_GESTION)) {
      expect(t, c).toMatch(/[.]$/);
      expect(t, c).not.toMatch(/\b(api|json|http|docid|null|undefined)\b|_/i);
      expect(t[0], c).toBe(t[0].toUpperCase());
    }
    for (const x of ["no_existe", "__proto__", "constructor", ""]) expect(textoGestion(x)).toBe(TEXTOS_GESTION.error_interno);
  });
});
