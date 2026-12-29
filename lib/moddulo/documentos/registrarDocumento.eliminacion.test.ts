// lib/moddulo/documentos/registrarDocumento.eliminacion.test.ts
// 1a-2b — `registrar` frente a la ELIMINACIÓN (H-V189): ignora las lápidas al calcular versiones y topes, responde 409 se_esta_eliminando si el MISMO contenido se está eliminando
// (sin cerrar la subida ni borrar el provisional), y borra la constancia de ese contenido DENTRO de su transacción 2 cuando se vuelve a registrar.
import { beforeEach, describe, expect, it } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { docx, p } from "./__tests__/fixtures/ooxmlPrueba";
import { VIGENCIA_SUBIDA_MS } from "./constantes";
import { eliminarDocumento } from "./eliminarDocumento";
import { RESULTADOS_REGISTRO, registrarSubida, type PuntoDeCaida } from "./registrarDocumento";
import { resumenDeDocumentos } from "./resumen";
import { crearSemaforo } from "./semaforo";
import { rutaDefinitiva, rutaSubida, type SubidaPendiente } from "./subidas";
import { TEXTO_REGISTRAR_ELIMINANDO } from "./textosGestion";
import { docIdDeHuella, huellaDeBytes } from "./versiones";

const T = Date.UTC(2026, 11, 28, 12, 0, 0);
const db = createMockAdminDb();
let alm = crearAlmacenMemoria(() => T);
const P = "moddulo_projects/p1";
const ID = "a".repeat(32);
const COLABS = [{ uid: "owner", role: "owner" }];
const DOC = docx(p("Contenido uno"));
const DOC2 = docx(p("Contenido dos, distinto"));
const idDe = (b: Buffer) => docIdDeHuella(huellaDeBytes(b));
const lineas: string[] = [];
const snap = () => db.snapshot() as Record<string, any>;
const docsDe = () => Object.entries(snap()).filter(([k]) => k.startsWith(`${P}/documentos/d_`)).map(([k, v]) => ({ ...v, docId: k.split("/").pop() as string }));
const constancias = () => Object.keys(snap()).filter((k) => k.startsWith(`${P}/documentosEliminados/`)).map((k) => k.split("/").pop());
const resumen = () => snap()[`${P}/documentosResumen/actual`];
const subida = () => snap()[`${P}/documentosSubidas/${ID}`] as SubidaPendiente;

function subirContenido(bytes: Buffer, nombre = "Informe.docx") {
  const sub: SubidaPendiente = { uid: "owner", nombre, bytesDeclarados: bytes.length, estado: "pendiente", creadaEnMs: T, expiraEnMs: T + VIGENCIA_SUBIDA_MS, leaseHastaMs: null, docId: null };
  db.reset({ ...snap(), [`${P}/documentosSubidas/${ID}`]: sub });
  db.atomico(true);
  db.rechazarUndefined(true);
  alm.poner(rutaSubida("owner", "p1", ID), bytes);
}
const registrar = (punto?: (n: PuntoDeCaida) => Promise<void> | void) =>
  registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, { db: db as never, almacen: alm.almacen, semaforo: crearSemaforo({ programar: () => () => undefined }), ahora: () => T, registrar: (l) => lineas.push(l), rssMB: () => 1, ...(punto ? { punto } : {}) });
const eliminar = (docId: string) => eliminarDocumento({ proyectoId: "p1", uid: "owner", docId, confirmar: true }, { db: db as never, almacen: alm.almacen, ahora: () => T, registrar: () => undefined });
const invariante = () => expect(resumen() ?? { visibles: 0, total: 0 }).toEqual(resumenDeDocumentos(docsDe()));

beforeEach(() => {
  db.reset({ [P]: { name: "P", userId: "owner", collaborators: COLABS } });
  db.atomico(true);
  alm = crearAlmacenMemoria(() => T);
  lineas.length = 0;
});

/** Deja un documento con su lápida (Storage caído al eliminar). */
async function conLapida(bytes: Buffer) {
  subirContenido(bytes);
  expect((await registrar()).status).toBe(201);
  alm.fallos.borrar = (r) => !r.includes("/subidas/");
  expect((await eliminar(idDe(bytes))).status).toBe(500);
  alm.fallos.borrar = undefined;
}

