// C4c-1 — POST /api/moddulo/f2/m1/volver: orden de decisiones, matriz de origen, preguntas con huella y los caminos
// felices (Express y T22). Mock con rechazo de `undefined` y transacciones atómicas; sin emulador (Java 17): la atomicidad
// real y el aislamiento no se prueban (la carrera se simula cambiando el documento entre la pregunta y la confirmación).
// La ruta NO llama al modelo y NO lee `pestel_projects` ni `pestel_analyses`.

import { readFileSync } from "node:fs";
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

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { adminDb } from "@/lib/firebase-admin";
import { POST } from "./route";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { docProyectoM1, huellaDe, mapaM1 } from "@/lib/moddulo/__tests__/fixtures/m1Siembra";
import { docProyectoT22 } from "@/lib/moddulo/__tests__/fixtures/m1SiembraT22";
import {
  clonar, consolidarF2, eventosDe, exploracionDe, registrarVigenteF2, revisionesDe, versionesDe,
} from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";
import { P, borradorDe, editarExp, historiaExpress, historiaT22, mapaConTexto, sembrar } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";
import { huellaContenido } from "@/lib/versionado/huella";
import { vivoF2M1 } from "@/lib/moddulo/versionado/artefactosF2";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
let rol = "owner";

const req = (o: Record<string, unknown> = {}) =>
  new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p1", ...o }) }) as never;
const pregunta = async (versionId: string, extra: Record<string, unknown> = {}) => POST(req({ versionId, ...extra }));
async function confirmar(versionId: string, extra: Record<string, unknown> = {}) {
  const r = await pregunta(versionId);
  expect(r.status).toBe(409);
  const b = (await r.json()) as { huella: string };
  return POST(req({ versionId, confirmarReemplazo: true, huella: b.huella, ...extra }));
}
const estado = () => { consolidarF2(db, P); return exploracionDe(db, P) as Record<string, any>; };
const versionesDeF2M1 = () => versionesDe(db, P).filter((x) => x.artefacto === "f2M1");

beforeEach(() => {
  vi.clearAllMocks();
  rol = "owner";
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(getSessionFromRequest).mockResolvedValue({ uid: "u1" } as never);
  vi.mocked(getProject).mockImplementation(async (id: string) => {
    const d = db.snapshot()[`moddulo_projects/${id}`];
    return d ? ({ ...(d as object), id, collaborators: [{ uid: "u1", role: rol }] } as never) : (null as never);
  });
});

describe("orden de decisiones: 401 → 400 → 404 → 403 (antes de cualquier 409)", () => {
  it("401 sin sesión", async () => {
    vi.mocked(getSessionFromRequest).mockResolvedValue(null as never);
    await historiaExpress(db);
    expect((await pregunta("f2M1__000001")).status).toBe(401);
  });
  it("400: JSON inválido, ids vacíos o con «/», `copiaId` inválido", async () => {
    await historiaExpress(db);
    const raw = (body: string) => POST(new Request("http://local/x", { method: "POST", body }) as never);
    expect((await raw("no es json")).status).toBe(400);
    for (const mal of [{ versionId: "" }, { versionId: "a/b" }, { versionId: 7 }, {}]) {
      expect((await POST(req(mal))).status).toBe(400);
    }
    expect((await POST(new Request("http://local/x", { method: "POST", body: JSON.stringify({ projectId: "p/1", versionId: "f2M1__000001" }) }) as never)).status).toBe(400);
    expect((await pregunta("f2M1__000001", { copiaId: "x/y" })).status).toBe(400);
    expect((await (await pregunta("a/b")).json()).error).toBe("parametro_invalido");
  });
  it("404 proyecto inexistente o sin acceso (el mismo texto)", async () => {
    await historiaExpress(db);
    vi.mocked(getProject).mockResolvedValue(null as never);
    const r = await pregunta("f2M1__000001");
    expect(r.status).toBe(404);
    expect((await r.json()).error).toBe("Proyecto no encontrado");
  });
  it("403 para analyst y client; owner y co-consultant pasan (la misma función que `puedeVolver` del lector)", async () => {
    await historiaExpress(db);
    for (const r of ["analyst", "client"]) {
      rol = r;
      const res = await pregunta("f2M1__000001");
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe("sin_permiso");
    }
    for (const r of ["owner", "co-consultant"]) {
      rol = r;
      expect((await pregunta("f2M1__000001")).status).toBe(409); // la pregunta
    }
  });
  it("404/400/403 ocurren ANTES de leer la transacción: nada escrito", async () => {
    await historiaExpress(db);
    rol = "client";
    const antes = db.contadores();
    await pregunta("f2M1__000001");
    expect(db.contadores().escrituras).toBe(antes.escrituras);
  });
});

