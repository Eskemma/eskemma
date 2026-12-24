// lib/moddulo/__tests__/fixtures/adminMocks.ts
// Mocks mínimos de adminDb/adminStorage — soportan EXACTAMENTE las
// cadenas de llamada que usan canal1/entregar y canal3/vincular:
//   adminDb.collection(x).doc(y).get()/.set()/.update()
//   adminDb.collection(x).doc(y).collection(z).doc(w).set()
//   adminStorage.bucket().file(x).exists()
// No pretende ser un mock genérico de todo el SDK de Firestore/Storage.

import { vi } from "vitest";
import type { SessionPayload } from "@/types/session.types";

// Confirmado por lectura de código (grep "session." en entregar/route.ts y
// vincular/route.ts): ambos handlers SOLO leen session.uid — ningún otro
// campo de SessionPayload (email, role, subscriptionPlan, etc.) se usa en
// ninguno de los 2 archivos. Este tipo declara solo lo que realmente se
// lee. Si un handler futuro empieza a leer otro campo, agregarlo aquí
// explícitamente (nunca extender a SessionPayload completo "por si acaso").
export interface MockSessionPayload {
  uid: string;
}

// Único punto de conversión MockSessionPayload → SessionPayload (el tipo
// real que exige getSessionFromRequest). Los tests llaman esto en vez de
// castear inline — MockSessionPayload es, a propósito, un subconjunto de
// SessionPayload, así que TypeScript no lo acepta por asignación
// estructural directa; se resuelve aquí una sola vez, documentado, en vez
// de con `as never`/`as unknown` repetido en cada test.
export function mockSessionPayload(session: MockSessionPayload): SessionPayload {
  return session as unknown as SessionPayload;
}

// 7b-7 — validación de `undefined` como la del SDK REAL (@google-cloud/firestore 7.x). El Admin SDK
// rechaza `undefined` en cualquier nivel de un documento salvo que se active `ignoreUndefinedProperties`,
// y `lib/firebase-admin.ts` no lo activa. El mock permisivo de siempre lo aceptaba, así que un
// `resultadoId: undefined` pasó todas las pruebas y rompió en producción (N2). Con `rechazarUndefined()`
// (opt-in) set/update/add (sueltos, en batch y en transacción) lanzan el MISMO mensaje, con la ruta de
// campo en el mismo formato (segmentos que no son identificadores —claves con puntos, índices de
// arreglo— entre comillas invertidas). Una prueba de contrato (adminMocks.test.ts) compara este
// mensaje con el del SDK real para que el mock no se desvíe.
const SEGMENTO_SIMPLE = /^[_a-zA-Z][_a-zA-Z0-9]*$/;
const segmentoDeCampo = (s: string) => (SEGMENTO_SIMPLE.test(s) ? s : `\`${s}\``);

function rutaConUndefined(valor: unknown, ruta: string[]): string[] | null {
  if (valor === undefined) return ruta;
  if (Array.isArray(valor)) {
    for (let i = 0; i < valor.length; i++) {
      const r = rutaConUndefined(valor[i], [...ruta, String(i)]);
      if (r) return r;
    }
    return null;
  }
  // Solo objetos planos: los sentinelas de FieldValue y las fechas no se recorren.
  if (valor !== null && typeof valor === "object" && Object.getPrototypeOf(valor) === Object.prototype) {
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      const r = rutaConUndefined(v, [...ruta, k]);
      if (r) return r;
    }
  }
  return null;
}

/** Lanza como el SDK real si `data` contiene `undefined` (en cualquier nivel). */
export function validarSinUndefined(data: unknown, modo: "set" | "update"): void {
  const ruta = rutaConUndefined(data, []);
  if (!ruta) return;
  const campo = ruta.map(segmentoDeCampo).join(".");
  const detalle = `Cannot use "undefined" as a Firestore value (found in field "${campo}"). If you want to ignore undefined values, enable \`ignoreUndefinedProperties\`.`;
  if (modo === "update") {
    throw new Error(
      `Update() requires either a single JavaScript object or an alternating list of field/value pairs that can be followed by an optional precondition. Value for argument "dataOrField" is not a valid Firestore value. ${detalle}`
    );
  }
  throw new Error(`Value for argument "data" is not a valid Firestore document. ${detalle}`);
}

