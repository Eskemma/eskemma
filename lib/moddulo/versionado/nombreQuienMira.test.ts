// h-v120 — el historial de F1, F2 y F3 rotula las filas PROPIAS con el nombre de usuario de quien mira (nunca «Tú», nunca el prefijo del correo)
// y, sin nombre, con un texto neutro. Las filas de otras personas no cambian. Sin DOM: el lector se ejecuta con el mock de Firestore.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb() };
});

import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import type { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { leerHistorialFase } from "./leerHistorial";
import { TEXTO_CUENTA_SIN_NOMBRE, textoQuienSoy } from "./textosHistorial";
import { quienF2 } from "./textosHistorialF2";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const P = "moddulo_projects/p1";
const pad = (n: number) => String(n).padStart(6, "0");
const instante = (n: number) => Timestamp.fromDate(new Date(Date.UTC(2026, 10, 1, 10, n)));

const ROLES = ["owner", "co-consultant", "analyst", "client"] as const;
const FASES = ["proposito", "exploracion", "investigacion"] as const;

async function leer(fase: (typeof FASES)[number], uid: string, nombreQuienMira?: string) {
  const eventos = [{ por: "u1" }, { por: "u2" }, { por: null }, { por: "sin-nombre" }];
  const docs: Record<string, unknown> = {
    [P]: {
      name: "P",
      collaborators: [
        { uid: "u1", role: "owner", displayName: "Raúl" }, // OJO: el displayName guardado NO se usa para quien mira
        { uid: "u2", role: "co-consultant", displayName: "Ana" },
        { uid: "u3", role: "analyst", displayName: "Luis" },
        { uid: "u4", role: "client", displayName: "Cande" },
        { uid: "sin-nombre", role: "analyst" },
      ],
      phases: { [fase]: { revision: { n: eventos.length, huella: "h", por: "u1", en: instante(9) } } },
    },
    [`${P}/revisiones/${fase}_${pad(eventos.length)}`]: { fase, ambito: "moddulo", n: eventos.length, artefactos: {} },
  };
  eventos.forEach((e, i) => {
    docs[`${P}/eventos/e${i + 1}`] = { fase, ambito: "moddulo", revisionN: i + 1, versionIds: {}, en: instante(i + 1), tipo: "ajuste_manual", artefactos: [], ...e };
  });
  db.reset(docs);
  const r = await leerHistorialFase(adminDb as unknown as Firestore, { proyectoId: "p1", uid, fase, limite: 20, ...(nombreQuienMira !== undefined ? { nombreQuienMira } : {}) });
  if (r.tipo !== "ok") throw new Error(r.tipo);
  return r.respuesta.filas.map((f) => f.quien).reverse(); // el lector entrega la más reciente primero: aquí, por revisión ascendente
}

describe.each(FASES)("%s: la fila propia lleva el nombre de usuario de quien mira", (fase) => {
  it("CON nombre: su nombre; las demás filas, como siempre", async () => {
    // filas: 1 = u1 (yo), 2 = u2, 3 = sin autor, 4 = colaborador sin nombre
    expect(await leer(fase, "u1", "ana.ruiz")).toEqual(["ana.ruiz", fase === "exploracion" ? "Ana" : "Ana", "Sin autoría registrada", fase === "exploracion" ? "Autor sin nombre registrado" : "Alguien del equipo"]);
  });
  it("SIN nombre: texto neutro, no «Tú», no el displayName guardado, no el prefijo del correo", async () => {
    const q = await leer(fase, "u1");
    expect(q[0]).toBe(TEXTO_CUENTA_SIN_NOMBRE);
    expect(JSON.stringify(q)).not.toMatch(/Tú|Raúl/);
  });
  it("nombre vacío o solo espacios cuenta como sin nombre", async () => {
    expect((await leer(fase, "u1", "   "))[0]).toBe(TEXTO_CUENTA_SIN_NOMBRE);
  });
  it("un nombre hostil se muestra saneado y acotado (el lector vuelve a sanear)", async () => {
    const q = await leer(fase, "u1", "<img src=x onerror=alert(1)>\n## " + "z".repeat(200));
    expect(q[0]).not.toMatch(/[<>#\n]/);
    expect([...q[0]].length).toBeLessThanOrEqual(40);
  });
});

describe("cada rol ve SU propio nombre y nunca el de otra sesión", () => {
  it.each(ROLES)("rol %s: su fila lleva su nombre aunque su rol no vea nombres ajenos", async (rol) => {
    const uid = { owner: "u1", "co-consultant": "u2", analyst: "u3", client: "u4" }[rol];
    // la fila de u1 (owner) y la de u2: quien mira ve el nombre propio solo en SU fila
    const q = await leer("investigacion", uid, `nombre-de-${rol}`);
    const filaPropia = { owner: 0, "co-consultant": 1, analyst: -1, client: -1 }[rol];
    if (filaPropia >= 0) expect(q[filaPropia]).toBe(`nombre-de-${rol}`);
    // el nombre de la sesión NO aparece en filas de otras personas
    expect(q.filter((x) => x === `nombre-de-${rol}`)).toHaveLength(filaPropia >= 0 ? 1 : 0);
  });
  it("dos personas con el mismo nombre de usuario: solo la fila de quien mira lo lleva; la otra persona sale con su rótulo de siempre", async () => {
    const q = await leer("exploracion", "u1", "ana");
    expect(q[0]).toBe("ana");
    expect(q[1]).toBe("Ana"); // displayName de u2 (otra persona), no el userName de u1
  });
});

describe("piezas puras", () => {
  it("textoQuienSoy: con nombre → el nombre; sin → texto neutro (sin «Tú»)", () => {
    expect(textoQuienSoy("ana")).toBe("ana");
    expect(textoQuienSoy(undefined)).toBe(TEXTO_CUENTA_SIN_NOMBRE);
    expect(TEXTO_CUENTA_SIN_NOMBRE).not.toMatch(/Tú|tú/);
  });
  it("quienF2 ya no tiene ninguna rama para quien mira", () => {
    expect(quienF2({ por: "x", nombreColaborador: "Ana", verDetalle: true })).toBe("Ana");
    expect(quienF2({ por: "x", verDetalle: false })).toBe("Nombre no visible");
  });
});