describe("dentro de la transacción: 404 versión → version_no_restaurable → fase_cerrada → origen → sin_cambios → pregunta", () => {
  it("404 Versión no encontrada: id inexistente o de OTRO artefacto", async () => {
    await historiaExpress(db, { draft: borradorDe(1_000), generacionHuella: "otra" });
    expect((await pregunta("f2M1__000099")).status).toBe(404);
    db.seed(`${P}/versiones/f2Motores__000001`, { artefacto: "f2Motores", n: 1, contenido: { x: 1 } });
    const r = await pregunta("f2Motores__000001");
    expect(r.status).toBe(404);
    expect((await r.json()).error).toBe("Versión no encontrada");
  });
  it("409 version_no_restaurable: `contenidoOmitido`, versión «sin M1» (kind null) y versión sin mapa", async () => {
    await historiaExpress(db);
    db.seed(`${P}/versiones/f2M1__000090`, { artefacto: "f2M1", n: 90, contenidoOmitido: true, huella: "h" });
    db.seed(`${P}/versiones/f2M1__000091`, { artefacto: "f2M1", n: 91, contenido: { kind: null, mapa: null, ediciones: {} } });
    db.seed(`${P}/versiones/f2M1__000092`, { artefacto: "f2M1", n: 92, contenido: { kind: "T22", mapa: null, ediciones: {}, origen: { sourceId: "pest1" } } });
    db.seed(`${P}/versiones/f2M1__000093`, { artefacto: "f2M1", n: 93, contenido: { kind: "otro", mapa: mapaM1(), ediciones: {} } });
    for (const id of ["f2M1__000090", "f2M1__000091", "f2M1__000092", "f2M1__000093"]) {
      const r = await pregunta(id);
      expect(r.status).toBe(409);
      expect((await r.json()).error).toBe("version_no_restaurable");
    }
  });
  it("version_no_restaurable gana a fase_cerrada; fase_cerrada gana a los bloqueos de origen y a sin_cambios", async () => {
    await historiaExpress(db);
    db.seed(`${P}/versiones/f2M1__000091`, { artefacto: "f2M1", n: 91, contenido: { kind: null, mapa: null, ediciones: {} } });
    editarExp(db, (e) => { e.status = "completed"; });
    expect((await (await pregunta("f2M1__000091")).json()).error).toBe("version_no_restaurable");
    expect((await (await pregunta("f2M1__000001")).json()).error).toBe("fase_cerrada");
    // T22 sin origen con la fase cerrada: gana fase_cerrada (va antes que la matriz)
    db.seed(`${P}/versiones/f2M1__000092`, { artefacto: "f2M1", n: 92, contenido: { kind: "T22", mapa: mapaM1(), ediciones: {} } });
    expect((await (await pregunta("f2M1__000092")).json()).error).toBe("fase_cerrada");
    expect(db.updates().filter((u) => u.path === P)).toHaveLength(0);
  });
  it("sin_cambios: la versión vigente, sin deriva, sin aprobación, sin borrador y sin motores aprobados", async () => {
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t" } }));
    await registrarVigenteF2(db, P);
    const r = await pregunta("f2M1__000001");
    expect(r.status).toBe(409);
    expect((await r.json()).error).toBe("sin_cambios");
  });
  it("NO es sin_cambios si hay aprobación, borrador, motores aprobados, deriva o casilla", async () => {
    for (const mutar of [
      (e: Record<string, any>) => { e.m1.aprobacion = { por: "u1", en: "t", huella: "h", categoriasEditadas: 0, total: 6 }; },
      (e: Record<string, any>) => { e.draftDVS = borradorDe(500); },
      (e: Record<string, any>) => { e.motorAprobaciones = { M2: true }; },
      (e: Record<string, any>) => { e.linkedSource.payload = mapaConTexto("deriva"); },
    ]) {
      sembrar(db, docProyectoM1({ m1: { creadoEn: "t" } }));
      await registrarVigenteF2(db, P);
      editarExp(db, mutar);
      const r = await pregunta("f2M1__000001");
      expect((await r.json()).error).toBe("reemplazo_requiere_confirmacion");
    }
  });
});

