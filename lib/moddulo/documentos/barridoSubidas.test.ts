// lib/moddulo/documentos/barridoSubidas.test.ts
// Barrido de subidas expiradas con Firestore simulado y un Storage simulado que anota qué se borra. Sin red.
import { beforeEach, describe, expect, it } from "vitest";
import { createMockAdminDb } from "./../__tests__/fixtures/adminMocks";
import { barrerSubidasExpiradas } from "./barridoSubidas";
import { COLECCION_SUBIDAS, rutaSubida, type SubidaPendiente } from "./subidas";

const db = createMockAdminDb();
const AHORA = 5_000_000_000;
const COL = `moddulo_projects/p1/${COLECCION_SUBIDAS}`;
const sub = (o: Partial<SubidaPendiente> = {}): SubidaPendiente => ({
  uid: "u1", nombre: "secreto.pdf", bytesDeclarados: 10, estado: "pendiente", creadaEnMs: AHORA - 99_999_999, expiraEnMs: AHORA - 1, leaseHastaMs: null, docId: null, ...o,
});
function storage(opts: { falla?: (ruta: string) => boolean } = {}) {
  const borrados: string[] = [];
  const llamadas: Array<{ ruta: string; op: unknown }> = [];
  return {
    borrados, llamadas,
    bucket: () => ({
      file: (ruta: string) => ({
        delete: async (op?: { ignoreNotFound?: boolean }) => {
          llamadas.push({ ruta, op });
          if (opts.falla?.(ruta)) throw Object.assign(new Error("boom con secreto.pdf y s1"), { name: "ErrorDeStorage" });
          borrados.push(ruta);
        },
      }),
    }),
  };
}
const correr = (st: ReturnType<typeof storage>, extra: Record<string, unknown> = {}) =>
  barrerSubidasExpiradas({ db: db as never, bucket: st.bucket as never, proyectoId: "p1", ahora: () => AHORA, registrar: () => undefined, ...extra });

beforeEach(() => db.reset({}));

describe("barrerSubidasExpiradas", () => {
  it("borra el objeto provisional (con la ruta armada con el uid de la subida) y después el registro de una expirada", async () => {
    db.reset({ [`${COL}/s1`]: sub({ uid: "u7" }) });
    const st = storage();
    const r = await correr(st);
    expect(r).toEqual({ borradas: 1, omitidas: 0, errores: 0 });
    expect(st.borrados).toEqual([rutaSubida("u7", "p1", "s1")]);
    expect(st.llamadas[0].op).toEqual({ ignoreNotFound: true });
    expect(db.deletes()).toEqual([`${COL}/s1`]);
  });
  it("sin objeto en Storage (nunca llegó a subirse) igual borra el registro", async () => {
    db.reset({ [`${COL}/s1`]: sub() });
    expect(await correr(storage())).toMatchObject({ borradas: 1 });
  });
  it("NUNCA toca una vigente (ni su objeto)", async () => {
    db.reset({ [`${COL}/s1`]: sub({ expiraEnMs: AHORA + 1 }) });
    const st = storage();
    const r = await correr(st);
    expect(r.borradas).toBe(0);
    expect(st.borrados).toEqual([]);
    expect(db.deletes()).toEqual([]);
  });
  it("no toca una expirada con un registrar trabajando (registrando con lease vigente) y sí la que tiene el lease vencido", async () => {
    db.reset({
      [`${COL}/en_uso`]: sub({ estado: "registrando", leaseHastaMs: AHORA + 1 }),
      [`${COL}/colgada`]: sub({ estado: "registrando", leaseHastaMs: AHORA - 1 }),
    });
    const st = storage();
    const r = await correr(st);
    expect(r).toMatchObject({ borradas: 1, omitidas: 1 });
    expect(st.borrados).toEqual([rutaSubida("u1", "p1", "colgada")]);
  });
  it("borra expiradas de cualquier estado (consumida, rechazada)", async () => {
    db.reset({ [`${COL}/a`]: sub({ estado: "consumida" }), [`${COL}/b`]: sub({ estado: "rechazada" }) });
    expect(await correr(storage())).toMatchObject({ borradas: 2 });
  });
  it("acotado: a lo más 20 elementos por pasada", async () => {
    const docs: Record<string, unknown> = {};
    for (let i = 0; i < 25; i++) docs[`${COL}/s${i}`] = sub();
    db.reset(docs);
    const r = await correr(storage());
    expect(r.borradas).toBe(20);
  });
  it("acotado: se detiene al pasar el presupuesto de tiempo", async () => {
    const docs: Record<string, unknown> = {};
    for (let i = 0; i < 10; i++) docs[`${COL}/s${i}`] = sub();
    db.reset(docs);
    let t = AHORA;
    const r = await correr(storage(), { ahora: () => (t += 700), presupuestoMs: 2000 });
    expect(r.borradas).toBeGreaterThan(0);
    expect(r.borradas).toBeLessThan(5);
  });
  it("si falla borrar el objeto, el REGISTRO se conserva (se reintenta) y solo se registra la clase", async () => {
    db.reset({ [`${COL}/s1`]: sub(), [`${COL}/s2`]: sub({ uid: "u2" }) });
    const lineas: string[] = [];
    const st = storage({ falla: (r) => r.includes("/u1/") });
    const r = await correr(st, { registrar: (l: string) => lineas.push(l) });
    expect(r).toEqual({ borradas: 1, omitidas: 0, errores: 1 });
    expect(db.deletes()).toEqual([`${COL}/s2`]);
    expect(lineas).toEqual(["[documentos] barrido error clase=ErrorDeStorage"]);
    expect(lineas.join("")).not.toMatch(/secreto|s1|u1|p1/);
  });
  it("nunca lanza: una consulta que falla se traga y deja solo la clase", async () => {
    const lineas: string[] = [];
    const malo = { collection: () => { throw Object.assign(new Error("ruta p1 secreta"), { name: "ErrorDeConsulta" }); } };
    const r = await barrerSubidasExpiradas({ db: malo as never, bucket: storage().bucket as never, proyectoId: "p1", registrar: (l) => lineas.push(l) });
    expect(r.errores).toBe(1);
    expect(lineas).toEqual(["[documentos] barrido error clase=ErrorDeConsulta"]);
  });
  it("un registro raro (sin uid) se omite sin borrar nada", async () => {
    db.reset({ [`${COL}/x`]: { estado: "pendiente", expiraEnMs: AHORA - 1 } });
    const st = storage();
    expect(await correr(st)).toMatchObject({ borradas: 0, omitidas: 1 });
    expect(st.borrados).toEqual([]);
  });
  it("solo toca el proyecto indicado", async () => {
    db.reset({ [`${COL}/s1`]: sub(), [`moddulo_projects/otro/${COLECCION_SUBIDAS}/s9`]: sub() });
    await correr(storage());
    expect(db.deletes()).toEqual([`${COL}/s1`]);
  });
});
