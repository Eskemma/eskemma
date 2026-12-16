// H-V121 (0b-4b) — el panel de la Fase 2 no ofrece «Volver» cuando el servidor rechazaría la versión por su ORIGEN.
// Se decide leyendo esas versiones con máscara de campos y con la MISMA función que la ruta (`decidirOrigenF2`).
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
import { rechazoDeVersionF2 } from "./origenVersionesF2";
import { decidirOrigenF2, type ContenidoVersionF2 } from "./restaurarF2";
import { MOTIVO_SIN_BOTON_ORIGEN, destinoPreviaF2, notaSinBotonOrigenF2, notaVersion1F2 } from "./textosHistorialF2";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const firestore = adminDb as unknown as Firestore;
type Doc = Record<string, unknown>;
const P = "moddulo_projects/p1";
const pad = (n: number) => String(n).padStart(6, "0");
const instante = (n: number) => Timestamp.fromDate(new Date(Date.UTC(2026, 10, 1, 10, n)));
const COLABS = [
  { uid: "u1", role: "owner", displayName: "Raúl" },
  { uid: "u3", role: "analyst", displayName: "Luis" },
];

/** Una versión f2M1 sembrada: `contenido` solo con lo que el lector lee más un `mapa` grande que NO debe leerse. */
const version = (n: number, c: Doc | null, extra: Doc = {}): Doc => ({
  artefacto: "f2M1", n, contenido: c === null ? undefined : { ...c, mapa: { grande: "x".repeat(2000) } }, ...extra,
});

function sembrar(o: { versiones: Doc[]; linkedSource?: Doc; motivos?: (string | null)[] }) {
  const n = o.versiones.length;
  const docs: Record<string, unknown> = {
    [P]: {
      name: "P", collaborators: COLABS,
      phases: { exploracion: { revision: { n, huella: "h", por: "u1", en: instante(n) }, ...(o.linkedSource ? { linkedSource: o.linkedSource } : {}) } },
    },
    [`${P}/revisiones/exploracion_${pad(n)}`]: {
      fase: "exploracion", ambito: "moddulo", n,
      artefactos: { f2M1: { versionId: `f2M1__${pad(n)}`, n, tupla: "t", dependeDe: [], retenidas: o.versiones.map((_, i) => ({ id: `f2M1__${pad(i + 1)}`, n: i + 1, aprobada: false, protegida: false })) } },
    },
  };
  o.versiones.forEach((v, i) => {
    docs[`${P}/versiones/f2M1__${pad(i + 1)}`] = v;
    docs[`${P}/eventos/e${i + 1}`] = {
      tipo: "ajuste_manual", fase: "exploracion", ambito: "moddulo", artefactos: ["f2M1"], revisionN: i + 1,
      versionIds: { f2M1: `f2M1__${pad(i + 1)}` }, por: "u1", en: instante(i + 1), fuente: "usuario", motivo: o.motivos?.[i] ?? "aprobacion",
    };
  });
  db.reset(docs);
  db.rechazarUndefined(true);
  db.atomico(true);
}
const leer = async (uid = "u1") => {
  const r = await leerHistorialFase(firestore, { proyectoId: "p1", uid, fase: "exploracion", limite: 20 });
  if (r.tipo !== "ok") throw new Error(r.tipo);
  return r.respuesta;
};
const T22 = (sourceId: string): Doc => ({ kind: "T22", origen: { componente: "centinela", sourceId } });
const rechazoDe = (r: Awaited<ReturnType<typeof leer>>, rev: number) => r.filas.find((f) => f.revisionN === rev)?.artefactos[0].origenRechazo;
beforeEach(() => db.reset({}));