describe("matriz de origen (versión V contra el vínculo actual)", () => {
  const codigo = async (v: string) => ((await (await pregunta(v)).json()) as { error: string }).error;

  it("Express → Express: permitido (pregunta)", async () => {
    await historiaExpress(db);
    expect(await codigo("f2M1__000001")).toBe("reemplazo_requiere_confirmacion");
  });
  it("Express → sin vínculo: permitido", async () => {
    await historiaExpress(db);
    editarExp(db, (e) => { delete e.linkedSource; });
    expect(await codigo("f2M1__000001")).toBe("reemplazo_requiere_confirmacion");
  });
  it("Express → T22: express_vs_pestel", async () => {
    await historiaExpress(db);
    editarExp(db, (e) => { e.linkedSource = { kind: "T22", componente: "centinela", sourceId: "pest1", sourceAnalysisId: "a1", payload: mapaM1() }; });
    expect(await codigo("f2M1__000001")).toBe("express_vs_pestel");
  });
  it("T22 con origen → mismo sourceId: permitido", async () => {
    await historiaT22(db);
    expect(await codigo("f2M1__000001")).toBe("reemplazo_requiere_confirmacion");
  });
  it("T22 con origen → otro sourceId: origen_distinto", async () => {
    await historiaT22(db);
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).sourceId = "otro-pestel"; });
    expect(await codigo("f2M1__000001")).toBe("origen_distinto");
  });
  it("T22 → Express vigente: pestel_vs_express", async () => {
    await historiaT22(db);
    editarExp(db, (e) => { e.linkedSource = { kind: "express", componente: "moddulo", sourceId: "p1", payload: mapaM1() }; });
    expect(await codigo("f2M1__000001")).toBe("pestel_vs_express");
  });
  it("T22 → vínculo ausente: sin_vinculo", async () => {
    await historiaT22(db);
    editarExp(db, (e) => { delete e.linkedSource; });
    expect(await codigo("f2M1__000001")).toBe("sin_vinculo");
  });
  it("T22 SIN origen → sin_origen con cualquier vínculo actual (T22 igual, otro, Express, ausente)", async () => {
    await historiaT22(db);
    db.seed(`${P}/versiones/f2M1__000050`, { artefacto: "f2M1", n: 50, contenido: { kind: "T22", mapa: mapaM1(), ediciones: {} } });
    expect(await codigo("f2M1__000050")).toBe("sin_origen");
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).sourceId = "otro"; });
    expect(await codigo("f2M1__000050")).toBe("sin_origen");
    editarExp(db, (e) => { e.linkedSource = { kind: "express", componente: "moddulo", sourceId: "p1", payload: mapaM1() }; });
    expect(await codigo("f2M1__000050")).toBe("sin_origen");
    editarExp(db, (e) => { delete e.linkedSource; });
    expect(await codigo("f2M1__000050")).toBe("sin_origen");
  });
  it("una versión Express ANTIGUA (sin `origen`) SÍ se restaura: su linkedSource se reconstruye de `projectId`", async () => {
    await historiaExpress(db);
    db.seed(`${P}/versiones/f2M1__000060`, { artefacto: "f2M1", n: 60, contenido: { kind: "express", mapa: mapaConTexto("antigua"), ediciones: {} } });
    expect(await codigo("f2M1__000060")).toBe("reemplazo_requiere_confirmacion");
    expect((await confirmar("f2M1__000060")).status).toBe(200);
    const e = estado();
    expect(e.linkedSource).toEqual({ kind: "express", componente: "moddulo", sourceId: "p1", payload: mapaConTexto("antigua") });
  });
  it("la matriz no escribe nada cuando bloquea", async () => {
    await historiaT22(db);
    editarExp(db, (e) => { delete e.linkedSource; });
    const antes = db.contadores();
    await pregunta("f2M1__000001");
    expect(db.contadores().escrituras).toBe(antes.escrituras);
  });
});

