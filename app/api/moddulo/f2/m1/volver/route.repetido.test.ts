// C4c-1 — «Volver» a la MISMA versión varias veces (el dedupe de `registrar.ts:319` compara la TUPLA completa).
// f2M1: la tupla incluye `aprobacion {aprobado:false, por, en}` y `en` es el instante de cada operación, así que cada
// volver crea versión, revisión y evento aunque el contenido sea idéntico. f2Motores: sin aprobación ni `en` en la
// tupla; un borrador reemplazado idéntico al de la copia vigente NO crea otra copia (H-V101 a). Sin modelo.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});
vi.mock("firebase-admin/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase-admin/firestore")>()),
  FieldValue: { delete: () => "__DELETE__", serverTimestamp: () => "TS" },
}));
vi.mock("@/lib/moddulo/project", () => ({ getProject: vi.fn() }));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { adminDb } from "@/lib/firebase-admin";
import { POST } from "./route";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { docProyectoM1, huellaDe, mapaM1 } from "@/lib/moddulo/__tests__/fixtures/m1Siembra";
import { consolidarF2, eventosDe, exploracionDe, registrarVigenteF2, revisionesDe, versionesDe } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";
import { P, borradorDe, editarExp, mapaConTexto, sembrar } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const H_BASE = huellaDe(mapaM1());
const D = borradorDe(28_000);
const MOTORES = { M2: true, M3: true };

const req = (o: Record<string, unknown> = {}) =>
  new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", ...o }) }) as never;
const pregunta = async (versionId: string) => (await POST(req({ versionId }))).json() as Promise<Record<string, any>>;
async function volver(versionId: string, extra: Record<string, unknown> = {}) {
  const q = await pregunta(versionId);
  return POST(req({ versionId, confirmarReemplazo: true, huella: q.huella, ...extra }));
}
const ids = (art: string) => versionesDe(db, P).filter((x) => x.artefacto === art).map((x) => x.id as string).sort();
const estado = () => { consolidarF2(db, P); return exploracionDe(db, P) as Record<string, any>; };

/** v1 con borrador D (generacion = huella BASE) y v2 con otro mapa. */
async function base() {
  sembrar(db, docProyectoM1({ m1: { creadoEn: "t", generacion: { huella: H_BASE, en: "t" } }, draftDVS: D, motorAprobaciones: MOTORES }));
  await registrarVigenteF2(db, P); // f2M1__000001
  editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
  await registrarVigenteF2(db, P); // f2M1__000002
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-28T10:00:00.000Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
  vi.mocked(getProject).mockImplementation(async (id: string) => {
    const d = db.snapshot()[`moddulo_projects/${id}`];
    return d ? ({ ...(d as object), id, collaborators: [{ uid: "u1", role: "owner" }] } as never) : (null as never);
  });
});
afterEach(() => vi.useRealTimers());

const ultimoEvento = () => eventosDe(db, P).at(-1) as Record<string, any>;

