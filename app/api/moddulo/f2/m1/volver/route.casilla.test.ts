// C4c-1 — «Volver» de F2: la casilla «Recuperar también los motores», la copia del borrador que se reemplaza, los tamaños
// (base ≈ 28 KB y límite > 900 000 bytes), la fecha del éxito y el costo en lecturas/escrituras. La consulta de copias es
// por `artefacto == "f2Motores"` (sin índice sobre `contenido`): el mock la valida solo como igualdad de primer nivel; la
// guía la ejercita contra Firestore REAL. Sin emulador (Java 17). NINGUNA llamada al modelo.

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

import { Timestamp } from "firebase-admin/firestore";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { getProject } from "@/lib/moddulo/project";
import { adminDb } from "@/lib/firebase-admin";
import { POST } from "./route";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { docProyectoM1, huellaDe, mapaM1 } from "@/lib/moddulo/__tests__/fixtures/m1Siembra";
import { clonar, consolidarF2, eventosDe, exploracionDe, registrarVigenteF2, versionesDe } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";
import { P, borradorDe, editarExp, mapaConTexto, sembrar } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";
import { estimarBytes } from "@/lib/versionado/tamano";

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
const quitarDoc = (ruta: string) => {
  const s = { ...db.snapshot() } as Record<string, unknown>;
  delete s[ruta];
  db.reset(s);
  db.rechazarUndefined(true);
  db.atomico(true);
};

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

describe("la copia del borrador que SE REEMPLAZA (caso base ≈ 28 KB)", () => {
  it("volver con borrador guarda f2Motores {draftDVS, motorAprobaciones, m1Huella} en la misma revisión; el vivo se queda sin borrador", async () => {
    await escenarioConCopia();
    const [c] = copias();
    expect(c.id).toBe("f2Motores__000001");
    expect(c.contenido).toEqual({ draftDVS: D, motorAprobaciones: MOTORES, m1Huella: H_BASE });
    expect(c).not.toHaveProperty("aprobacion");
    expect(c).toMatchObject({ tipoCambio: "restauracion", motivo: "restauracion" });
    expect(estimarBytes(c.contenido)).toBeGreaterThan(27_500);
    const ev = eventosDe(db, P).find((x) => (x.artefactos as string[]).includes("f2Motores"))!;
    expect(ev.artefactos).toEqual(["f2M1", "f2Motores"]);
    expect(ev.detalle).toEqual({
      teniaAprobacion: false, borradorDescartado: true, motoresAprobadosDescartados: ["M2", "M3"], reporteF2Conservado: false, copiaMotores: true,
      volvioAVersion: 1,
    });
    const e = estado();
    expect(e.draftDVS).toBeUndefined();
    expect(e.motorAprobaciones).toEqual({});
    expect(e.m1.generacion).toBeUndefined();
  });
  it("la copia sale del documento de la TRANSACCIÓN: un `getProject` con otro borrador no llega a la copia", async () => {
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t" }, draftDVS: D, motorAprobaciones: MOTORES }));
    await registrarVigenteF2(db, P);
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
    await registrarVigenteF2(db, P);
    vi.mocked(getProject).mockResolvedValue({ ...clonar(docProyectoM1({ draftDVS: borradorDe(500, "BORRADOR-VIEJO") })), collaborators: [{ uid: "u1", role: "owner" }] } as never);
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    const texto = JSON.stringify(copias());
    expect(texto).toContain("TEXTO-DEL-BORRADOR-SECRETO");
    expect(texto).not.toContain("BORRADOR-VIEJO");
  });
  it("motorAprobaciones SIN borrador (H-V104): se borran, NO se guarda copia y el evento no trae `copiaMotores`", async () => {
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t" }, motorAprobaciones: { M2: true } }));
    await registrarVigenteF2(db, P);
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
    await registrarVigenteF2(db, P);
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    expect(copias()).toHaveLength(0);
    const ev = eventosDe(db, P).at(-1)!;
    expect(ev.detalle).toEqual({ teniaAprobacion: false, borradorDescartado: false, motoresAprobadosDescartados: ["M2"], reporteF2Conservado: false, volvioAVersion: 1 });
    expect(estado().motorAprobaciones).toEqual({});
  });
  it("sin borrador ni aprobaciones: no hay copia y la respuesta trae `copiaMotores:null`", async () => {
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t" } }));
    await registrarVigenteF2(db, P);
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
    await registrarVigenteF2(db, P);
    const r = await confirmar("f2M1__000001");
    expect((await r.json()).copiaMotores).toBeNull();
    expect(copias()).toHaveLength(0);
  });
});

