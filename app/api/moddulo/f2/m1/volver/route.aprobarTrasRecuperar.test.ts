// C4c-2b — «Volver» con la casilla «Recuperar también los motores» y DESPUÉS «Aprobar análisis» (m1-approve REAL, mismo mock).
// Fija lo que la pantalla de F2 no muestra (el borrador está oculto mientras el M1 está sin aprobar): al aprobar tras
// recuperar los motores NO se descarta el borrador ni las aprobaciones, `m1.generacion.huella` se conserva y la página
// NO pide generar M2–M5 (no se llama al modelo). Sin emulador (Java 17). NINGUNA llamada al modelo.

import { beforeEach, describe, expect, it, vi } from "vitest";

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
const llamadasAlModelo = vi.hoisted(() => ({ n: 0 }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create: () => { llamadasAlModelo.n++; throw new Error("modelo"); }, stream: () => { llamadasAlModelo.n++; throw new Error("modelo"); } }; } }));
vi.mock("@/lib/ai/claude", () => ({ claude: { messages: { create: () => { llamadasAlModelo.n++; throw new Error("modelo"); }, stream: () => { llamadasAlModelo.n++; throw new Error("modelo"); } } } }));

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { adminDb } from "@/lib/firebase-admin";
import { readFileSync } from "node:fs";
import { POST } from "./route";
import { POST as APROBAR } from "../../m1-approve/route";
import { analizarM1 } from "@/lib/moddulo/m1Servidor";
import { debeGenerarTrasAprobar } from "@/lib/moddulo/pantallaM1";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { docProyectoM1, huellaDe, mapaM1 } from "@/lib/moddulo/__tests__/fixtures/m1Siembra";
import { consolidarF2, exploracionDe, registrarVigenteF2, versionesDe } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";
import { P, borradorDe, editarExp, mapaConTexto, sembrar } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const H_BASE = huellaDe(mapaM1());
const D = borradorDe(28_000);
const MOTORES = { M2: true, M3: true };

const req = (o: Record<string, unknown> = {}) =>
  new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", ...o }) }) as never;
const pregunta = async (versionId: string) => (await POST(req({ versionId }))).json() as Promise<Record<string, any>>;
async function confirmar(versionId: string, extra: Record<string, unknown> = {}, huellaDe_?: string) {
  const b = huellaDe_ ? { huella: huellaDe_ } : await pregunta(versionId);
  return POST(req({ versionId, confirmarReemplazo: true, huella: b.huella, ...extra }));
}
const estado = () => { consolidarF2(db, P); return exploracionDe(db, P) as Record<string, any>; };
const copias = () => versionesDe(db, P).filter((x) => x.artefacto === "f2Motores");

/**
 * v1 = borrador con mapa BASE (generacion = huella BASE, borrador D y motores aprobados en el vivo); v2 = mapa «v2».
 * Se vuelve a v1 UNA vez: eso guarda la copia 1 de D (m1Huella = huella BASE). Queda el vivo en BASE sin borrador.
 * Después se mueve el vivo a «v3» y se registra (v4): para volver a v1 otra vez con la casilla.
 */
async function escenarioConCopia() {
  sembrar(db, docProyectoM1({ m1: { creadoEn: "t", generacion: { huella: H_BASE, en: "t" } }, draftDVS: D, motorAprobaciones: MOTORES }));
  await registrarVigenteF2(db, P); // f2M1__000001
  editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
  await registrarVigenteF2(db, P); // f2M1__000002
  expect((await confirmar("f2M1__000001")).status).toBe(200); // → f2M1__000003 (restauracion) + f2Motores__000001
  consolidarF2(db, P);
  editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v3"); });
  await registrarVigenteF2(db, P); // f2M1__000004
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
  vi.mocked(getProject).mockImplementation(async (id: string) => {
    const d = db.snapshot()[`moddulo_projects/${id}`];
    return d ? ({ ...(d as object), id, collaborators: [{ uid: "u1", role: "owner" }] } as never) : (null as never);
  });
});


const aprobar = (huellaVista: string) =>
  APROBAR(new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", huellaVista }) }) as never);

describe("volver con la casilla de motores y luego «Aprobar análisis»", () => {
  beforeEach(() => { llamadasAlModelo.n = 0; });

  it("conserva el borrador, las aprobaciones y generacion.huella, y la página no pide generar", async () => {
    await escenarioConCopia();
    const copia = copias()[0];
    expect((await confirmar("f2M1__000001", { recuperarMotores: true, copiaId: copia.id })).status).toBe(200);

    const antes = estado();
    expect(antes.m1.generacion.huella).toBe(H_BASE);
    expect(antes.m1.aprobacion).toBeUndefined(); // volver deja el M1 sin aprobar
    expect(antes.draftDVS).toEqual(D);
    expect(antes.motorAprobaciones).toEqual(MOTORES);

    const r = await aprobar(H_BASE);
    const cuerpo = await r.json();
    expect(r.status).toBe(200);
    expect(cuerpo.motoresDescartados).toBe(false);

    const despues = estado();
    expect(despues.m1.aprobacion.huella).toBe(H_BASE);
    expect(despues.m1.generacion.huella).toBe(H_BASE); // no se pierde
    expect(despues.draftDVS).toEqual(D); // no se descarta
    expect(despues.motorAprobaciones).toEqual(MOTORES);

    // Lo que decide la página tras aprobar: motores NO «sin generar» → no se genera.
    const a = analizarM1(despues as never);
    expect(a.estado.motoresSinGenerar).toBe(false);
    expect(debeGenerarTrasAprobar({ motoresSinGenerarServidor: a.estado.motoresSinGenerar, hayBorradorLocal: true, motoresDescartados: cuerpo.motoresDescartados === true })).toBe(false);
    expect(llamadasAlModelo.n).toBe(0);
  });

  it("negativo: sin la casilla el borrador NO se recupera y aprobar SÍ pide generar (la prueba distingue ambos casos)", async () => {
    await escenarioConCopia();
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    const antes = estado();
    expect(antes.draftDVS).toBeUndefined();
    expect(antes.m1.generacion).toBeUndefined();
    const r = await aprobar(H_BASE);
    expect(r.status).toBe(200);
    const a = analizarM1(estado() as never);
    expect(a.estado.motoresSinGenerar).toBe(true);
    expect(debeGenerarTrasAprobar({ motoresSinGenerarServidor: true, hayBorradorLocal: false, motoresDescartados: false })).toBe(true);
    expect(llamadasAlModelo.n).toBe(0); // la ruta de aprobar nunca llama al modelo; lo hace la página
  });

  it("las dos rutas no importan ningún módulo del modelo", () => {
    for (const f of ["app/api/moddulo/f2/m1/volver/route.ts", "app/api/moddulo/f2/m1-approve/route.ts"]) {
      const t = readFileSync(f, "utf8");
      expect(t).not.toMatch(/@anthropic-ai\/sdk|@\/lib\/ai\//);
    }
  });
});