export function createMockAdminDb(initialDocs: Record<string, unknown> = {}) {
  let store = new Map<string, unknown>(Object.entries(initialDocs));
  // Bitácora de TODAS las llamadas a update() (ruta del documento + argumento tal cual), para poder
  // asertar QUÉ se mandó a Firestore (rutas con punto incluidas) y no solo el estado resultante:
  // el mock aplica un merge superficial con las claves literales, sin interpretar rutas con punto.
  let updateLog: Array<{ path: string; data: Record<string, unknown> }> = [];

  // 7b-1 — bitácora de delete() y de batches, y modo ATÓMICO opt-in (ver `atomico()` abajo).
  let deleteLog: string[] = [];
  let batchesCommitted = 0;
  let batchCommitFalla = false;
  let rutasQueFallan = new Set<string>();
  let modoAtomico = false;
  let actualizacionesEstrictas = false;
  let rechazaUndefined = false;
  // C1a — contadores opt-in (aditivos): lecturas de documentos, escrituras (set/update/create) y borrados efectivamente aplicados.
  let lecturasN = 0;
  let escriturasN = 0;
  let borradosN = 0;
  // C4c-0b-3 — opt-in (aditivo): bitácora del ORDEN de las operaciones de la última transacción atómica y, con
  // `ordenEstricto()`, rechazo de una lectura después de una escritura (Firestore real la rechaza; el mock no lo hacía).
  let ordenEstrictoTx = false;
  let ordenTxLog: string[] = [];
  const rutaDe = (ref: unknown) => (ref as { path?: unknown })?.path;
  const chequeaUndefined = (data: unknown, modo: "set" | "update") => {
    if (rechazaUndefined) validarSinUndefined(data, modo);
  };

  let autoIdCounter = 0;

  interface DocRef {
    id: string;
    path: string;
    get: () => Promise<{ id: string; exists: boolean; data: () => unknown; ref: DocRef }>;
    set: (data: unknown) => Promise<void>;
    create: (data: unknown) => Promise<void>;
    update: (data: Record<string, unknown>) => Promise<void>;
    delete: () => Promise<void>;
    collection: (name: string) => ReturnType<typeof collectionRef>;
  }

  type Escritura =
    | { tipo: "set"; ref: DocRef; data: unknown }
    | { tipo: "create"; ref: DocRef; data: unknown }
    | { tipo: "update"; ref: DocRef; data: Record<string, unknown> }
    | { tipo: "delete"; ref: DocRef };

  // Aplica un lote de escrituras TODO O NADA (modelo de WriteBatch/transacción de Firestore):
  // si una escritura falla —ruta marcada con failUpdateOn, o update() de un documento que no
  // existe (NOT_FOUND real)— no se aplica ninguna. Esto MODELA la garantía; no la demuestra.
  function aplicarLote(escrituras: Escritura[]): void {
    const creadasEnElLote = new Set<string>();
    for (const e of escrituras) {
      if (rutasQueFallan.has(e.ref.path)) throw new Error(`mock: escritura fallida en ${e.ref.path}`);
      if (e.tipo === "update" && !store.has(e.ref.path)) {
        throw new Error(`mock: NOT_FOUND al hacer update() de ${e.ref.path}`);
      }
      // create(): falla si el documento ya existe (como Firestore real, ALREADY_EXISTS); todo o nada.
      if (e.tipo === "create") {
        if (store.has(e.ref.path) || creadasEnElLote.has(e.ref.path)) {
          throw new Error(`mock: ALREADY_EXISTS al hacer create() de ${e.ref.path}`);
        }
        creadasEnElLote.add(e.ref.path);
      }
    }
    for (const e of escrituras) {
      if (e.tipo === "set" || e.tipo === "create") {
        escriturasN++;
        store.set(e.ref.path, e.data);
      } else if (e.tipo === "update") {
        escriturasN++;
        updateLog.push({ path: e.ref.path, data: e.data });
        store.set(e.ref.path, { ...(store.get(e.ref.path) as object ?? {}), ...e.data });
      } else {
        borradosN++;
        deleteLog.push(e.ref.path);
        store.delete(e.ref.path);
      }
    }
  }

  function docRef(path: string): DocRef {
    const ref: DocRef = {
      id: path.split("/").at(-1) as string,
      path,
      get: vi.fn(async () => {
        lecturasN++;
        return {
        id: path.split("/").at(-1) as string,
        exists: store.has(path),
        data: () => store.get(path),
        ref,
        };
      }),
      set: vi.fn(async (data: unknown) => {
        chequeaUndefined(data, "set");
        escriturasN++;
        store.set(path, data);
      }),
      create: vi.fn(async (data: unknown) => {
        chequeaUndefined(data, "set");
        if (rutasQueFallan.has(path)) throw new Error(`mock: escritura fallida en ${path}`);
        if (store.has(path)) throw new Error(`mock: ALREADY_EXISTS al hacer create() de ${path}`);
        escriturasN++;
        store.set(path, data);
      }),
      update: vi.fn(async (data: Record<string, unknown>) => {
        chequeaUndefined(data, "update");
        if (rutasQueFallan.has(path)) throw new Error(`mock: escritura fallida en ${path}`);
        if (actualizacionesEstrictas && !store.has(path)) throw new Error(`mock: NOT_FOUND al hacer update() de ${path}`);
        updateLog.push({ path, data });
        escriturasN++;
        store.set(path, { ...(store.get(path) as object ?? {}), ...data });
      }),
      delete: vi.fn(async () => {
        if (rutasQueFallan.has(path)) throw new Error(`mock: escritura fallida en ${path}`);
        borradosN++;
        deleteLog.push(path);
        store.delete(path);
      }),
      collection: (name: string) => collectionRef(`${path}/${name}`),
    };
    return ref;
  }

  function collectionRef(path: string) {
    return {
      // Sin id → id automático, como el `.doc()` real de Firestore.
      doc: (id?: string) => docRef(`${path}/${id ?? `auto-${++autoIdCounter}`}`),
      // add(data) → crea un doc con id automático y devuelve su ref (get()/id),
      // como el `.add()` real. createProject lo usa.
      add: vi.fn(async (data: unknown) => {
        const ref = docRef(`${path}/auto-${++autoIdCounter}`);
        await ref.set(data);
        return ref;
      }),
      where: (field: string, op: OperadorWhere, value: unknown) => queryRef(path, [[field, value, op]]),
      // Lista los hijos directos (sin filtros) — lo usa el candado de reemplazo del dvs
      // para leer f3Resultados, también dentro de una transacción (tx.get(coleccion)).
      get: () => queryRef(path, []).get(),
      // 1a-1b (aditivo): `listDocuments()` devuelve las referencias de los hijos directos (cuenta como lectura de cada uno, como el costo real).
      listDocuments: async () => {
        const ids = [...store.keys()].filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes("/"));
        lecturasN += ids.length;
        return ids.map((k) => docRef(k));
      },
    };
  }

  // Soporta where(campo, "==", valor) encadenado + orderBy(campo, dir) + limit(n) +
  // get() sobre los hijos directos de la colección — lo que usa pestel/project POST en
  // su dedup y listUserProjects (papelera, 26-09-28). No pretende cubrir el resto de
  // operadores de Firestore.
  // C4a-1 (aditivo): `startAfter(valor)` (cursor sobre el campo del `orderBy`, excluye el propio valor) y
  // `select(...campos)` (máscara de campos: el documento devuelto solo trae esos campos; NO baja las lecturas
  // contadas, igual que Firestore real). El orden compara Timestamp reales por milisegundos.
  const comparar = (a: unknown, b: unknown): number => {
    const ms = (v: unknown) =>
      v !== null && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function"
        ? (v as { toMillis: () => number }).toMillis()
        : v;
    const av = ms(a) as string | number;
    const bv = ms(b) as string | number;
    return av === bv ? 0 : av < bv ? -1 : 1;
  };
  // C1a-1a (aditivo): operadores de comparación (`<`, `<=`, `>`, `>=`) e `in`; el `==` de siempre queda igual.
  type OperadorWhere = "==" | "<" | "<=" | ">" | ">=" | "in";
  const cumpleWhere = (valor: unknown, op: OperadorWhere, esperado: unknown): boolean => {
    if (op === "==") return valor === esperado;
    if (op === "in") return Array.isArray(esperado) && esperado.includes(valor);
    if (valor === undefined || valor === null) return false;
    const c = comparar(valor, esperado);
    return op === "<" ? c < 0 : op === "<=" ? c <= 0 : op === ">" ? c > 0 : c >= 0;
  };
  function queryRef(
    path: string,
    clauses: [string, unknown, OperadorWhere?][],
    order?: { field: string; dir: "asc" | "desc" },
    limitN?: number,
    cursor?: { valor: unknown },
    campos?: string[]
  ) {
    const self = {
      where: (field: string, op: OperadorWhere, value: unknown) =>
        queryRef(path, [...clauses, [field, value, op]], order, limitN, cursor, campos),
      orderBy: (field: string, dir: "asc" | "desc" = "asc") => queryRef(path, clauses, { field, dir }, limitN, cursor, campos),
      limit: (n: number) => queryRef(path, clauses, order, n, cursor, campos),
      startAfter: (valor: unknown) => queryRef(path, clauses, order, limitN, { valor }, campos),
      select: (...fields: string[]) => queryRef(path, clauses, order, limitN, cursor, fields),
      get: vi.fn(async () => {
        let docs = [...store.entries()]
          .filter(([p]) => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes("/"))
          .filter(([, data]) =>
            clauses.every(([f, v, op]) => cumpleWhere((data as Record<string, unknown> | undefined)?.[f], op ?? "==", v))
          )
          .map(([p, data]) => ({ id: p.split("/").at(-1) as string, data: () => data, ref: docRef(p) }));
        if (order) {
          const { field, dir } = order;
          docs = [...docs].sort((a, b) => {
            const cmp = comparar(
              (a.data() as Record<string, unknown> | undefined)?.[field],
              (b.data() as Record<string, unknown> | undefined)?.[field]
            );
            return dir === "asc" ? cmp : -cmp;
          });
        }
        if (cursor && order) {
          const { field, dir } = order;
          docs = docs.filter((d) => {
            const c = comparar((d.data() as Record<string, unknown> | undefined)?.[field], cursor.valor);
            return dir === "asc" ? c > 0 : c < 0;
          });
        }
        if (limitN != null) docs = docs.slice(0, limitN);
        if (campos) {
          docs = docs.map((d) => ({
            id: d.id,
            ref: d.ref,
            data: () => {
              const full = d.data() as Record<string, unknown> | undefined;
              if (!full) return full;
              return Object.fromEntries(campos.filter((c) => c in full).map((c) => [c, full[c]]));
            },
          }));
        }
        lecturasN += docs.length;
        return { empty: docs.length === 0, docs };
      }),
    };
    return self;
  }

  const collection = vi.fn((name: string) => collectionRef(name));
  // runTransaction: por DEFECTO mínimo (get/set/update delegan en el ref, sin aislamiento ni
  // reintentos — solo permite probar la lógica de lectura-modificación-escritura). Con
  // `atomico(true)` (opt-in, 7b-1) las escrituras quedan en búfer y se aplican TODO O NADA solo si
  // el callback termina bien. Las pruebas que ya existían no lo activan: su semántica no cambia.
  const runTransaction = vi.fn(
    async <T>(
      fn: (tx: {
        get: (ref: DocRef) => ReturnType<DocRef["get"]>;
        set: (ref: DocRef, data: unknown) => Promise<void>;
        create: (ref: DocRef, data: unknown) => Promise<void>;
        update: (ref: DocRef, data: Record<string, unknown>) => Promise<void>;
        delete: (ref: DocRef) => Promise<void>;
      }) => Promise<T>
    ): Promise<T> => {
      if (!modoAtomico) {
        return fn({
          get: (ref) => ref.get(),
          set: (ref, data) => ref.set(data),
          create: (ref, data) => ref.create(data),
          update: (ref, data) => ref.update(data),
          delete: (ref) => ref.delete(),
        });
      }
      const buffer: Escritura[] = [];
      ordenTxLog = [];
      const anota = (op: string, ref: unknown) => ordenTxLog.push(`${op} ${typeof rutaDe(ref) === "string" ? rutaDe(ref) : "consulta"}`);
      const resultado = await fn({
        get: (ref) => {
          anota("get", ref);
          if (ordenEstrictoTx && buffer.length > 0) {
            return Promise.reject(new Error("mock: lectura después de una escritura en la transacción (Firestore real la rechaza)"));
          }
          return ref.get();
        },
        set: async (ref, data) => {
          anota("set", ref);
          chequeaUndefined(data, "set");
          buffer.push({ tipo: "set", ref, data });
        },
        create: async (ref, data) => {
          anota("create", ref);
          chequeaUndefined(data, "set");
          buffer.push({ tipo: "create", ref, data });
        },
        update: async (ref, data) => {
          anota("update", ref);
          chequeaUndefined(data, "update");
          buffer.push({ tipo: "update", ref, data });
        },
        delete: async (ref) => {
          anota("delete", ref);
          buffer.push({ tipo: "delete", ref });
        },
      });
      aplicarLote(buffer);
      return resultado;
    }
  );
  // WriteBatch: las operaciones se acumulan y SOLO se aplican en commit() (todo o nada).
  const batch = vi.fn(() => {
    const buffer: Escritura[] = [];
    return {
      set: (ref: DocRef, data: unknown) => {
        chequeaUndefined(data, "set");
        buffer.push({ tipo: "set", ref, data });
      },
      create: (ref: DocRef, data: unknown) => {
        chequeaUndefined(data, "set");
        buffer.push({ tipo: "create", ref, data });
      },
      update: (ref: DocRef, data: Record<string, unknown>) => {
        chequeaUndefined(data, "update");
        buffer.push({ tipo: "update", ref, data });
      },
      delete: (ref: DocRef) => void buffer.push({ tipo: "delete", ref }),
      commit: vi.fn(async () => {
        if (batchCommitFalla) {
          batchCommitFalla = false;
          throw new Error("mock: commit del batch fallido");
        }
        aplicarLote(buffer);
        batchesCommitted++;
      }),
    };
  });
  // C4a-1 (aditivo): `db.getAll(...refs)` como el de Firestore Admin: un snapshot por ref (1 lectura contada por
  // documento, exista o no), en el mismo orden. El último argumento puede ser `{ fieldMask: [...] }`.
  const getAll = vi.fn(async (...args: unknown[]) => {
    const ultimo = args[args.length - 1] as { fieldMask?: string[] } | DocRef | undefined;
    const opciones = ultimo && !("path" in (ultimo as object)) ? (ultimo as { fieldMask?: string[] }) : undefined;
    const refs = (opciones ? args.slice(0, -1) : args) as DocRef[];
    const mascara = opciones?.fieldMask;
    const salida = [];
    for (const ref of refs) {
      const snap = await ref.get();
      salida.push(
        mascara
          ? {
              ...snap,
              data: () => {
                const full = snap.data() as Record<string, unknown> | undefined;
                if (!full) return full;
                // 0b-4b (aditivo): una ruta con puntos («contenido.kind») devuelve solo esa rama anidada, como Firestore.
                const out: Record<string, unknown> = {};
                for (const campo of mascara) {
                  const partes = campo.split(".");
                  let origen: unknown = full;
                  for (const parte of partes) {
                    origen = origen !== null && typeof origen === "object" ? (origen as Record<string, unknown>)[parte] : undefined;
                  }
                  if (origen === undefined) continue;
                  let destino = out;
                  partes.slice(0, -1).forEach((parte) => {
                    destino = (destino[parte] ??= {}) as Record<string, unknown>;
                  });
                  destino[partes[partes.length - 1]] = origen;
                }
                return out;
              },
            }
          : snap
      );
    }
    return salida;
  });
  return {
    collection,
    getAll,
    runTransaction,
    batch,
    /** Reemplaza el estado en memoria — usar en beforeEach/cada test. */
    reset(newDocs: Record<string, unknown> = {}) {
      store = new Map(Object.entries(newDocs));
      updateLog = [];
      deleteLog = [];
      batchesCommitted = 0;
      batchCommitFalla = false;
      rutasQueFallan = new Set();
      modoAtomico = false;
      actualizacionesEstrictas = false;
      rechazaUndefined = false;
      lecturasN = 0;
      escriturasN = 0;
      borradosN = 0;
      ordenEstrictoTx = false;
      ordenTxLog = [];
    },
    /** C1b-3a: siembra/reemplaza UN documento sin tocar bitácoras ni contadores (reset() los borra). */
    seed(path: string, doc: unknown) {
      store.set(path, doc);
    },
    /** C1a: contadores de lecturas de documentos, escrituras (set/update/create) y borrados aplicados desde el último reset. */
    contadores(): { lecturas: number; escrituras: number; borrados: number } {
      return { lecturas: lecturasN, escrituras: escriturasN, borrados: borradosN };
    },
    /** Opt-in (7b-7): set/update/add rechazan `undefined` con el mensaje del SDK real, como Firestore Admin. */
    rechazarUndefined(activo = true) {
      rechazaUndefined = activo;
    },
    /**
     * C4c-0b-3 — opt-in (requiere `atomico()`): una lectura después de una escritura dentro de la transacción la rechaza,
     * como Firestore real. Sin activarlo, nada cambia.
     */
    ordenEstricto(activo = true) {
      ordenEstrictoTx = activo;
    },
    /** C4c-0b-3 — orden de las operaciones de la ÚLTIMA transacción atómica («get ruta», «create ruta», «update ruta»…). */
    ordenTransaccion(): string[] {
      return [...ordenTxLog];
    },
    /** Opt-in: las transacciones aplican sus escrituras en búfer, todo o nada (7b-1). */
    atomico(activo = true) {
      modoAtomico = activo;
    },
    /** Opt-in: el update() SUELTO de un documento inexistente falla (NOT_FOUND), como en Firestore real. */
    estricto(activo = true) {
      actualizacionesEstrictas = activo;
    },
    /** Hace que toda escritura sobre `path` (update/delete directo, batch o transacción) falle. */
    failUpdateOn(path: string) {
      rutasQueFallan.add(path);
    },
    /** El próximo commit() de un batch lanza y no aplica nada. */
    failNextBatchCommit() {
      batchCommitFalla = true;
    },
    /** Rutas de documentos borrados con delete() desde el último reset. */
    deletes(): string[] {
      return [...deleteLog];
    },
    /** Cuántos batches se confirmaron con éxito desde el último reset. */
    batchesCommitted(): number {
      return batchesCommitted;
    },
    /** Todas las llamadas a update() desde el último reset (path + argumento literal). */
    updates(): Array<{ path: string; data: Record<string, unknown> }> {
      return updateLog.map((u) => ({ path: u.path, data: u.data }));
    },
    /** Estado actual en memoria (path → documento) — para asertar escrituras. */
    snapshot(): Record<string, unknown> {
      return Object.fromEntries(store);
    },
  };
}

