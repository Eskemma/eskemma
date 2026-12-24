// docs-1a-1a — POST solicitar-subida: sesión, cuerpo, los cuatro roles + 404 indistinguible, topes de pendientes (bordes), expiradas, ruta armada
// en el servidor, barrido DESPUÉS de responder y logs sin nombres ni ids. Firestore y Storage simulados (sin red; sin emulador: la contención real
// de la transacción no se prueba).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { pendientes } = vi.hoisted(() => ({ pendientes: [] as Array<() => Promise<void> | void> }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (fn: () => Promise<void> | void) => void pendientes.push(fn) }));
vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
const storageMock = vi.hoisted(() => ({ borrados: [] as string[], falla: false }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return {
    adminDb: createMockAdminDb(),
    adminStorage: {
      bucket: () => ({
        file: (ruta: string) => ({
          delete: async () => {
            if (storageMock.falla) throw Object.assign(new Error("fallo con secreto.pdf"), { name: "ErrorDeStorage" });
            storageMock.borrados.push(ruta);
          },
        }),
      }),
    },
  };
});

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import { mockSessionPayload, type createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { BYTES_MAX, VIGENCIA_SUBIDA_MS } from "@/lib/moddulo/documentos/constantes";
import { COLECCION_SUBIDAS, esSubidaIdValido, type SubidaPendiente } from "@/lib/moddulo/documentos/subidas";
import { POST } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const AHORA = new Date("2026-12-24T12:00:00.000Z").getTime();
const COL = `moddulo_projects/p1/${COLECCION_SUBIDAS}`;
const COLABORADORES = [
  { uid: "owner", role: "owner" },
  { uid: "coco", role: "co-consultant" },
  { uid: "anal", role: "analyst" },
  { uid: "cli", role: "client" },
];
const sub = (o: Partial<SubidaPendiente> = {}): SubidaPendiente => ({
  uid: "owner", nombre: "x.pdf", bytesDeclarados: 10, estado: "pendiente", creadaEnMs: AHORA - 1000, expiraEnMs: AHORA + 60_000, leaseHastaMs: null, docId: null, ...o,
});
function sembrar(docs: Record<string, unknown> = {}, proyecto: Record<string, unknown> = {}) {
  db.reset({ "moddulo_projects/p1": { name: "P", collaborators: COLABORADORES, ...proyecto }, ...docs });
  db.rechazarUndefined(true);
  pendientes.length = 0;
  storageMock.borrados.length = 0;
  storageMock.falla = false;
}
const sesion = (uid: string | null) => vi.mocked(getSessionFromRequest).mockResolvedValue(uid ? mockSessionPayload({ uid }) : (null as never));
const pedir = (cuerpo: unknown, projectId = "p1", crudo = false) =>
  POST(new Request(`http://local/api/moddulo/projects/${projectId}/documentos/solicitar-subida`, { method: "POST", body: crudo ? (cuerpo as string) : JSON.stringify(cuerpo) }) as never, { params: Promise.resolve({ projectId }) });
const BUENO = { nombre: "Informe.pdf", bytes: 1234 };
const creadas = () => Object.keys(db.snapshot()).filter((k) => k.startsWith(COL + "/"));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  sesion("owner");
  sembrar();
});

describe("sesión y cuerpo", () => {
  it("401 sin sesión, y no se lee nada", async () => {
    sesion(null);
    const r = await pedir(BUENO);
    expect(r.status).toBe(401);
    expect(db.contadores().lecturas).toBe(0);
  });
  it("400 solicitud_invalida con texto en español: JSON roto, cuerpo vacío o con tipos equivocados", async () => {
    const casos: unknown[] = ["{no es json", "null", "[]", { nombre: 5, bytes: 10 }, { nombre: "a", bytes: "10" }, { nombre: "a", bytes: 1.5 }, { nombre: "a" }, { bytes: 10 }, { nombre: "a".repeat(1001), bytes: 10 }, { nombre: "a", bytes: NaN }];
    for (const c of casos) {
      const r = await pedir(typeof c === "string" ? c : c, "p1", typeof c === "string");
      expect(r.status, JSON.stringify(c)).toBe(400);
      const j = await r.json();
      expect(j.error).toBe("solicitud_invalida");
      expect(j.texto).toMatch(/solicitud/);
    }
  });
  it("tamaño: 0 y negativos → vacio; 1 y 50 MB pasan; 50 MB + 1 → tope_bytes", async () => {
    for (const bytes of [0, -5]) {
      const r = await pedir({ nombre: "a.pdf", bytes });
      expect([r.status, (await r.json()).error]).toEqual([400, "vacio"]);
    }
    expect((await pedir({ nombre: "a.pdf", bytes: 1 })).status).toBe(200);
    expect((await pedir({ nombre: "a.pdf", bytes: BYTES_MAX })).status).toBe(200);
    const r = await pedir({ nombre: "a.pdf", bytes: BYTES_MAX + 1 });
    const j = await r.json();
    expect([r.status, j.error]).toEqual([400, "tope_bytes"]);
    expect(j.texto).toMatch(/50 MB/);
  });
});