describe("caso límite: borrador de ~900 000 bytes → la copia sale `contenidoOmitido` y el acto NO falla", () => {
  it("200; el vivo vuelve; la copia no trae contenido; evento `copiaMotores:false`; respuesta sin copia", async () => {
    const grande = borradorDe(900_500);
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t" }, draftDVS: grande, motorAprobaciones: MOTORES }));
    await registrarVigenteF2(db, P);
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
    await registrarVigenteF2(db, P);
    const r = await confirmar("f2M1__000001");
    expect(r.status).toBe(200);
    expect((await r.json()).copiaMotores).toBeNull();
    const [c] = copias();
    expect(c).toMatchObject({ contenidoOmitido: true });
    expect(c).not.toHaveProperty("contenido");
    expect(eventosDe(db, P).at(-1)!.detalle).toMatchObject({ borradorDescartado: true, copiaMotores: false });
    expect(estado().draftDVS).toBeUndefined();
  });
  it("una copia `contenidoOmitido` NUNCA se ofrece (aunque su huella coincidiera)", async () => {
    await escenarioConCopia();
    db.seed(`${P}/versiones/f2Motores__000009`, { artefacto: "f2Motores", n: 9, contenidoOmitido: true, huella: "h" });
    const b = await pregunta("f2M1__000001");
    expect(b.copiaMotores.versionId).toBe("f2Motores__000001");
  });
});