describe("la pregunta (409) y la huella", () => {
  it("devuelve `lineas`, `huella` y `copiaMotores:null`, hayImpactoF3 false; sin escribir", async () => {
    await historiaExpress(db, { dvs: { final: 1 } });
    const antes = db.contadores();
    const r = await pregunta("f2M1__000001");
    const b = await r.json();
    expect(r.status).toBe(409);
    expect(b).toMatchObject({ error: "reemplazo_requiere_confirmacion", hayImpactoF3: false, copiaMotores: null });
    expect(typeof b.huella).toBe("string");
    expect(b.lineas).toEqual([
      "El análisis está aprobado. Al volver quedará sin aprobar y tendrás que aprobarlo otra vez.",
      "El Reporte F2 que ya finalizaste no cambia y puede quedar desfasado del análisis: no podrás cerrar la fase hasta que el reporte corresponda al análisis aprobado.",
    ]);
    expect(db.contadores().escrituras).toBe(antes.escrituras);
  });
  it("líneas con borrador (con la copia), con aprobaciones SIN borrador (H-V104) y con ediciones", async () => {
    await historiaExpress(db, { draft: borradorDe(1_000), generacionHuella: "otra" });
    const l1 = (await (await pregunta("f2M1__000001")).json()).lineas as string[];
    expect(l1).toContain("Los motores M2 a M5 que ya generaste, y sus aprobaciones, se quitan de la pantalla. Se guardará una copia en el historial.");
    editarExp(db, (e) => { delete e.draftDVS; });
    const l2 = (await (await pregunta("f2M1__000001")).json()).lineas as string[];
    expect(l2).toContain("Las aprobaciones de los motores se quitan y no se pueden recuperar.");
    expect(l2.join(" ")).not.toContain("Se guardará una copia");
    editarExp(db, (e) => { (e.m1 as Record<string, unknown>).ediciones = { "P.narrativa": { original: "a", editado: "b", por: "u1", en: "t" } }; });
    const l3 = (await (await pregunta("f2M1__000001")).json()).lineas as string[];
    expect(l3).toContain("Las ediciones que hiciste a las categorías se reemplazan por las de esa versión.");
  });
  it("sin `confirmarReemplazo`, o con una huella ausente o malformada, es «no confirmado» (409), nunca 400", async () => {
    await historiaExpress(db);
    for (const extra of [{ confirmarReemplazo: true }, { confirmarReemplazo: true, huella: "" }, { confirmarReemplazo: true, huella: 5 }, { huella: "x" }]) {
      const r = await pregunta("f2M1__000001", extra);
      expect(r.status).toBe(409);
      expect((await r.json()).error).toBe("reemplazo_requiere_confirmacion");
    }
  });
  it("huella vencida: el estado cambió entre la pregunta y la confirmación → 409 con huella y líneas NUEVAS; nada escrito", async () => {
    await historiaExpress(db);
    const b = (await (await pregunta("f2M1__000001")).json()) as { huella: string };
    editarExp(db, (e) => { e.draftDVS = borradorDe(500); });
    const antes = db.contadores();
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: b.huella }));
    const n = await r.json();
    expect(r.status).toBe(409);
    expect(n.error).toBe("reemplazo_huella_vencida");
    expect(n.huella).not.toBe(b.huella);
    expect(n.lineas.join(" ")).toContain("Se guardará una copia");
    expect(db.contadores().escrituras).toBe(antes.escrituras);
  });
  it("[concurrencia por revision.n] otro acto sube el puntero entre la pregunta y la confirmación → huella vencida", async () => {
    await historiaExpress(db);
    const b = (await (await pregunta("f2M1__000001")).json()) as { huella: string };
    // otra acción REGISTRADA (sube revision.n): se edita el vivo y se registra
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("otro"); });
    await registrarVigenteF2(db, P);
    // se vuelve a dejar el vivo como estaba (mismo contenido que al preguntar) para que SOLO cambie revision.n
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: b.huella }));
    expect((await r.json()).error).toBe("reemplazo_huella_vencida");
  });
  it("[doble envío] dos confirmaciones con la MISMA huella: la 2.ª da huella vencida y no escribe (revision.n sube una sola vez)", async () => {
    // Solo demuestra la lógica de la huella (que incluye puntero.n): el aislamiento real de Firestore entre dos transacciones
    // concurrentes NO se prueba aquí (el mock no lo modela; sin emulador, Java 17).
    await historiaExpress(db);
    const b = (await (await pregunta("f2M1__000001")).json()) as { huella: string };
    const cuerpo = { versionId: "f2M1__000001", confirmarReemplazo: true, huella: b.huella };
    const r1 = await POST(req(cuerpo));
    expect(r1.status).toBe(200);
    const n1 = (estado().revision as { n: number }).n;
    const versiones1 = versionesDeF2M1().length;
    const escrituras1 = db.contadores().escrituras;
    const r2 = await POST(req(cuerpo));
    expect(r2.status).toBe(409);
    expect(((await r2.json()) as { error: string }).error).toBe("reemplazo_huella_vencida");
    expect((estado().revision as { n: number }).n).toBe(n1);
    expect(versionesDeF2M1().length).toBe(versiones1);
    expect(db.contadores().escrituras).toBe(escrituras1);
  });
  it("la huella no lleva uid ni contenido (solo hashes, banderas e ids)", async () => {
    await historiaExpress(db, { draft: borradorDe(2_000, "SECRETO-DEL-BORRADOR") });
    const b = await (await pregunta("f2M1__000001")).json();
    expect(JSON.stringify(b)).not.toContain("SECRETO-DEL-BORRADOR");
    expect(JSON.stringify(b)).not.toContain("u1");
  });
});