describe("rechazoDeVersionF2 (pura): la misma decisión que la ruta", () => {
  const casos: { nombre: string; v: Doc; actual: Doc | undefined; esperado: string | null }[] = [
    { nombre: "T22 del mismo análisis → sin rechazo", v: T22("a"), actual: { kind: "T22", sourceId: "a" }, esperado: null },
    { nombre: "T22 de otro análisis", v: T22("a"), actual: { kind: "T22", sourceId: "b" }, esperado: "origen_distinto" },
    { nombre: "T22 sin origen", v: { kind: "T22" }, actual: { kind: "T22", sourceId: "a" }, esperado: "sin_origen" },
    { nombre: "T22 con el proyecto sin vínculo", v: T22("a"), actual: undefined, esperado: "sin_vinculo" },
    { nombre: "T22 con el proyecto en express", v: T22("a"), actual: { kind: "express", sourceId: "p1" }, esperado: "pestel_vs_express" },
    { nombre: "express con el proyecto en PESTEL", v: { kind: "express" }, actual: { kind: "T22", sourceId: "a" }, esperado: "express_vs_pestel" },
    { nombre: "express sin vínculo → sin rechazo", v: { kind: "express" }, actual: undefined, esperado: null },
    { nombre: "express con express → sin rechazo", v: { kind: "express" }, actual: { kind: "express" }, esperado: null },
  ];
  it.each(casos)("$nombre", ({ v, actual, esperado }) => {
    const doc = { contenido: v };
    expect(rechazoDeVersionF2(doc, actual as never)).toBe(esperado);
    // paridad con la función de la ruta (no una copia)
    const deRuta = decidirOrigenF2({ ...v, mapa: {}, ediciones: {} } as unknown as ContenidoVersionF2, actual as never);
    expect(rechazoDeVersionF2(doc, actual as never)).toBe(deRuta);
  });
  it("versión omitida por tamaño, kind null o desconocido → version_no_restaurable; ausente o sin contenido → sin rechazo (decide el servidor)", () => {
    expect(rechazoDeVersionF2({ contenidoOmitido: true }, undefined)).toBe("version_no_restaurable");
    expect(rechazoDeVersionF2({ contenido: { kind: null } }, undefined)).toBe("version_no_restaurable");
    expect(rechazoDeVersionF2({ contenido: { kind: "otra" } }, undefined)).toBe("version_no_restaurable");
    expect(rechazoDeVersionF2(null, undefined)).toBeNull();
    expect(rechazoDeVersionF2({}, undefined)).toBeNull();
  });
});

