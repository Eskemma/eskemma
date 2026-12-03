// 2c-2b — `detalle.volvioAVersion` de «volver» y la fila del panel: con número, id ilegible (se omite), fila anterior sin
// el dato, valores no válidos y 0 lecturas extra en el lector.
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

import type { Firestore } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { clonar, consolidarF2, eventosDe, versionesDe } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";
import { historiaExpress, P } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";
import { leerHistorialFase } from "@/lib/moddulo/versionado/leerHistorial";
import { detalleDeVolverF2 } from "@/lib/moddulo/versionado/restaurarF2";
import { rotuloVersionF2 } from "@/lib/moddulo/versionado/textosHistorialF2";
import { POST } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
type Doc = Record<string, any>;
const req = (o: object) => new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", ...o }) }) as never;

async function volverA(versionId: string) {
  const p = (await (await POST(req({ versionId }))).json()) as { huella: string };
  const r = await POST(req({ versionId, confirmarReemplazo: true, huella: p.huella }));
  expect(r.status).toBe(200);
  consolidarF2(db, P);
}
const detalleDeRevision = (n: number) => (eventosDe(db, P).find((e) => e.revisionN === n) as Doc).detalle as Doc;
async function filas() {
  const doc = clonar(db.snapshot()[P]) as Doc;
  db.seed(P, { ...doc, collaborators: [{ uid: "u1", role: "owner" }] });
  const r = await leerHistorialFase(adminDb as unknown as Firestore, { proyectoId: "p1", uid: "u1", fase: "exploracion", limite: 20 });
  if (r.tipo !== "ok") throw new Error(r.tipo);
  return r.respuesta.filas;
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("el evento de «volver» guarda el número de la versión elegida", () => {
  it("con número: detalle, campo de la fila y rótulo; el contenido de las versiones no lo lleva", async () => {
    await historiaExpress(db);
    await volverA("f2M1__000002");
    expect(detalleDeRevision(4).volvioAVersion).toBe(2);
    const [nueva, ...anteriores] = await filas();
    expect(nueva.volvioAVersion).toBe(2);
    expect(rotuloVersionF2(nueva)).toBe("Versión 4, volvió a la Versión 2");
    expect(anteriores.every((f) => f.volvioAVersion === undefined)).toBe(true);
    expect(JSON.stringify(versionesDe(db, P))).not.toContain("volvioAVersion");
  });
  it("volver dos veces: cada fila dice a cuál volvió", async () => {
    await historiaExpress(db);
    await volverA("f2M1__000002");
    await volverA("f2M1__000001");
    expect((await filas()).slice(0, 2).map(rotuloVersionF2)).toEqual(["Versión 5, volvió a la Versión 1", "Versión 4, volvió a la Versión 2"]);
  });
  it("id que no se puede leer (otra forma) → la clave se omite y el volver NO falla", async () => {
    await historiaExpress(db);
    const v = clonar(db.snapshot()[`${P}/versiones/f2M1__000002`]) as Doc;
    db.seed(`${P}/versiones/version-antigua`, v);
    await volverA("version-antigua");
    expect(detalleDeRevision(4)).not.toHaveProperty("volvioAVersion");
    const [nueva] = await filas();
    expect(nueva.volvioAVersion).toBeUndefined();
    expect(rotuloVersionF2(nueva)).toBe("Versión 4");
  });
  it("restauración anterior sin el dato, o con un valor no válido → «Versión N», sin inventar", async () => {
    await historiaExpress(db);
    await volverA("f2M1__000002");
    const clave = Object.keys(db.snapshot()).find((k) => k.startsWith(`${P}/eventos/`) && (db.snapshot()[k] as Doc).revisionN === 4) as string;
    for (const valor of [undefined, null, "2", 0, -1, 1.5, Number.NaN]) {
      const e = clonar(db.snapshot()[clave]) as Doc;
      if (valor === undefined) delete e.detalle.volvioAVersion;
      else e.detalle.volvioAVersion = valor;
      db.seed(clave, e);
      const [f] = await filas();
      expect(f.volvioAVersion, String(valor)).toBeUndefined();
      expect(rotuloVersionF2(f)).toBe("Versión 4");
    }
  });
  it("solo una fila de restauración lo lee: en otro motivo se ignora", async () => {
    await historiaExpress(db);
    const clave = Object.keys(db.snapshot()).find((k) => k.startsWith(`${P}/eventos/`) && (db.snapshot()[k] as Doc).revisionN === 3) as string;
    db.seed(clave, { ...(clonar(db.snapshot()[clave]) as Doc), detalle: { volvioAVersion: 1 } });
    expect((await filas()).every((f) => f.volvioAVersion === undefined)).toBe(true);
  });
  it("fuera de la Fase 2 no se lee, aunque un evento de restauración trajera la clave", async () => {
    const en = "2026-11-01T10:00:00.000Z";
    db.reset({
      [P]: { collaborators: [{ uid: "u1", role: "owner" }], phases: { investigacion: { revision: { n: 1, huella: "h", por: "u1", en } } } },
      [`${P}/revisiones/investigacion_000001`]: { fase: "investigacion", ambito: "moddulo", n: 1, artefactos: {} },
      [`${P}/eventos/e1`]: {
        fase: "investigacion", ambito: "moddulo", revisionN: 1, tipo: "restauracion", motivo: "restauracion", artefactos: ["f3Resultado:r1"],
        versionIds: {}, por: "u1", en, detalle: { volvioAVersion: 2 },
      },
    });
    const r = await leerHistorialFase(adminDb as unknown as Firestore, { proyectoId: "p1", uid: "u1", fase: "investigacion", limite: 20 });
    if (r.tipo !== "ok") throw new Error(r.tipo);
    expect(r.respuesta.filas[0]).not.toHaveProperty("volvioAVersion");
  });
  it("`detalleDeVolverF2` omite la clave con null, 0, fracción o ausente (el registrador rechazaría un no número)", () => {
    const base = { teniaAprobacion: false, borradorDescartado: false, motoresAprobadosDescartados: [], motoresRecuperados: false, reporteF2Conservado: false };
    for (const volvioAVersion of [null, undefined, 0, 1.5, Number.NaN]) {
      expect(detalleDeVolverF2({ ...base, volvioAVersion })).not.toHaveProperty("volvioAVersion");
    }
    expect(detalleDeVolverF2({ ...base, volvioAVersion: 7 }).volvioAVersion).toBe(7);
  });
  it("sin número propio no se dice a cuál volvió; la desvinculación no cambia", () => {
    const art = (versionId: string | null) => [{ nombre: "f2M1", etiqueta: "x", versionId, vigente: false, recuperable: "completo" as const }];
    expect(rotuloVersionF2({ artefactos: art("x"), motivo: "restauracion", volvioAVersion: 2 })).toBeNull();
    expect(rotuloVersionF2({ artefactos: art("f2M1__000003"), motivo: "desvinculacion", volvioAVersion: 2 })).toBe("Versión 3 (sin análisis)");
  });
});
