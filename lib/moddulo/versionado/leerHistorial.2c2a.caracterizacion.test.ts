// 2c-2a — CARACTERIZACIÓN del lector sobre e7ae34f: filas completas y número de lecturas de F1, F2 y F3, SIN los campos
// nuevos (`previa` por fila y `vinculoPestel` en la respuesta, que se quitan antes de comparar). Se escribió y quedó en
// verde ANTES de tocar el código; no se edita después.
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

describe.each(["proposito", "exploracion", "investigacion"] as const)("lector sin cambios (%s)", (fase) => {
  it("filas, claves de la respuesta y lecturas", async () => {
    const art = fase === "exploracion" ? "f2M1" : "f3Resultado:r1";
    const id = (n: number) => `${art}__${pad(n)}`;
    const docs: Record<string, unknown> = {
      [P]: {
        name: "P", collaborators: [{ uid: "u1", role: "owner", displayName: "Raúl" }],
        phases: { [fase]: { revision: { n: 2, huella: "h", por: "u1", en: instante(2) }, linkedSource: { kind: "T22", sourceId: "pest1" } } },
      },
      [`${P}/revisiones/${fase}_000002`]: {
        fase, ambito: "moddulo", n: 2,
        artefactos: { [art]: { versionId: id(3), n: 3, tupla: "t", dependeDe: [], retenidas: [1, 2, 3].map((n) => ({ id: id(n), n, aprobada: false, protegida: false })) } },
      },
    };
    const motivos = ["aprobacion", "desvinculacion"];
    motivos.forEach((motivo, i) => {
      docs[`${P}/eventos/e${i + 1}`] = {
        fase, ambito: "moddulo", revisionN: i + 1, tipo: "ajuste_manual", motivo, artefactos: [art], versionIds: { [art]: id(i + 2) },
        por: "u1", en: instante(i + 1),
      };
    });
    db.reset(docs);
    const r = await leerHistorialFase(adminDb as unknown as Firestore, { proyectoId: "p1", uid: "u1", fase, limite: 20 });
    if (r.tipo !== "ok") throw new Error(r.tipo);
    const { vinculoPestel: _v, filas, ...resto } = r.respuesta as unknown as Record<string, unknown> & { filas: Record<string, unknown>[] };
    const sinNuevo = filas.map((f) => {
      const { previa: _p, ...x } = f;
      return x;
    });
    expect({ ...resto, filas: sinNuevo, contadores: db.contadores() }).toMatchSnapshot();
  });
});