describe("roles: dueño y co-consultor suben; el resto recibe el MISMO 404", () => {
  it("200 para owner y co-consultant", async () => {
    for (const uid of ["owner", "coco"]) {
      sesion(uid);
      expect((await pedir(BUENO)).status, uid).toBe(200);
    }
  });
  it("analista, cliente, no colaborador, proyecto inexistente y proyecto en papelera: 404 con el mismo cuerpo, sin escribir nada", async () => {
    const cuerpos: string[] = [];
    const caso = async (uid: string, projectId = "p1") => {
      sesion(uid);
      const r = await pedir(BUENO, projectId);
      expect(r.status, `${uid}/${projectId}`).toBe(404);
      cuerpos.push(JSON.stringify(await r.json()));
    };
    await caso("anal");
    await caso("cli");
    await caso("extraño");
    await caso("owner", "no-existe");
    sembrar({}, { deletedAt: { _seconds: 1 } });
    await caso("owner");
    expect(new Set(cuerpos).size).toBe(1);
    expect(cuerpos[0]).toBe(JSON.stringify({ error: "Proyecto no encontrado" }));
    expect(creadas()).toEqual([]);
  });
  it("un proyecto sin lista de colaboradores es 404 (no revienta)", async () => {
    sembrar({}, { collaborators: undefined });
    expect((await pedir(BUENO)).status).toBe(404);
  });
});

describe("200: lo que se crea y lo que se devuelve", () => {
  it("devuelve subidaId (128 bits), la ruta armada con el uid de la SESIÓN y expiraEn a 30 min; crea UN registro pendiente", async () => {
    sesion("coco");
    const r = await pedir({ nombre: "a/b\\Mi  informe.pdf", bytes: 1234 });
    const j = await r.json();
    expect(r.status).toBe(200);
    expect(esSubidaIdValido(j.subidaId)).toBe(true);
    expect(j.ruta).toBe(`moddulo/coco/p1/documentos/subidas/${j.subidaId}`);
    expect(j.expiraEn).toBe(new Date(AHORA + VIGENCIA_SUBIDA_MS).toISOString());
    const reg = (await db.collection(COL).doc(j.subidaId).get()).data() as SubidaPendiente;
    expect(reg).toEqual({ uid: "coco", nombre: "Mi informe.pdf", bytesDeclarados: 1234, estado: "pendiente", creadaEnMs: AHORA, expiraEnMs: AHORA + VIGENCIA_SUBIDA_MS, leaseHastaMs: null, docId: null });
  });
  it("lo que mande el cliente (uid, ruta, estado, id) se IGNORA", async () => {
    const r = await pedir({ ...BUENO, uid: "otro", ruta: "moddulo/otro/x", estado: "consumida", subidaId: "a".repeat(32), expiraEnMs: 1 });
    const j = await r.json();
    expect(j.ruta.startsWith("moddulo/owner/p1/")).toBe(true);
    expect(j.subidaId).not.toBe("a".repeat(32));
    const reg = (await db.collection(COL).doc(j.subidaId).get()).data() as SubidaPendiente;
    expect([reg.uid, reg.estado]).toEqual(["owner", "pendiente"]);
  });
  it("dos solicitudes dan subidaId distintos", async () => {
    const a = (await (await pedir(BUENO)).json()).subidaId;
    const b = (await (await pedir(BUENO)).json()).subidaId;
    expect(a).not.toBe(b);
  });
  it("no toca Storage ni escribe `lastAccessedAt` del proyecto", async () => {
    await pedir(BUENO);
    expect(db.updates().filter((u) => u.path === "moddulo_projects/p1")).toEqual([]);
    expect(storageMock.borrados).toEqual([]);
  });
});

