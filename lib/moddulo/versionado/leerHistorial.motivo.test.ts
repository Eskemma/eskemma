// C4c-2a — el lector entrega el `motivo` (código interno) del evento en cada fila, SIN lecturas extra: la interfaz de
// «Volver» de F2 lo usa para no ofrecer el botón en las filas de desvinculación (su versión f2M1 es la «sin M1», que la
// ruta nunca restaura). El valor viene del evento YA leído.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});

import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { destinosVolverF2DeFila } from "./estadoVolverF2";
import { leerHistorialFase } from "./leerHistorial";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const firestore = adminDb as unknown as Firestore;
type Doc = Record<string, unknown>;
const P = "moddulo_projects/p1";
const pad = (n: number) => String(n).padStart(6, "0");
const instante = (n: number) => Timestamp.fromDate(new Date(Date.UTC(2026, 10, 1, 10, n)));
const ART = "f2M1";
const evento = (n: number, over: Doc = {}): Doc => ({
  tipo: "ajuste_manual", fase: "exploracion", ambito: "moddulo", artefactos: [ART], revisionN: n,
  versionIds: { [ART]: `${ART}__${pad(n)}` }, por: "u1", en: instante(n), fuente: "usuario", ...over,
});
function sembrar(eventos: Doc[]) {
  const n = eventos.length;
  const docs: Record<string, unknown> = {
    [P]: { name: "P", collaborators: [{ uid: "u1", role: "owner", displayName: "Raúl" }], phases: { exploracion: { revision: { n, huella: "h", por: "u1", en: instante(n) } } } },
    [`${P}/revisiones/exploracion_${pad(n)}`]: {
      fase: "exploracion", ambito: "moddulo", n,
      artefactos: { [ART]: { versionId: `${ART}__${pad(n)}`, n, tupla: "t", dependeDe: [], retenidas: eventos.map((_, i) => ({ id: `${ART}__${pad(i + 1)}`, n: i + 1, aprobada: false, protegida: false })) } },
    },
  };
  eventos.forEach((e, i) => { docs[`${P}/eventos/e${i + 1}`] = e; });
  db.reset(docs);
  db.rechazarUndefined(true);
  db.atomico(true);
}
const leer = async () => {
  const r = await leerHistorialFase(firestore, { proyectoId: "p1", uid: "u1", fase: "exploracion", limite: 20 });
  if (r.tipo !== "ok") throw new Error(`se esperaba ok y fue ${r.tipo}`);
  return r.respuesta;
};
beforeEach(() => db.reset({}));

describe("FilaHistorial.motivo", () => {
  it("la fila trae el motivo del evento (código interno), o null si el evento no lo trae o no es texto", async () => {
    sembrar([
      evento(1, { motivo: "aprobacion" }), evento(2), evento(3, { motivo: "" }), evento(4, { motivo: 7 }), evento(5, { motivo: "desvinculacion" }),
    ]);
    const r = await leer();
    const por = new Map(r.filas.map((f) => [f.revisionN, f.motivo]));
    expect(por.get(1)).toBe("aprobacion");
    expect(por.get(2)).toBeNull();
    expect(por.get(3)).toBeNull();
    expect(por.get(4)).toBeNull();
    expect(por.get(5)).toBe("desvinculacion");
  });

  it("el motivo no cuesta lecturas: solo proyecto + manifiesto + eventos, más la versión leída para el botón por origen (0b-4b)", async () => {
    sembrar([evento(1, { motivo: "aprobacion" }), evento(2, { motivo: "desvinculacion" }), evento(3)]);
    await leer();
    expect(db.contadores()).toEqual({ lecturas: 1 + 1 + 3 + 1, escrituras: 0, borrados: 0 });
  });

  it("H-V108 de punta a punta: la fila de DESVINCULACIÓN que lee el lector NO lleva botón y las demás sí", async () => {
    // Revisión 3 = la vigente; las anteriores son versiones restaurables no vigentes.
    sembrar([evento(1, { motivo: "aprobacion" }), evento(2, { motivo: "desvinculacion" }), evento(3, { motivo: "aprobacion" })]);
    const r = await leer();
    const conBoton = r.filas.filter((f) => destinosVolverF2DeFila(f, true).length > 0).map((f) => f.revisionN);
    expect(conBoton).toEqual([1]); // la 3 es la vigente, la 2 es la desvinculación
  });
});
