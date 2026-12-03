// 2c-2c (H-V114) — `generadoEn` en las versiones y `m1.recuperadoDe` tras «volver», con las rutas REALES (volver, aprobar,
// reabrir) sobre el mock. Sin emulador (Java 17). Ninguna llamada al modelo.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn(async () => ({ uid: "u1" })) }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});
vi.mock("firebase-admin/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase-admin/firestore")>()),
  FieldValue: { delete: () => "__DELETE__", serverTimestamp: () => "TS" },
}));
vi.mock("@/lib/moddulo/project", () => ({
  getProject: vi.fn(async () => ({ id: "p1", collaborators: [{ uid: "u1", role: "owner" }] })),
}));

import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { docProyectoM1, huellaDe, mapaM1 } from "@/lib/moddulo/__tests__/fixtures/m1Siembra";
import { clonar, consolidarF2, eventosDe, exploracionDe, registrarVigenteF2, versionesDe } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";
import { P, editarExp, mapaConTexto, sembrar } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";
import { pieM1, selloM1, fechaHora } from "@/lib/moddulo/pantallaM1";
import { POST as VOLVER } from "./route";
import { POST as APROBAR } from "../../m1-approve/route";
import { POST as REABRIR } from "../../m1-reopen/route";
import { POST as DESVINCULAR } from "../../unlink-pestel/route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
type Doc = Record<string, any>;
const D0 = "2026-10-01T15:00:00.000Z";
const req = (o: object) => new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", ...o }) }) as never;
const exp = () => exploracionDe(db, P) as Doc;
const m1s = () => versionesDe(db, P).filter((v) => v.artefacto === "f2M1");
const ultima = () => m1s().at(-1) as Doc;