export function createMockAdminStorage(existingPaths: string[] = [], opciones: { conMetadatosYBorrado?: boolean } = {}) {
  let existing = new Set(existingPaths);
  // Corte de adjuntos (aditivo y OPT-IN, para no cambiar la forma del objeto que ya inspeccionan otras pruebas): metadatos con tamaño
  // y borrado, para las rutas que revisan el tamaño antes de descargar y borran lo subido cuando rechazan un envío. Por omisión
  // cada archivo pesa 1 000 bytes.
  let sizes = new Map<string, number>();
  let borrados: string[] = [];
  const file = vi.fn((path: string) => ({
    exists: vi.fn(async () => [existing.has(path)]),
    ...(opciones.conMetadatosYBorrado
      ? {
          getMetadata: vi.fn(async () => [{ size: String(sizes.get(path) ?? 1000) }]),
          delete: vi.fn(async () => {
            borrados.push(path);
            return [{}];
          }),
        }
      : {}),
  }));
  const bucket = vi.fn(() => ({ file }));
  return {
    bucket,
    reset(newExistingPaths: string[] = []) {
      existing = new Set(newExistingPaths);
      sizes = new Map();
      borrados = [];
    },
    setSize(path: string, bytes: number) {
      sizes.set(path, bytes);
    },
    deleted: () => [...borrados],
  };
}