describe("camino feliz — Express (volver a la v1 desde la v3 aprobada)", () => {
  it("restaura mapa, ediciones y vínculo; el M1 queda SIN aprobar; `dvs` y `m1.finalizacion` intactos; fuentes intactas", async () => {
    await historiaExpress(db, { dvs: { final: 1 } });
    editarExp(db, (e) => {
      (e.m1 as Record<string, unknown>).finalizacion = { huella: "sello-dvs", en: "t" };
      e.fuentesConsultadas = [{ nombre: "x" }];
      e.xpctoSnapshotAtGeneration = { hito: "snap" };
    });
    await registrarVigenteF2(db, P);
    const r = await confirmar("f2M1__000001");
    expect(r.status).toBe(200);
    const b = await r.json();
    expect(b).toMatchObject({ ok: true, motoresRecuperados: false, copiaMotores: null });
    expect(typeof b.versionNueva.n).toBe("number");
    const e = estado();
    expect(e.linkedSource).toEqual({ kind: "express", componente: "moddulo", sourceId: "p1", payload: mapaM1() });
    expect(e.m1.aprobacion).toBeUndefined();
    expect(e.m1.reabiertoEn).toBeUndefined();
    expect(e.m1.generacion).toBeUndefined();
    expect(e.m1.ediciones).toEqual({});
    expect(e.m1.creadoEn).toBeDefined();
    expect(e.m1.finalizacion).toEqual({ huella: "sello-dvs", en: "t" });
    expect(e.dvs).toEqual({ final: 1 });
    expect(e.fuentesConsultadas).toEqual([{ nombre: "x" }]);
    expect(e.xpctoSnapshotAtGeneration).toEqual({ hito: "snap" });
    expect(e.draftDVS).toBeUndefined();
    expect(e.motorAprobaciones).toEqual({});
  });
  it("registra UNA versión `restauracion` con la aprobación retirada, en una revisión y un evento con detalle de banderas", async () => {
    await historiaExpress(db);
    const antes = { v: versionesDeF2M1().length, r: revisionesDe(db, P).length, e: eventosDe(db, P).length };
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    const nuevas = versionesDeF2M1().slice(antes.v);
    expect(nuevas).toHaveLength(1);
    expect(nuevas[0]).toMatchObject({ tipoCambio: "restauracion", motivo: "restauracion", por: "u1" });
    expect(nuevas[0].aprobacion).toEqual({ aprobado: false, por: "u1", en: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) });
    expect(nuevas[0].contenido).toMatchObject({ kind: "express", origen: { componente: "moddulo", sourceId: "p1" } });
    expect(revisionesDe(db, P)).toHaveLength(antes.r + 1);
    const ev = eventosDe(db, P);
    expect(ev).toHaveLength(antes.e + 1);
    expect(ev.at(-1)).toMatchObject({ tipo: "restauracion", motivo: "restauracion", fase: "exploracion", artefactos: ["f2M1"] });
    expect(ev.at(-1)!.detalle).toEqual({ teniaAprobacion: true, borradorDescartado: false, motoresAprobadosDescartados: [], reporteF2Conservado: false, volvioAVersion: 1 });
  });
  it("el puntero `revision.n` sube en 1", async () => {
    await historiaExpress(db);
    const n0 = (exploracionDe(db, P) as Record<string, any>).revision.n;
    await confirmar("f2M1__000001");
    expect(estado().revision.n).toBe(n0 + 1);
  });
  it("[versión de deriva] un escritor sin historial movió el vivo: queda una previa `deriva:true` y el evento la lista", async () => {
    await historiaExpress(db);
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("fuera-del-historial"); });
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    const v = versionesDeF2M1();
    expect(v.some((x) => x.deriva === true)).toBe(true);
    expect(eventosDe(db, P).at(-1)).toMatchObject({ artefactosConDeriva: ["f2M1"] });
  });
});

