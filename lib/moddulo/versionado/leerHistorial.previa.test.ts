// 2c-2a — la Versión 1 en el LECTOR, con historias escritas por el registrador REAL: conservada, podada (más de 20
// versiones), desvinculada sin y con vínculo, reapertura como primer evento, y 0 lecturas extra.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});
vi.mock("firebase-admin/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase-admin/firestore")>()),
  FieldValue: { delete: () => "__DELETE__", serverTimestamp: () => "TS" },
}));

import type { Firestore } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { docProyectoT22 } from "@/lib/moddulo/__tests__/fixtures/m1SiembraT22";
import { clonar, consolidarF2, exploracionDe } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF2";
import { registrarEnSemilla } from "@/lib/moddulo/__tests__/fixtures/siembraHistorialF3";
import { P } from "@/lib/moddulo/__tests__/fixtures/siembraVolverF2";
import { AMBITO_F2, FASE_F2, NOMBRE_F2_M1, PUNTERO_F2, estadoF2M1, vivoF2M1 } from "./artefactosF2";
import { leerHistorialFase } from "./leerHistorial";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
type Doc = Record<string, any>;

function sembrar() {
  db.reset({ [P]: { ...(clonar(docProyectoT22({ sinAprobacion: true })) as Doc), collaborators: [{ uid: "u1", role: "owner" }] } });
  db.rechazarUndefined(true);
  db.atomico(true);
}

/** Una acción como las rutas: previa = estado vivo; nuevo = el estado después; luego deja el vivo así. */
async function accion(motivo: "aprobacion" | "reapertura" | "desvinculacion", i: number) {
  const exp = exploracionDe(db, P) as Doc;
  const despues = clonar(exp) as Doc;
  if (motivo === "desvinculacion") {
    delete despues.linkedSource;
    delete despues.m1;
  }
  const sello = motivo === "aprobacion"
    ? { aprobado: true as const, por: "u1", en: new Date(Date.UTC(2026, 10, 1, 9, i)).toISOString(), huella: "h", categoriasEditadas: 0, total: 6 }
    : { aprobado: false as const, por: "u1", en: new Date(Date.UTC(2026, 10, 1, 9, i)).toISOString() };
  await registrarEnSemilla(
    db, P,
    [{ artefacto: NOMBRE_F2_M1, ...estadoF2M1(despues, sello), vivo: vivoF2M1(despues), estadoPrevio: estadoF2M1(exp), vivoPrevio: vivoF2M1(exp) }],
    { punteroCampo: PUNTERO_F2, ambito: AMBITO_F2, fase: FASE_F2, motivo, ...(motivo === "reapertura" ? { tipoCambio: "reapertura" } : {}) }
  );
  consolidarF2(db, P);
  if (motivo === "desvinculacion") {
    const doc = clonar(db.snapshot()[P]) as Doc;
    delete doc.phases.exploracion.linkedSource;
    delete doc.phases.exploracion.m1;
    db.seed(P, doc);
  }
}

async function leer(cursor?: number) {
  const r = await leerHistorialFase(adminDb as unknown as Firestore, { proyectoId: "p1", uid: "u1", fase: "exploracion", limite: 20, ...(cursor ? { cursor } : {}) });
  if (r.tipo !== "ok") throw new Error(r.tipo);
  return r.respuesta;
}
const conPrevia = (r: Awaited<ReturnType<typeof leer>>) => r.filas.filter((f) => f.previa).map((f) => [f.revisionN, f.previa]);
const DISPONIBLE = { estado: "disponible", versionId: "f2M1__000001" };

describe("la Versión 1 en el lector", () => {
  it("conservada tras aprobar; solo esa fila lleva el dato; cuesta solo las versiones leídas para el botón por origen", async () => {
    sembrar();
    await accion("aprobacion", 1);
    await accion("reapertura", 2);
    const antes = db.contadores().lecturas;
    const r = await leer();
    expect(conPrevia(r)).toEqual([[1, DISPONIBLE]]);
    expect(r.vinculoPestel).toBe(true);
    // proyecto + manifiesto + 2 eventos + 2 versiones leídas (0b-4b, H-V121: la f2M1 no vigente y la previa).
    expect(db.contadores().lecturas - antes).toBe(6);
  });
  it("primer evento = reapertura → se ofrece", async () => {
    sembrar();
    await accion("reapertura", 1);
    expect(conPrevia(await leer())).toEqual([[1, DISPONIBLE]]);
  });
  it("primer evento = desvinculación: sin vínculo → sin botón; vinculado otra vez → se ofrece", async () => {
    sembrar();
    await accion("desvinculacion", 1);
    const r = await leer();
    expect(r.vinculoPestel).toBe(false);
    expect(conPrevia(r)).toEqual([[1, { estado: "sin_vinculo" }]]);
    const doc = clonar(db.snapshot()[P]) as Doc;
    doc.phases.exploracion.linkedSource = { kind: "T22", sourceId: "pest1" };
    db.seed(P, doc);
    const de_nuevo = await leer();
    expect(de_nuevo.vinculoPestel).toBe(true);
    expect(conPrevia(de_nuevo)).toEqual([[1, DISPONIBLE]]);
  });
  it("podada tras 21 acciones del registrador real: la fila de la Versión 2 (segunda página) dice que no se conserva", async () => {
    sembrar();
    for (let i = 1; i <= 21; i++) await accion(i % 2 === 1 ? "aprobacion" : "reapertura", i);
    expect(db.snapshot()[`${P}/versiones/f2M1__000001`]).toBeUndefined();
    const primera = await leer();
    expect(conPrevia(primera)).toEqual([]);
    expect(conPrevia(await leer(primera.siguienteCursor as number))).toEqual([[1, { estado: "no_conservada" }]]);
  });
  it("un vínculo express NO es vínculo de PESTEL: ni aviso, ni botón tras una desvinculación", async () => {
    sembrar();
    await accion("desvinculacion", 1);
    const doc = clonar(db.snapshot()[P]) as Doc;
    doc.phases.exploracion.linkedSource = { kind: "express", sourceId: "p1" };
    db.seed(P, doc);
    const r = await leer();
    expect(r.vinculoPestel).toBe(false);
    expect(conPrevia(r)).toEqual([[1, { estado: "sin_vinculo" }]]);
  });
  it("F1 y F3 no traen `vinculoPestel`", async () => {
    sembrar();
    for (const fase of ["proposito", "investigacion"] as const) {
      const r = await leerHistorialFase(adminDb as unknown as Firestore, { proyectoId: "p1", uid: "u1", fase, limite: 20 });
      if (r.tipo !== "ok") throw new Error(r.tipo);
      expect(Object.keys(r.respuesta)).not.toContain("vinculoPestel");
    }
  });
});