async function volver(versionId: string) {
  const p = (await (await VOLVER(req({ versionId }))).json()) as { huella: string };
  expect((await VOLVER(req({ versionId, confirmarReemplazo: true, huella: p.huella }))).status).toBe(200);
  consolidarF2(db, P);
}
async function aprobar() {
  const r = await APROBAR(req({ huellaVista: huellaDe((exp().linkedSource as Doc).payload) }));
  expect(r.status).toBe(200);
  consolidarF2(db, P);
}
function sembrarCon(m1: Doc) {
  sembrar(db, docProyectoM1({ m1 }));
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("cadena aprobar → volver → aprobar → volver", () => {
  it("`generadoEn` sobrevive: todas las versiones lo guardan y no es el instante de ningún volver", async () => {
    sembrarCon({ creadoEn: Timestamp.fromDate(new Date(D0)) });
    await aprobar(); // Versión 2 (la 1 es la previa)
    await volver("f2M1__000001"); // Versión 3
    expect(exp().m1.recuperadoDe).toMatchObject({ versionN: 1, generadoEn: D0 });
    expect(exp().m1.creadoEn.toDate().toISOString()).not.toBe(D0); // volver lo reescribe: por eso no sirve de fuente
    await aprobar(); // Versión 4
    expect(exp().m1.recuperadoDe).toMatchObject({ versionN: 1, generadoEn: D0 }); // aprobar la conserva
    await volver("f2M1__000002"); // Versión 5
    expect(exp().m1.recuperadoDe).toMatchObject({ versionN: 2, generadoEn: D0 });
    expect(m1s()).toHaveLength(5);
    expect(m1s().map((v) => (v as Doc).contenido.generadoEn)).toEqual([D0, D0, D0, D0, D0]);
    expect(eventosDe(db, P).flatMap((e) => (e as Doc).artefactosConDeriva ?? [])).toEqual([]);
    const sello = selloM1({ estado: "borrador", kind: "express", creadoEn: exp().m1.creadoEn, recuperadoDe: exp().m1.recuperadoDe });
    expect(sello).toBe(`Recuperado de la Versión 2 el ${fechaHora(exp().m1.recuperadoDe.en)} · generado el ${fechaHora(D0)}`);
  });
  it("aprobar tras volver firma la misma huella: `recuperadoDe` no entra en ella", async () => {
    sembrarCon({ creadoEn: Timestamp.fromDate(new Date(D0)) });
    await aprobar();
    const antes = exp().m1.aprobacion.huella;
    await volver("f2M1__000002");
    await aprobar();
    expect(exp().m1.aprobacion.huella).toBe(antes);
    expect(antes).toBe(huellaDe(mapaM1()));
  });
});

describe("proyectos con historial anterior (versiones sin `generadoEn`)", () => {
  /** Registra una versión como antes del corte (sin fecha) y deja después el `creadoEn` en el vivo SIN registrar. */
  async function historialAntiguo(o: { aprobado?: boolean; pestel?: boolean } = {}) {
    sembrarCon(o.aprobado ? { aprobacion: { por: "u1", en: D0, huella: huellaDe(mapaM1()), categoriasEditadas: 0, total: 6, mapa: mapaM1() } } : {});
    if (o.pestel) editarExp(db, (e) => { Object.assign(e.linkedSource as Doc, { kind: "T22", componente: "centinela", sourceId: "pest1", sourceAnalysisId: "a1" }); });
    await registrarVigenteF2(db, P);
    editarExp(db, (e) => { (e.m1 as Doc).creadoEn = Timestamp.fromDate(new Date(D0)); });
    expect(ultima().contenido).not.toHaveProperty("generadoEn");
  }
  /** Rutas con confirmación (H15): si responden 409, se reenvía con la huella. */
  async function conConfirmacion(ruta: (r: never) => Promise<Response>) {
    let r = await ruta(req({}));
    if (r.status === 409) r = await ruta(req({ confirmar: true, huella: ((await r.json()) as { huella: string }).huella }));
    expect(r.status).toBe(200);
    consolidarF2(db, P);
  }
  const PRIMEROS = {
    aprobar: { o: {}, f: aprobar, nuevas: 1 },
    reabrir: { o: { aprobado: true }, f: () => conConfirmacion(REABRIR as never), nuevas: 1 },
    desvincular: { o: { aprobado: true, pestel: true }, f: () => conConfirmacion(DESVINCULAR as never), nuevas: 1 },
  };
  it.each(Object.keys(PRIMEROS) as (keyof typeof PRIMEROS)[])("el primer evento (%s) crea UNA versión de f2M1, sin previa ni deriva", async (cual) => {
    const caso = PRIMEROS[cual];
    await historialAntiguo(caso.o);
    await caso.f();
    expect(m1s()).toHaveLength(1 + caso.nuevas);
    expect(m1s().filter((v) => v.tipoCambio === "previo_sin_historial")).toHaveLength(0);
    expect(eventosDe(db, P).flatMap((e) => (e as Doc).artefactosConDeriva ?? [])).toEqual([]);
  });
  it("volver a una versión sin la fecha: el pie solo dice de dónde viene y nada la inventa después", async () => {
    await historialAntiguo();
    editarExp(db, (e) => { (e.linkedSource as Doc).payload = mapaConTexto("v2"); });
    await registrarVigenteF2(db, P);
    await volver("f2M1__000001");
    expect(m1s()).toHaveLength(3);
    expect(eventosDe(db, P).flatMap((e) => (e as Doc).artefactosConDeriva ?? [])).toEqual([]);
    const r = exp().m1.recuperadoDe;
    expect(r).not.toHaveProperty("generadoEn");
    expect(selloM1({ estado: "borrador", kind: "T22", creadoEn: exp().m1.creadoEn, recuperadoDe: r })).toBe(`Recuperado de la Versión 1 el ${fechaHora(r.en)}`);
    await aprobar();
    expect(ultima().contenido).not.toHaveProperty("generadoEn");
  });
  it("sin `m1.creadoEn` no se inventa `generadoEn` (la clave se omite, no va como null)", async () => {
    sembrarCon({});
    await aprobar();
    for (const v of m1s()) expect(v.contenido).not.toHaveProperty("generadoEn");
  });
  it("id de versión ilegible → «de una versión anterior» (sin número)", async () => {
    sembrarCon({ creadoEn: Timestamp.fromDate(new Date(D0)) });
    await aprobar();
    db.seed(`${P}/versiones/version-antigua`, clonar(db.snapshot()[`${P}/versiones/f2M1__000001`]));
    await volver("version-antigua");
    const r = exp().m1.recuperadoDe;
    expect(r).not.toHaveProperty("versionN");
    expect(selloM1({ estado: "borrador", kind: "express", creadoEn: undefined, recuperadoDe: r })).toBe(
      `Recuperado de una versión anterior el ${fechaHora(r.en)} · generado el ${fechaHora(D0)}`
    );
  });
});

describe("el pie recibe el dato por `pieM1`", () => {
  it("con `recuperadoDe` el sello cambia; sin él, el de siempre", () => {
    const base = {
      estado: "borrador" as const, f2Cerrada: false, kind: "T22", aprobadoEn: null, motoresSinGenerarServidor: false,
      motoresGenerados: false, dimensionesConCambios: [], aprobando: false, generando: false, creadoEn: D0,
    };
    expect(pieM1(base).sello).toBe(`Importado de Centinela el ${fechaHora(D0)}`);
    expect(pieM1({ ...base, recuperadoDe: { versionN: 2, en: D0, generadoEn: D0 } }).sello).toBe(
      `Recuperado de la Versión 2 el ${fechaHora(D0)} · importado el ${fechaHora(D0)}`
    );
    // Sin una fecha de recuperación legible se cae al sello de siempre.
    expect(pieM1({ ...base, recuperadoDe: { versionN: 2, en: "no" } }).sello).toBe(`Importado de Centinela el ${fechaHora(D0)}`);
  });
});
