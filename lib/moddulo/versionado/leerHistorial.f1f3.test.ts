// 2c-1 — CARACTERIZACIÓN de F1 y F3: título, autor y detalle que el lector entrega, tomados LITERALMENTE del código de
// ddac3f4 (antes de los textos propios de F2). Esta prueba NO se edita: si falla, un cambio de F2 se filtró a F1 o F3.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});

import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { leerHistorialFase } from "./leerHistorial";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const P = "moddulo_projects/p1";
const pad = (n: number) => String(n).padStart(6, "0");
const instante = (n: number) => Timestamp.fromDate(new Date(Date.UTC(2026, 10, 1, 10, n)));

type Ev = Record<string, unknown>;

/** Un evento por revisión, con las combinaciones que podrían confundirse con las de F2. */
const EVENTOS: Ev[] = [
  { tipo: "ajuste_manual", motivo: "aprobacion", artefactos: ["f3Resultado:r1"], por: "u1" },
  { tipo: "ajuste_manual", motivo: "aprobacion_retirada", artefactos: ["f3Resultado:r1"], por: "u2" },
  { tipo: "restauracion", motivo: "restauracion", artefactos: ["f3Resultado:r1"], por: "ya-no-esta", detalle: { resultadoEstabaAprobado: true, tareasReiniciadas: 1 } },
  { tipo: "ajuste_manual", motivo: "cierre_fase", artefactos: ["cierre:x"], por: "u1", detalle: { reporteSustituido: true } },
  { tipo: "ajuste_manual", artefactos: ["f3Resultado:r1"], por: null },
  { tipo: "entrega", artefactos: ["f3Resultado:r1"], por: "sin-nombre", detalle: { borradorDescartado: true, copiaMotores: true } },
  { tipo: "algo_raro", artefactos: [], por: "u1", detalle: { copiaMotores: false } },
];

const ESPERADO = [
  { titulo: "Hizo un cambio", quien: "Cuenta sin nombre de usuario", detalleTexto: null },
  { titulo: "Recibió un resultado de investigación", quien: "Alguien del equipo", detalleTexto: "Se descartó el borrador de los motores. Se guardó una copia de los motores en el historial." },
  { titulo: "Hizo un ajuste", quien: "Sin autoría registrada", detalleTexto: null },
  { titulo: "Cerró la fase", quien: "Cuenta sin nombre de usuario", detalleTexto: "El reporte guardado de la fase se reemplazó." },
  { titulo: "Volvió a una versión anterior", quien: "Alguien del equipo", detalleTexto: "El resultado estaba aprobado. Se reinició 1 tarea de investigación." },
  { titulo: "Retiró la aprobación de un resultado de investigación", quien: "Ana", detalleTexto: null },
  { titulo: "Aprobó un resultado de investigación", quien: "Cuenta sin nombre de usuario", detalleTexto: null },
];

describe.each(["proposito", "investigacion"] as const)("F1 y F3 sin cambios (%s)", (fase) => {
  it("título, autor y detalle literales", async () => {
    const n = EVENTOS.length;
    const docs: Record<string, unknown> = {
      [P]: {
        name: "P",
        collaborators: [
          { uid: "u1", role: "owner", displayName: "Raúl" },
          { uid: "u2", role: "co-consultant", displayName: "Ana" },
          { uid: "sin-nombre", role: "analyst" },
        ],
        phases: { [fase]: { revision: { n, huella: "h", por: "u1", en: instante(n) } } },
      },
      [`${P}/revisiones/${fase}_${pad(n)}`]: { fase, ambito: "moddulo", n, artefactos: {} },
    };
    EVENTOS.forEach((e, i) => {
      docs[`${P}/eventos/e${i + 1}`] = { fase, ambito: "moddulo", revisionN: i + 1, versionIds: {}, en: instante(i + 1), ...e };
    });
    db.reset(docs);
    const r = await leerHistorialFase(adminDb as unknown as Firestore, { proyectoId: "p1", uid: "u1", fase, limite: 20 });
    if (r.tipo !== "ok") throw new Error(r.tipo);
    expect(r.respuesta.filas.map((f) => ({ titulo: f.titulo, quien: f.quien, detalleTexto: f.detalleTexto }))).toEqual(ESPERADO);
  });
});