describe("volver varias veces a la MISMA versión (la guía, casos 1, 3 y 4)", () => {
  it("sin casilla ×2: la 2.ª vez, con el MISMO contenido, SÍ crea f2M1, revisión y evento (la tupla cambia por `aprobacion.en`)", async () => {
    await base();
    expect((await volver("f2M1__000001")).status).toBe(200);
    consolidarF2(db, P);
    const t1 = versionesDe(db, P).find((x) => x.id === "f2M1__000003")!;
    vi.setSystemTime(new Date("2026-11-28T10:05:00.000Z"));
    const r2 = await volver("f2M1__000001");
    expect(r2.status).toBe(200);
    expect((await r2.json()).versionNueva).toEqual({ n: 4 });
    consolidarF2(db, P);
    expect(ids("f2M1")).toEqual(["f2M1__000001", "f2M1__000002", "f2M1__000003", "f2M1__000004"]);
    const t2 = versionesDe(db, P).find((x) => x.id === "f2M1__000004")!;
    expect(t2.contenido).toEqual(t1.contenido); // contenido idéntico…
    expect(t2.aprobacion?.en).not.toBe(t1.aprobacion?.en); // …lo que cambia la tupla es el instante de la aprobación retirada
    expect(revisionesDe(db, P).length).toBe(4);
    expect(eventosDe(db, P).length).toBe(4);
    expect(estado().revision.n).toBe(4);
    expect(ultimoEvento().artefactos).toEqual(["f2M1"]);
    expect(ids("f2Motores")).toEqual(["f2Motores__000001"]); // el 2.º volver no tenía borrador vivo: ninguna copia nueva
  });

  it("con casilla tras un volver: crea f2M1 (n 4) y NO crea otra f2Motores (no había borrador vivo que copiar)", async () => {
    await base();
    expect((await volver("f2M1__000001")).status).toBe(200); // f2M1__3 + f2Motores__1
    consolidarF2(db, P);
    vi.setSystemTime(new Date("2026-11-28T10:05:00.000Z"));
    const q = await pregunta("f2M1__000001");
    expect(q.copiaMotores.versionId).toBe("f2Motores__000001");
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: q.huella, recuperarMotores: true, copiaId: q.copiaMotores.versionId }));
    expect(r.status).toBe(200);
    expect((await r.json())).toMatchObject({ versionNueva: { n: 4 }, motoresRecuperados: true, copiaMotores: null });
    consolidarF2(db, P);
    expect(ids("f2M1")).toEqual(["f2M1__000001", "f2M1__000002", "f2M1__000003", "f2M1__000004"]);
    expect(ids("f2Motores")).toEqual(["f2Motores__000001"]);
    expect(estado().revision.n).toBe(4);
    expect(estado().draftDVS).toEqual(D);
    expect(ultimoEvento().artefactos).toEqual(["f2M1"]);
    expect(ultimoEvento().detalle).toEqual({ teniaAprobacion: false, borradorDescartado: false, motoresAprobadosDescartados: [], reporteF2Conservado: false, motoresRecuperados: true, volvioAVersion: 1 });
  });

  it("con casilla y un borrador vivo IDÉNTICO a la última copia: f2Motores se DEDUPLICA, el evento lista solo f2M1 y dice copiaMotores:true (Caso 5 de la guía)", async () => {
    await base();
    expect((await volver("f2M1__000001")).status).toBe(200); // f2M1__3 + f2Motores__1 (copia de D)
    consolidarF2(db, P);
    // el vivo vuelve a tener EXACTAMENTE el borrador, las aprobaciones y la huella de generación de la copia 1
    editarExp(db, (e) => {
      e.draftDVS = structuredClone(D);
      e.motorAprobaciones = { ...MOTORES };
      (e.m1 as Record<string, unknown>).generacion = { huella: H_BASE, en: "t" };
    });
    vi.setSystemTime(new Date("2026-11-28T10:05:00.000Z"));
    const q = await pregunta("f2M1__000001");
    expect(q.copiaMotores.versionId).toBe("f2Motores__000001");
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: q.huella, recuperarMotores: true, copiaId: q.copiaMotores.versionId }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ versionNueva: { n: 4 }, motoresRecuperados: true });
    consolidarF2(db, P);
    expect(ids("f2Motores")).toEqual(["f2Motores__000001"]); // dedupe contra la última copia (registrar.ts: misma tupla)
    expect(ultimoEvento().artefactos).toEqual(["f2M1"]);
    expect(ultimoEvento().detalle).toMatchObject({ borradorDescartado: true, copiaMotores: true, motoresRecuperados: true });
    expect(estado().draftDVS).toEqual(D);
  });

  it("3.er volver sin casilla con el borrador restaurado (IDÉNTICO a la copia 1): f2M1 nueva, f2Motores se DEDUPLICA (H-V101 a) y el evento dice copiaMotores:true sin listarla", async () => {
    await base();
    expect((await volver("f2M1__000001")).status).toBe(200); // f2M1__3 + f2Motores__1
    consolidarF2(db, P);
    vi.setSystemTime(new Date("2026-11-28T10:05:00.000Z"));
    const q = await pregunta("f2M1__000001");
    await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: q.huella, recuperarMotores: true, copiaId: q.copiaMotores.versionId })); // f2M1__4
    consolidarF2(db, P);
    vi.setSystemTime(new Date("2026-11-28T10:10:00.000Z"));
    const r3 = await volver("f2M1__000001");
    expect(r3.status).toBe(200);
    const b = await r3.json();
    expect(b.versionNueva).toEqual({ n: 5 });
    consolidarF2(db, P);
    expect(ids("f2M1")).toEqual(["f2M1__000001", "f2M1__000002", "f2M1__000003", "f2M1__000004", "f2M1__000005"]);
    expect(ids("f2Motores")).toEqual(["f2Motores__000001"]); // dedupe: ninguna f2Motores__000002
    expect(ultimoEvento().artefactos).toEqual(["f2M1"]);
    expect(ultimoEvento().detalle).toMatchObject({ borradorDescartado: true, copiaMotores: true, motoresAprobadosDescartados: ["M2", "M3"] });
    expect(estado().revision.n).toBe(5);
    expect(estado().draftDVS).toBeUndefined();
  });
});