describe("el mismo contenido en plena eliminación", () => {
  it("409 se_esta_eliminando con su texto; la subida NO se cierra (sigue pendiente), el objeto provisional se conserva y no se crea ni se toca nada más", async () => {
    await conLapida(DOC);
    const antes = JSON.stringify(docsDe());
    const resumenAntes = JSON.stringify(resumen());
    subirContenido(DOC);
    const r = await registrar();
    expect(r).toMatchObject({ status: 409, body: { error: "se_esta_eliminando", texto: TEXTO_REGISTRAR_ELIMINANDO } });
    expect(subida()).toMatchObject({ estado: "pendiente", leaseHastaMs: null });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true);
    expect(JSON.stringify(docsDe())).toBe(antes);
    expect(JSON.stringify(resumen())).toBe(resumenAntes);
    expect(lineas.at(-1)).toMatch(/resultado=se_esta_eliminando$/);
  });
  it("cuando la eliminación termina, el MISMO reintento registra el contenido como documento nuevo", async () => {
    await conLapida(DOC);
    subirContenido(DOC);
    expect((await registrar()).status).toBe(409);
    expect((await eliminar(idDe(DOC))).status).toBe(200); // termina la eliminación
    const r = await registrar();
    expect(r).toMatchObject({ status: 201, body: { docId: idDe(DOC), version: 1 } });
    invariante();
  });
  it("una lápida que aparece ENTRE el paso de «¿ya existe?» y la transacción 2 también da 409, sin crear el documento y con la subida liberada", async () => {
    subirContenido(DOC);
    const lapida = { docId: idDe(DOC), nombre: "Informe.docx", nombreClave: "informe.docx", version: 1, estado: "eliminando", tieneTexto: true, creadoEnMs: T, eliminandoEnMs: T };
    const r = await registrar((n) => {
      if (n === "texto_escrito") db.reset({ ...snap(), [`${P}/documentos/${idDe(DOC)}`]: lapida, [`${P}/documentosResumen/actual`]: { visibles: 0, total: 0 } }), db.atomico(true), db.rechazarUndefined(true);
    });
    expect(r).toMatchObject({ status: 409, body: { error: "se_esta_eliminando" } });
    expect(docsDe()).toEqual([expect.objectContaining({ estado: "eliminando" })]);
    expect(subida()).toMatchObject({ estado: "pendiente", leaseHastaMs: null });
    expect(alm.existe(rutaSubida("owner", "p1", ID))).toBe(true);
  });
  it("el resultado del registro pertenece al vocabulario cerrado", () => {
    expect(RESULTADOS_REGISTRO).toContain("se_esta_eliminando");
  });
});

describe("las lápidas no cuentan para versiones ni topes", () => {
  it("otro contenido con el mismo nombre que solo tiene lápidas: entra como versión 1 y el resumen cuadra (las lápidas no están en el total)", async () => {
    await conLapida(DOC);
    subirContenido(DOC2);
    const r = await registrar();
    expect(r).toMatchObject({ status: 201, body: { version: 1, docId: idDe(DOC2) } });
    expect(resumen()).toEqual({ visibles: 1, total: 1 });
    expect(docsDe().filter((d) => d.estado === "eliminando")).toHaveLength(1);
    invariante();
  });
  it("con una vigente y una lápida del mismo nombre: la nueva es la versión 2 (no cuenta la lápida) y la vigente pasa a anterior", async () => {
    subirContenido(DOC);
    await registrar();
    const lapida = { docId: "d_" + "9".repeat(24), nombre: "Informe.docx", nombreClave: "informe.docx", version: 7, estado: "eliminando", tieneTexto: true, creadoEnMs: T, eliminandoEnMs: T };
    db.reset({ ...snap(), [`${P}/documentos/${lapida.docId}`]: lapida });
    db.atomico(true);
    subirContenido(DOC2);
    expect((await registrar()).body).toMatchObject({ version: 2 });
    const porId = Object.fromEntries(docsDe().map((d) => [d.docId, d.estado]));
    expect(porId[idDe(DOC)]).toBe("anterior");
    expect(porId[idDe(DOC2)]).toBe("vigente");
    invariante();
  });
});

describe("re-registro tras eliminar: la constancia desaparece en la misma transacción", () => {
  it("registrar → eliminar → volver a registrar el MISMO contenido: un documento vivo, cero constancias de ese id y el resumen correcto", async () => {
    subirContenido(DOC);
    await registrar();
    expect((await eliminar(idDe(DOC))).status).toBe(200);
    expect(constancias()).toEqual([idDe(DOC)]);
    expect(docsDe()).toEqual([]);
    expect(resumen()).toEqual({ visibles: 0, total: 0 });
    subirContenido(DOC);
    const r = await registrar();
    expect(r.status).toBe(201);
    expect(constancias()).toEqual([]);
    expect(docsDe().map((d) => d.docId)).toEqual([idDe(DOC)]);
    expect(resumen()).toEqual({ visibles: 1, total: 1 });
    expect(alm.existe(rutaDefinitiva("owner", "p1", idDe(DOC), "original"))).toBe(true);
    invariante();
  });
  it("la constancia de OTRO contenido no se toca", async () => {
    subirContenido(DOC2);
    await registrar();
    await eliminar(idDe(DOC2));
    subirContenido(DOC);
    await registrar();
    expect(constancias()).toEqual([idDe(DOC2)]);
  });
  it("si la transacción 2 falla, la constancia sigue (todo o nada) y el reintento la borra", async () => {
    subirContenido(DOC);
    await registrar();
    await eliminar(idDe(DOC));
    subirContenido(DOC);
    db.failUpdateOn(`${P}/documentosResumen/actual`);
    await expect(registrar()).rejects.toBeTruthy();
    expect(constancias()).toEqual([idDe(DOC)]);
    expect(docsDe()).toEqual([]);
    const s = snap();
    db.reset(s);
    db.atomico(true);
    db.rechazarUndefined(true);
    expect((await registrar()).status).toBe(201);
    expect(constancias()).toEqual([]);
  });
});