describe("la casilla «Recuperar también los motores»", () => {
  it("la pregunta ofrece la copia MÁS RECIENTE con la misma huella del mapa de V y la huella incluye `copiaId`", async () => {
    await escenarioConCopia();
    const sin = await pregunta("f2M1__000002"); // otra versión: ninguna copia coincide
    expect(sin.copiaMotores).toBeNull();
    const b1 = await pregunta("f2M1__000001");
    expect(b1.copiaMotores).toMatchObject({ versionId: "f2Motores__000001" });
    // una copia MÁS NUEVA con la misma huella: la oferta cambia y la huella también
    db.seed(`${P}/versiones/f2Motores__000002`, { artefacto: "f2Motores", n: 2, en: Timestamp.fromDate(new Date("2026-11-20T10:00:00.000Z")), contenido: { draftDVS: borradorDe(300, "NUEVA"), motorAprobaciones: {}, m1Huella: H_BASE } });
    const b2 = await pregunta("f2M1__000001");
    expect(b2.copiaMotores).toEqual({ versionId: "f2Motores__000002", en: "2026-11-20T10:00:00.000Z" });
    expect(b2.huella).not.toBe(b1.huella);
  });
  it("con la casilla: restaura borrador, aprobaciones y `m1.generacion`; el M1 sigue SIN aprobar; la respuesta lo dice", async () => {
    await escenarioConCopia();
    const q = await pregunta("f2M1__000001");
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: q.huella, recuperarMotores: true, copiaId: q.copiaMotores.versionId }));
    expect(r.status).toBe(200);
    const b = await r.json();
    expect(b).toMatchObject({ ok: true, motoresRecuperados: true, copiaMotores: null });
    const e = estado();
    expect(e.draftDVS).toEqual(D);
    expect(e.motorAprobaciones).toEqual(MOTORES);
    expect(e.m1.generacion.huella).toBe(H_BASE);
    expect(e.m1.aprobacion).toBeUndefined();
    expect(eventosDe(db, P).at(-1)!.detalle).toMatchObject({ motoresRecuperados: true });
  });
  it("SIN marcar la casilla NO se restauran los motores aunque haya copia", async () => {
    await escenarioConCopia();
    expect((await confirmar("f2M1__000001")).status).toBe(200);
    const e = estado();
    expect(e.draftDVS).toBeUndefined();
    expect(e.motorAprobaciones).toEqual({});
  });
  it("casilla marcada SIN candidata y sin `copiaId` → 409 copia_no_disponible (nada escrito)", async () => {
    await escenarioConCopia();
    const antes = db.contadores();
    const r = await confirmar("f2M1__000002", { recuperarMotores: true });
    expect(r.status).toBe(409);
    expect((await r.json()).error).toBe("copia_no_disponible");
    expect(db.contadores().escrituras).toBe(antes.escrituras);
  });
  it("`copiaId` que no es la candidata → reemplazo_huella_vencida (y no se restaura nada)", async () => {
    await escenarioConCopia();
    const q = await pregunta("f2M1__000001");
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: q.huella, recuperarMotores: true, copiaId: "f2Motores__000777" }));
    expect((await r.json()).error).toBe("reemplazo_huella_vencida");
    expect(estado().draftDVS).toBeUndefined();
  });
  it("la copia se PODA entre la pregunta y la confirmación → huella vencida; si queda OTRA copia vieja, NUNCA se restaura esa", async () => {
    await escenarioConCopia();
    db.seed(`${P}/versiones/f2Motores__000002`, { artefacto: "f2Motores", n: 2, contenido: { draftDVS: borradorDe(300, "OTRA-VIEJA"), motorAprobaciones: {}, m1Huella: H_BASE } });
    // `escenarioConCopia` dejó n=1; la 2 es más reciente → es la ofrecida
    const q = await pregunta("f2M1__000001");
    expect(q.copiaMotores.versionId).toBe("f2Motores__000002");
    quitarDoc(`${P}/versiones/f2Motores__000002`); // la poda la borra
    const antes = db.contadores();
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: q.huella, recuperarMotores: true, copiaId: q.copiaMotores.versionId }));
    expect(r.status).toBe(409);
    expect((await r.json()).error).toBe("reemplazo_huella_vencida");
    expect(db.contadores().escrituras).toBe(antes.escrituras);
    expect(JSON.stringify(exploracionDe(db, P))).not.toContain("OTRA-VIEJA");
  });
  it("la podada y sin ninguna otra candidata: tampoco se restaura (huella vencida)", async () => {
    await escenarioConCopia();
    const q = await pregunta("f2M1__000001");
    quitarDoc(`${P}/versiones/f2Motores__000001`);
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: q.huella, recuperarMotores: true, copiaId: q.copiaMotores.versionId }));
    expect((await r.json()).error).toBe("reemplazo_huella_vencida");
  });
  it("la emparejadora usa la huella del mapa de V RECALCULADA: un mapa que difiere en un carácter no coincide", async () => {
    await escenarioConCopia();
    db.seed(`${P}/versiones/f2M1__000070`, { artefacto: "f2M1", n: 70, contenido: { kind: "express", mapa: mapaConTexto("IA P "), ediciones: {} } });
    expect((await pregunta("f2M1__000070")).copiaMotores).toBeNull();
  });
  it("volver con casilla Y borrador vivo: se guarda la copia de lo que se REEMPLAZA y se restaura la candidata", async () => {
    await escenarioConCopia();
    editarExp(db, (e) => { e.draftDVS = borradorDe(800, "BORRADOR-ACTUAL"); e.motorAprobaciones = { M4: true }; (e.m1 as Record<string, unknown>).generacion = { huella: "otra-huella", en: "t" }; });
    const q = await pregunta("f2M1__000001");
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: q.huella, recuperarMotores: true, copiaId: q.copiaMotores.versionId }));
    expect(r.status).toBe(200);
    const nuevas = copias().filter((c) => c.id !== "f2Motores__000001");
    expect(nuevas).toHaveLength(1);
    expect(JSON.stringify(nuevas[0].contenido)).toContain("BORRADOR-ACTUAL");
    expect(JSON.stringify(nuevas[0].contenido)).toContain("otra-huella");
    expect(estado().draftDVS).toEqual(D);
  });
});