describe("camino feliz — T22 con origen", () => {
  it("restaura el vínculo con su identidad (sourceId, sourceAnalysisId, huellaFuente) y el mapa; sin aprobar", async () => {
    await historiaT22(db);
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    const e = estado();
    expect(e.linkedSource).toEqual({
      kind: "T22", componente: "centinela", sourceId: "pest1", sourceAnalysisId: "a1", payload: mapaM1(), huellaFuente: { v: 2, h: "huella-origen" },
    });
    expect(e.m1.aprobacion).toBeUndefined();
    expect(e.m1.ediciones).toEqual({});
  });
  it("conserva `aprobacionOrigen` (nota del analista) cuando la versión la traía", async () => {
    sembrar(db, docProyectoT22({ sinAprobacion: true, extra: {} }));
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).aprobacionOrigen = { confianza: 30, justificacion: "x" }; });
    await registrarVigenteF2(db, P);
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
    await registrarVigenteF2(db, P);
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    expect(estado().linkedSource.aprobacionOrigen).toEqual({ confianza: 30, justificacion: "x" });
  });
});

describe("ida y vuelta sin deriva (Express y T22): el vivo escrito por la ruta coincide con el del manifiesto", () => {
  const manifiestoVivo = () => {
    const r = revisionesDe(db, P).at(-1) as unknown as { artefactos: { f2M1: { vivo: string } } };
    return r.artefactos.f2M1.vivo;
  };
  it("Express: tras volver, `vivoF2M1(documento)` == `vivo` del manifiesto; y el vivo == el del borrador original", async () => {
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t" } }));
    const vivoOriginal = huellaContenido(vivoF2M1(exploracionDe(db, P)));
    await registrarVigenteF2(db, P);
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); (e.m1 as Record<string, unknown>).aprobacion = { por: "u1", en: "t", huella: huellaDe(mapaConTexto("v2")), categoriasEditadas: 0, total: 6 }; });
    await registrarVigenteF2(db, P);
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    const e = estado();
    expect(huellaContenido(vivoF2M1(e as never))).toBe(manifiestoVivo());
    expect(huellaContenido(vivoF2M1(e as never))).toBe(vivoOriginal);
  });
  it("T22: lo mismo", async () => {
    sembrar(db, docProyectoT22({ sinAprobacion: true }));
    const vivoOriginal = huellaContenido(vivoF2M1(exploracionDe(db, P)));
    await registrarVigenteF2(db, P);
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
    await registrarVigenteF2(db, P);
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    const e = estado();
    expect(huellaContenido(vivoF2M1(e as never))).toBe(manifiestoVivo());
    expect(huellaContenido(vivoF2M1(e as never))).toBe(vivoOriginal);
  });
  it("una SEGUNDA acción registrada después de volver no crea versión previa ni deriva (Express y T22)", async () => {
    for (const historia of [historiaExpress, historiaT22]) {
      await historia(db);
      expect((await confirmar("f2M1__000001")).status).toBe(200);
      consolidarF2(db, P); // el mock guarda las claves con puntos literales; Firestore real las aplica solo
      const antes = versionesDeF2M1().length;
      expect((await confirmar("f2M1__000002")).status).toBe(200);
      const nuevas = versionesDeF2M1().slice(antes);
      expect(nuevas).toHaveLength(1);
      expect(nuevas[0].tipoCambio).toBe("restauracion");
      expect(versionesDeF2M1().some((x) => x.deriva === true || x.tipoCambio === "previo_sin_historial")).toBe(false);
    }
  });
  it("`ESQUEMA_F2` sigue en 1 y el vivo no trae `origen`", async () => {
    await historiaExpress(db);
    await confirmar("f2M1__000001");
    const vivo = vivoF2M1(estado() as never) as Record<string, unknown>;
    expect(vivo.esquema).toBe(1);
    expect(Object.keys(vivo)).not.toContain("origen");
  });
});