describe("tope de pendientes: por proyecto (10) y por persona (5), en una transacción", () => {
  const de = (uid: string, n: number, o: Partial<SubidaPendiente> = {}) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${COL}/${uid}${i}${o.estado ?? ""}${o.expiraEnMs ?? ""}`, sub({ uid, ...o })]));
  it("proyecto: 9 pendientes pasa y 10 → 429 subidas_pendientes con Retry-After", async () => {
    sembrar({ ...de("coco", 4), ...de("owner", 4), ...de("cli", 1) });
    sesion("owner");
    expect((await pedir(BUENO)).status).toBe(200); // era la décima, pero cuenta la 10.ª nueva: ahora hay 10
    const r = await pedir(BUENO);
    const j = await r.json();
    expect([r.status, j.error]).toEqual([429, "subidas_pendientes"]);
    expect(j.texto).toMatch(/demasiadas subidas/);
    expect(Number(r.headers.get("Retry-After"))).toBe(60);
    expect(j.reintentarEnSegundos).toBe(60);
  });
  it("persona: 4 propias pasa y 5 → 429 subidas_pendientes_persona; otra persona no se afecta", async () => {
    sembrar(de("owner", 4));
    expect((await pedir(BUENO)).status).toBe(200);
    const r = await pedir(BUENO);
    const j = await r.json();
    expect([r.status, j.error]).toEqual([429, "subidas_pendientes_persona"]);
    expect(j.texto).toMatch(/Ya tienes/);
    sesion("coco");
    expect((await pedir(BUENO)).status).toBe(200);
  });
  it("el 429 no crea ningún registro", async () => {
    sembrar(de("owner", 5));
    await pedir(BUENO);
    const antes = creadas().length;
    await pedir(BUENO);
    expect(creadas().length).toBe(antes);
  });
  it("las EXPIRADAS no cuentan: 10 expiradas y todavía se puede pedir", async () => {
    sembrar(de("owner", 10, { expiraEnMs: AHORA - 1 }));
    expect((await pedir(BUENO)).status).toBe(200);
  });
  it("las consumidas y rechazadas no cuentan; las registrando sí", async () => {
    sembrar({ ...de("owner", 5, { estado: "consumida" }), ...de("owner", 5, { estado: "rechazada" }) });
    expect((await pedir(BUENO)).status).toBe(200);
    sembrar(de("owner", 5, { estado: "registrando" }));
    expect((await pedir(BUENO)).status).toBe(429);
  });
  it("la decisión se toma DENTRO de una transacción (runTransaction)", async () => {
    sembrar();
    const antes = db.runTransaction.mock.calls.length;
    await pedir(BUENO);
    expect(db.runTransaction.mock.calls.length).toBe(antes + 1);
  });
  it("el tope no se evalúa sobre otro proyecto", async () => {
    sembrar({ ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`moddulo_projects/otro/${COLECCION_SUBIDAS}/s${i}`, sub()])) });
    expect((await pedir(BUENO)).status).toBe(200);
  });
});

describe("barrido de expiradas: DESPUÉS de responder y sin romper la ruta", () => {
  it("se programa con after() y, al correr, borra la expirada y su objeto; deja la vigente", async () => {
    sembrar({ [`${COL}/vieja`]: sub({ uid: "coco", expiraEnMs: AHORA - 1 }), [`${COL}/viva`]: sub({ expiraEnMs: AHORA + 5 }) });
    const r = await pedir(BUENO);
    expect(r.status).toBe(200);
    expect(pendientes).toHaveLength(1);
    expect(storageMock.borrados).toEqual([]);
    await pendientes[0]();
    expect(storageMock.borrados).toEqual(["moddulo/coco/p1/documentos/subidas/vieja"]);
    expect(db.deletes()).toEqual([`${COL}/vieja`]);
  });
  it("si el barrido falla, la respuesta ya salió bien y el fallo no sale a la persona", async () => {
    sembrar({ [`${COL}/vieja`]: sub({ expiraEnMs: AHORA - 1 }) });
    storageMock.falla = true;
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const r = await pedir(BUENO);
    expect(r.status).toBe(200);
    await expect(Promise.resolve(pendientes[0]())).resolves.toBeUndefined();
    expect(aviso.mock.calls.flat().join(" ")).toContain("clase=ErrorDeStorage");
    expect(aviso.mock.calls.flat().join(" ")).not.toMatch(/secreto|vieja|p1|owner/);
    aviso.mockRestore();
  });
  it("un 429, un 404 o un 400 NO programan barrido", async () => {
    sembrar(Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`${COL}/s${i}`, sub()])));
    await pedir(BUENO);
    sesion("anal");
    await pedir(BUENO);
    sesion("owner");
    await pedir({ nombre: 5 });
    expect(pendientes).toHaveLength(0);
  });
});

describe("registros: nunca nombres, ids ni contenido", () => {
  it("un fallo de Firestore → 500 con texto genérico y UNA línea con solo la clase", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    db.runTransaction.mockRejectedValueOnce(Object.assign(new Error("fallo con Informe-secreto.pdf en p1 de owner"), { name: "ErrorDeFirestore" }));
    const r = await pedir({ nombre: "Informe-secreto.pdf", bytes: 10 });
    const j = await r.json();
    expect([r.status, j.error]).toEqual([500, "error_interno"]);
    expect(err).toHaveBeenCalledTimes(1);
    expect(err.mock.calls[0]).toEqual(["[documentos] solicitar-subida error clase=ErrorDeFirestore"]);
    expect(JSON.stringify(j)).not.toMatch(/secreto|p1|owner/);
    err.mockRestore();
  });
  it("en el camino feliz y en los rechazos no se imprime nada con nombre ni ids", async () => {
    const espias = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    await pedir({ nombre: "Confidencial.pdf", bytes: 10 });
    sesion("anal");
    await pedir({ nombre: "Confidencial.pdf", bytes: 10 });
    const todo = espias.flatMap((e) => e.mock.calls.flat()).join(" ");
    expect(todo).not.toMatch(/Confidencial|p1|owner|anal/);
    espias.forEach((e) => e.mockRestore());
  });
});