describe("la fecha del éxito (`copiaMotores.paraFecha`, ISO; el cliente la formatea)", () => {
  async function conVigenteFechado(en: unknown, generacion: string) {
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t", generacion: { huella: generacion, en: "t" } }, draftDVS: D, motorAprobaciones: MOTORES }));
    await registrarVigenteF2(db, P); // f2M1__000001: mapa BASE
    const v = clonar(db.snapshot()[`${P}/versiones/f2M1__000001`]) as Record<string, unknown>;
    db.seed(`${P}/versiones/f2M1__000001`, { ...v, en });
    editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
    await registrarVigenteF2(db, P);
    // el vivo vuelve al mapa BASE sin registrar (para que la vigente sea la v2) NO: se vuelve a v2 → hay que volver a v1
  }
  it("la versión vigente es la del mapa del borrador reemplazado y tiene fecha → ISO", async () => {
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t", generacion: { huella: H_BASE, en: "t" } }, draftDVS: D, motorAprobaciones: MOTORES }));
    await registrarVigenteF2(db, P); // vigente = f2M1__000001 (mapa BASE) con el vivo igual
    const v = clonar(db.snapshot()[`${P}/versiones/f2M1__000001`]) as Record<string, unknown>;
    db.seed(`${P}/versiones/f2M1__000001`, { ...v, en: Timestamp.fromDate(new Date("2026-11-01T09:30:00.000Z")) });
    // otra versión a la que volver (la elegida): sembrada, con otro mapa
    db.seed(`${P}/versiones/f2M1__000050`, { artefacto: "f2M1", n: 50, contenido: { kind: "express", mapa: mapaConTexto("otra"), ediciones: {} } });
    const r = await confirmar("f2M1__000050");
    expect(r.status).toBe(200);
    expect((await r.json()).copiaMotores).toEqual({ paraFecha: "2026-11-01T09:30:00.000Z" });
  });
  it("con deriva (el mapa vigente ≠ el del borrador): paraFecha null — el texto sale sin fecha", async () => {
    await conVigenteFechado(Timestamp.fromDate(new Date("2026-11-01T09:30:00.000Z")), "huella-de-otro-mapa");
    const r = await confirmar("f2M1__000001");
    expect(r.status).toBe(200);
    expect((await r.json()).copiaMotores).toEqual({ paraFecha: null });
  });
  it("sin historial previo: paraFecha null (no hay versión vigente de dónde sacarla)", async () => {
    sembrar(db, docProyectoM1({ m1: { creadoEn: "t", generacion: { huella: H_BASE, en: "t" } }, draftDVS: D, motorAprobaciones: MOTORES }));
    db.seed(`${P}/versiones/f2M1__000050`, { artefacto: "f2M1", n: 50, contenido: { kind: "express", mapa: mapaConTexto("otra"), ediciones: {} } });
    const r = await confirmar("f2M1__000050");
    expect(r.status).toBe(200);
    expect((await r.json()).copiaMotores).toEqual({ paraFecha: null });
  });
  it("la respuesta nunca trae fechas ya formateadas (solo ISO o null)", async () => {
    await conVigenteFechado(Timestamp.fromDate(new Date("2026-11-01T09:30:00.000Z")), H_BASE);
    const r = await confirmar("f2M1__000001");
    const b = await r.json();
    const f = b.copiaMotores?.paraFecha;
    expect(f === null || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(f)).toBe(true);
  });
});

describe("costo en lecturas/escrituras (contadores del mock; `getProject` mockeado no cuenta su +1 L/+1 E de H-V23)", () => {
  async function medir(preparar: () => Promise<void>) {
    await preparar();
    const a = db.contadores();
    const q = await pregunta("f2M1__000001");
    const b = db.contadores();
    const r = await POST(req({ versionId: "f2M1__000001", confirmarReemplazo: true, huella: q.huella }));
    const c = db.contadores();
    expect(r.status).toBe(200);
    return { pregunta: { l: b.lecturas - a.lecturas, e: b.escrituras - a.escrituras }, confirma: { l: c.lecturas - b.lecturas, e: c.escrituras - b.escrituras } };
  }
  it("sin borrador, con historial: pregunta 0 escrituras; confirmación = versión + revisión + evento + update", async () => {
    const m = await medir(async () => {
      sembrar(db, docProyectoM1({ m1: { creadoEn: "t" } }));
      await registrarVigenteF2(db, P);
      editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
      await registrarVigenteF2(db, P);
    });
    console.log("COSTO sin borrador", JSON.stringify(m));
    expect(m.pregunta.e).toBe(0);
    expect(m.confirma.e).toBe(4);
  });
  it("con borrador: la confirmación suma UNA escritura (la copia) y ninguna lectura más que sin borrador (la de la versión vigente)", async () => {
    const sin = await medir(async () => {
      sembrar(db, docProyectoM1({ m1: { creadoEn: "t" } }));
      await registrarVigenteF2(db, P);
      editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
      await registrarVigenteF2(db, P);
    });
    const con = await medir(async () => {
      sembrar(db, docProyectoM1({ m1: { creadoEn: "t" }, draftDVS: D, motorAprobaciones: MOTORES }));
      await registrarVigenteF2(db, P);
      editarExp(db, (e) => { (e.linkedSource as Record<string, unknown>).payload = mapaConTexto("v2"); });
      await registrarVigenteF2(db, P);
    });
    console.log("COSTO con borrador", JSON.stringify(con));
    expect(con.pregunta).toEqual(sin.pregunta);
    expect(con.confirma.e).toBe(sin.confirma.e + 1);
    expect(con.confirma.l).toBe(sin.confirma.l + 1);
  });
});