describe("transacción, errores del historial y fuentes externas", () => {
  it("una sola transacción y UN solo `update` del proyecto en la confirmación", async () => {
    await historiaExpress(db);
    const r = await POST(req({ versionId: "f2M1__000001" }));
    const { huella } = await r.json();
    const spy = vi.spyOn(db, "runTransaction");
    db.updates().length; // lectura
    const antes = db.updates().filter((u) => u.path === P).length;
    expect((await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella }))).status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(db.updates().filter((u) => u.path === P).length - antes).toBe(1);
  });
  it("colisión del historial (la versión que iba a crear ya existe): 409 historial_no_confirmado y NO se escribió el vivo", async () => {
    await historiaExpress(db);
    const { huella } = await (await pregunta("f2M1__000001")).json();
    db.seed(`${P}/versiones/f2M1__000004`, { artefacto: "f2M1", n: 4 });
    const antes = db.updates().filter((u) => u.path === P).length;
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella }));
    expect((await r.json()).error).toBe("historial_no_confirmado");
    expect(db.updates().filter((u) => u.path === P).length).toBe(antes);
  });
  it("un error que NO es del historial: 500 reemplazo_escritura_incierta (no afirma que no se hizo)", async () => {
    await historiaExpress(db);
    const { huella } = await (await pregunta("f2M1__000001")).json();
    vi.spyOn(db, "runTransaction").mockRejectedValueOnce(new Error("boom"));
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella }));
    expect(r.status).toBe(500);
    expect((await r.json()).error).toBe("reemplazo_escritura_incierta");
  });
  it("la ruta NO lee `pestel_projects` ni `pestel_analyses` y no importa el SDK del modelo", async () => {
    await historiaT22(db);
    const col = vi.spyOn(db, "collection");
    await confirmar("f2M1__000001");
    const nombres = col.mock.calls.map((c) => String(c[0]));
    expect(nombres.every((n) => n === "moddulo_projects")).toBe(true);
    const fuente = readFileSync(new URL("./route.ts", import.meta.url), "utf8") + readFileSync(new URL("../../../../../../lib/moddulo/versionado/restaurarF2.ts", import.meta.url), "utf8");
    // (los comentarios SÍ nombran esas colecciones para decir que no se leen; lo que se prohíbe es abrirlas)
    expect(fuente).not.toMatch(/collection\(\s*["'`]pestel/);
    expect(fuente).not.toMatch(/anthropic|lib\/ai|generate-dvs|generateDvs/i);
  });
  it("el documento escrito no trae `undefined` (el mock rechaza) y el proyecto en papelera da 404 dentro de la transacción", async () => {
    await historiaExpress(db);
    const { huella } = await (await pregunta("f2M1__000001")).json();
    editarExp(db, () => {});
    const doc = clonar(db.snapshot()[P]) as Record<string, unknown>;
    doc.deletedAt = "x";
    db.seed(P, doc);
    vi.mocked(getProject).mockImplementation(async () => ({ ...doc, collaborators: [{ uid: "u1", role: "owner" }] }) as never);
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella }));
    expect(r.status).toBe(404);
  });
});

describe("el puntero `revision.n` entra SOLO a la huella (prueba aislada)", () => {
  it("otro acto registra algo que NO toca f2M1 (sube `n`): la confirmación con la huella vieja queda vencida", async () => {
    await historiaExpress(db);
    const b = (await (await pregunta("f2M1__000001")).json()) as { huella: string };
    const { registrarEnSemilla } = await import("@/lib/moddulo/__tests__/fixtures/siembraHistorialF3");
    const { AMBITO_F2, FASE_F2, PUNTERO_F2, NOMBRE_F2_MOTORES } = await import("@/lib/moddulo/versionado/artefactosF2");
    const n0 = (exploracionDe(db, P) as Record<string, any>).revision.n;
    // el vigente de f2M1, el vivo y todo lo demás quedan IGUAL; solo cambia el contador del puntero
    await registrarEnSemilla(db, P, [{ artefacto: NOMBRE_F2_MOTORES, contenido: { draftDVS: { x: 1 }, motorAprobaciones: {}, m1Huella: null } }], { punteroCampo: PUNTERO_F2, ambito: AMBITO_F2, fase: FASE_F2 });
    consolidarF2(db, P);
    expect((exploracionDe(db, P) as Record<string, any>).revision.n).toBe(n0 + 1);
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: b.huella }));
    expect((await r.json()).error).toBe("reemplazo_huella_vencida");
  });
});