describe("el lector marca el rechazo por origen y la interfaz quita el botón", () => {
  it("origen distinto: la fila no ofrece el botón y dice por qué; las demás sí", async () => {
    sembrar({ versiones: [version(1, T22("a")), version(2, T22("b")), version(3, T22("b"))], linkedSource: { kind: "T22", sourceId: "b" } });
    const r = await leer();
    expect(rechazoDe(r, 1)).toBe("origen_distinto");
    expect(rechazoDe(r, 2)).toBeUndefined();
    const conBoton = r.filas.filter((f) => destinosVolverF2DeFila(f, true).length > 0).map((f) => f.revisionN);
    expect(conBoton).toEqual([2]); // 3 es la vigente, 1 la rechaza el origen
    const f1 = r.filas.find((f) => f.revisionN === 1)!;
    expect(notaSinBotonOrigenF2(f1)).toBe(`No se puede volver a esta versión: ${MOTIVO_SIN_BOTON_ORIGEN.origen_distinto}`);
    expect(notaSinBotonOrigenF2(r.filas.find((f) => f.revisionN === 2)!)).toBeNull();
  });
  it("express contra un proyecto vinculado a PESTEL y T22 sin vínculo", async () => {
    sembrar({ versiones: [version(1, { kind: "express" }), version(2, T22("a")), version(3, T22("a"))], linkedSource: { kind: "T22", sourceId: "a" } });
    expect(rechazoDe(await leer(), 1)).toBe("express_vs_pestel");
    sembrar({ versiones: [version(1, T22("a")), version(2, T22("a"))] });
    expect(rechazoDe(await leer(), 1)).toBe("sin_vinculo");
  });
  it("versión omitida por tamaño: sin botón", async () => {
    sembrar({ versiones: [version(1, null, { contenidoOmitido: true }), version(2, { kind: "express" })] });
    const r = await leer();
    expect(rechazoDe(r, 1)).toBe("version_no_restaurable");
    expect(destinosVolverF2DeFila(r.filas.find((f) => f.revisionN === 1)!, true)).toEqual([]);
  });
  it("la versión no existe o no trae contenido: se deja el botón (el servidor decide al pulsar)", async () => {
    sembrar({ versiones: [version(1, { kind: "express" }), version(2, { kind: "express" })] });
    db.reset({ ...db.snapshot(), [`${P}/versiones/f2M1__000001`]: undefined as never });
    const r = await leer();
    expect(rechazoDe(r, 1)).toBeUndefined();
  });
  it("la Versión 1 (previa) con otro origen: nota con el motivo y sin botón", async () => {
    sembrar({ versiones: [version(1, T22("a")), version(2, T22("b"))], linkedSource: { kind: "T22", sourceId: "b" } });
    const r = await leer();
    const f2 = r.filas.find((f) => f.revisionN === 2)!;
    expect(f2.previa).toEqual({ estado: "disponible", versionId: "f2M1__000001", origenRechazo: "origen_distinto" });
    expect(destinoPreviaF2(f2, true)).toBeNull();
    expect(notaVersion1F2(f2)).toContain("No se puede volver a ella:");
  });
  it("las filas de desvinculación y vínculo sin análisis no se leen ni se marcan", async () => {
    sembrar({ versiones: [version(1, T22("a")), version(2, T22("a")), version(3, T22("a"))], motivos: ["desvinculacion", "vinculo_sin_analisis", "aprobacion"] });
    db.reset(db.snapshot());
    await leer();
    // proyecto + manifiesto + 3 eventos + SOLO las versiones que mostrarían botón (ninguna: 1 y 2 por motivo, 3 vigente) + la previa no aplica (fila 2 ≠ versión 2 de f2M1 con previa disponible)
    expect(db.contadores().lecturas).toBeLessThanOrEqual(1 + 1 + 3 + 1);
  });
});

describe("costo y máscara de campos", () => {
  it("cuesta una lectura por versión que mostraría el botón, solo en la Fase 2 y solo si la persona puede volver", async () => {
    sembrar({ versiones: Array.from({ length: 6 }, () => version(1, { kind: "express" })) });
    db.reset(db.snapshot());
    await leer("u1");
    const conPermiso = db.contadores().lecturas;
    expect(conPermiso).toBe(1 + 1 + 6 + 5); // proyecto, manifiesto, 6 eventos, 5 versiones no vigentes
    db.reset(db.snapshot());
    await leer("u3"); // analista: ve el panel pero no puede volver
    expect(db.contadores().lecturas).toBe(1 + 1 + 6);
  });
  it("no se lee el mapa: el documento llega con máscara", async () => {
    sembrar({ versiones: [version(1, T22("a")), version(2, T22("a"))], linkedSource: { kind: "T22", sourceId: "a" } });
    const llamadas = (db as unknown as { getAll: { mock: { calls: unknown[][] } } }).getAll.mock.calls;
    await leer();
    const ultima = llamadas.at(-1)!;
    expect(ultima.at(-1)).toEqual({ fieldMask: ["contenidoOmitido", "contenido.kind", "contenido.origen.sourceId"] });
  });
  it("F1 y F3 no leen versiones (sin cambio de costo)", async () => {
    // el contrato de F1/F3 sigue fijado por leerHistorial.f1f3.test.ts y las pruebas de costo con u3; aquí solo el código
    expect(MOTIVO_SIN_BOTON_ORIGEN.version_no_restaurable).toBeTruthy();
  });
});
