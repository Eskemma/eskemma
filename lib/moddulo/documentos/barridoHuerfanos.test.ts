// lib/moddulo/documentos/barridoHuerfanos.test.ts
// Barrido de objetos huérfanos con Firestore simulado y almacén en memoria. Cierra H-V163 y el AJUSTE B (nunca tocar una carpeta referenciada por una subida activa,
// y volver a comprobar Firestore justo antes de borrar).
import { beforeEach, describe, expect, it } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { barrerHuerfanos } from "./barridoHuerfanos";
import { HUERFANO_ANTIGUEDAD_MS } from "./constantes";
import { COLECCION_DOCUMENTOS, COLECCION_SUBIDAS, rutaDefinitiva, rutaSubida, type SubidaPendiente } from "./subidas";

const AHORA = Date.UTC(2026, 11, 24, 12, 0, 0);
const VIEJO = AHORA - HUERFANO_ANTIGUEDAD_MS - 1;
const NUEVO = AHORA - 1000;
const db = createMockAdminDb();
let alm = crearAlmacenMemoria(() => AHORA);
const P = "moddulo_projects/p1";
const SID = "b".repeat(32);
const DOCID = "d_" + "1".repeat(24);
const OTRO = "d_" + "2".repeat(24);
const lineas: string[] = [];
const sub = (o: Partial<SubidaPendiente> = {}): SubidaPendiente => ({ uid: "owner", nombre: "n.docx", bytesDeclarados: 1, estado: "pendiente", creadaEnMs: AHORA, expiraEnMs: AHORA + 60_000, leaseHastaMs: null, docId: null, ...o });
const correr = (extra: Record<string, unknown> = {}) =>
  barrerHuerfanos({ db: db as never, almacen: alm.almacen, proyectoId: "p1", uids: ["owner", "coco"], dueno: "owner", ahora: () => AHORA, registrar: (l) => lineas.push(l), ...extra });
const poner = (ruta: string, creadoMs: number) => alm.poner(ruta, Buffer.from("x"), creadoMs);

beforeEach(() => {
  db.reset({ [P]: { name: "P" } });
  alm = crearAlmacenMemoria(() => AHORA);
  lineas.length = 0;
});

describe("A) objetos provisionales sin registro", () => {
  it("borra el de más de 1 h SIN registro (de cualquier colaborador) y no el reciente", async () => {
    poner(rutaSubida("coco", "p1", SID), VIEJO);
    poner(rutaSubida("owner", "p1", "c".repeat(32)), NUEVO);
    const r = await correr();
    expect(r.borrados).toBe(1);
    expect(alm.existe(rutaSubida("coco", "p1", SID))).toBe(false);
    expect(alm.existe(rutaSubida("owner", "p1", "c".repeat(32)))).toBe(true);
  });
  it("NO borra uno que tiene registro de subida (aunque sea viejo): de eso se ocupa el barrido de expiradas", async () => {
    db.reset({ [P]: {}, [`${P}/${COLECCION_SUBIDAS}/${SID}`]: sub() });
    poner(rutaSubida("owner", "p1", SID), VIEJO);
    expect((await correr()).borrados).toBe(0);
    expect(alm.existe(rutaSubida("owner", "p1", SID))).toBe(true);
  });
  it("comprueba el registro JUSTO antes de borrar (si apareció, no lo borra)", async () => {
    poner(rutaSubida("owner", "p1", SID), VIEJO);
    // El registro aparece mientras se listaba.
    const original = alm.almacen.listar;
    alm.almacen.listar = async (...a) => {
      const r = await original(...a);
      db.reset({ ...db.snapshot(), [`${P}/${COLECCION_SUBIDAS}/${SID}`]: sub() });
      return r;
    };
    expect((await correr()).borrados).toBe(0);
    expect(alm.existe(rutaSubida("owner", "p1", SID))).toBe(true);
  });
  it("ignora nombres que no son un subidaId", async () => {
    poner("moddulo/owner/p1/documentos/subidas/raro.txt", VIEJO);
    expect((await correr()).borrados).toBe(0);
  });
});

describe("B) carpetas {docId}/ sin documento", () => {
  const carpeta = (docId: string, creado = VIEJO) => {
    poner(rutaDefinitiva("owner", "p1", docId, "original"), creado);
    poner(rutaDefinitiva("owner", "p1", docId, "texto.txt"), creado);
  };
  it("borra la carpeta vieja sin documento (original y texto)", async () => {
    carpeta(DOCID);
    const r = await correr();
    expect(r.borrados).toBe(1);
    expect(alm.rutas()).toEqual([]);
  });
  it("NO borra una carpeta con documento en Firestore", async () => {
    db.reset({ [P]: {}, [`${P}/${COLECCION_DOCUMENTOS}/${DOCID}`]: { docId: DOCID } });
    carpeta(DOCID);
    expect((await correr()).borrados).toBe(0);
    expect(alm.rutas()).toHaveLength(2);
  });
  it("NO borra una carpeta reciente (menos de 1 h): puede haber un registrar en curso; basta que UN archivo sea reciente", async () => {
    carpeta(DOCID, NUEVO);
    expect((await correr()).borrados).toBe(0);
    poner(rutaDefinitiva("owner", "p1", OTRO, "original"), VIEJO);
    poner(rutaDefinitiva("owner", "p1", OTRO, "texto.txt"), NUEVO);
    expect((await correr()).borrados).toBe(0);
  });
  it("AJUSTE B: NO borra una carpeta referenciada por una subida ACTIVA (pendiente o registrando vigente) aunque sea vieja y no tenga documento", async () => {
    for (const estado of ["pendiente", "registrando"] as const) {
      db.reset({ [P]: {}, [`${P}/${COLECCION_SUBIDAS}/${SID}`]: sub({ estado, docId: DOCID, leaseHastaMs: AHORA + 1 }) });
      alm = crearAlmacenMemoria(() => AHORA);
      carpeta(DOCID);
      expect((await correr()).borrados, estado).toBe(0);
      expect(alm.rutas()).toHaveLength(2);
    }
  });
  it("una subida que referencia el docId pero ya EXPIRÓ o está rechazada no protege la carpeta", async () => {
    db.reset({ [P]: {}, [`${P}/${COLECCION_SUBIDAS}/${SID}`]: sub({ docId: DOCID, expiraEnMs: AHORA - 1 }) });
    carpeta(DOCID);
    expect((await correr()).borrados).toBe(1);
    db.reset({ [P]: {}, [`${P}/${COLECCION_SUBIDAS}/${SID}`]: sub({ estado: "rechazada", docId: DOCID }) });
    carpeta(DOCID);
    expect((await correr()).borrados).toBe(1);
  });
  it("AJUSTE B (carrera): si el documento aparece DESPUÉS de la lista de ids y antes de borrar, no se borra", async () => {
    carpeta(DOCID);
    let llamadas = 0;
    const dbEspia = {
      ...db,
      collection: (n: string) => {
        const c = db.collection(n);
        return {
          ...c,
          doc: (id?: string) => {
            const r = c.doc(id);
            return {
              ...r,
              collection: (sub: string) => {
                const cc = r.collection(sub);
                if (sub !== COLECCION_DOCUMENTOS) return cc;
                return {
                  ...cc,
                  doc: (did?: string) => {
                    const rr = cc.doc(did);
                    return {
                      ...rr,
                      get: async () => {
                        llamadas++;
                        // En la comprobación de «justo antes de borrar» (posterior a la lista de ids) el documento YA existe.
                        if (llamadas === 1) db.reset({ ...db.snapshot(), [`${P}/${COLECCION_DOCUMENTOS}/${DOCID}`]: { docId: DOCID } });
                        return rr.get();
                      },
                    };
                  },
                };
              },
            };
          },
        };
      },
    } as never;
    const r = await barrerHuerfanos({ db: dbEspia, almacen: alm.almacen, proyectoId: "p1", uids: ["owner"], dueno: "owner", ahora: () => AHORA, registrar: () => undefined });
    expect(llamadas).toBeGreaterThanOrEqual(1);
    expect(r.borrados).toBe(0);
    expect(alm.rutas()).toHaveLength(2);
  });
  it("no toca `subidas/` ni nada que no sea una carpeta d_…", async () => {
    poner(rutaSubida("owner", "p1", SID), NUEVO);
    poner("moddulo/owner/p1/documentos/raro/original", VIEJO);
    expect((await correr()).borrados).toBe(0);
    expect(alm.rutas()).toHaveLength(2);
  });
});

describe("acotado y a prueba de fallos", () => {
  it("a lo más N elementos por pasada", async () => {
    for (let i = 0; i < 30; i++) poner(rutaSubida("owner", "p1", i.toString(16).padStart(32, "0")), VIEJO);
    const r = await correr({ maxElementos: 20 });
    expect(r.borrados).toBeLessThanOrEqual(20);
    expect(r.borrados).toBeGreaterThan(0);
  });
  it("se detiene al pasar el presupuesto de tiempo", async () => {
    for (let i = 0; i < 10; i++) poner(rutaSubida("owner", "p1", i.toString(16).padStart(32, "0")), VIEJO);
    let t = AHORA;
    const r = await barrerHuerfanos({ db: db as never, almacen: alm.almacen, proyectoId: "p1", uids: ["owner"], dueno: "owner", ahora: () => (t += 900), presupuestoMs: 2000, registrar: () => undefined });
    expect(r.borrados).toBeLessThan(4);
  });
  it("nunca lanza: un fallo del almacén se traga y deja solo la CLASE (nunca rutas ni ids)", async () => {
    poner(rutaSubida("owner", "p1", SID), VIEJO);
    alm.fallos.borrar = () => true;
    const r = await correr();
    expect(r.errores).toBeGreaterThan(0);
    expect(lineas.every((l) => /^\[documentos\] barrido huerfanos error clase=\w+$/.test(l))).toBe(true);
    expect(lineas.join("")).not.toMatch(/p1|owner|coco|bbbb|nombre/);
  });
  it("un listado que falla no impide la otra parte", async () => {
    carpetaVieja();
    const l = alm.almacen.listar;
    let n = 0;
    alm.almacen.listar = async (...a) => { if (n++ === 0) throw Object.assign(new Error("x"), { name: "ErrorDeListado" }); return l(...a); };
    const r = await correr({ uids: ["owner"] });
    expect(r.errores).toBe(1);
    expect(r.borrados).toBe(1);
    function carpetaVieja() { poner(rutaDefinitiva("owner", "p1", DOCID, "original"), VIEJO); }
  });
  it("solo toca el proyecto indicado", async () => {
    poner(rutaSubida("owner", "otro", SID), VIEJO);
    expect((await correr()).borrados).toBe(0);
  });
});

describe("proyectos con MUCHOS documentos (el barrido sí llega al huérfano)", () => {
  const idN = (i: number) => "d_" + i.toString(16).padStart(24, "0");
  const HUERFANA = "d_" + "f".repeat(24);
  function proyectoLleno(n: number) {
    const docs: Record<string, unknown> = { [P]: { name: "P" } };
    for (let i = 0; i < n; i++) {
      docs[`${P}/${COLECCION_DOCUMENTOS}/${idN(i)}`] = { docId: idN(i) };
      poner(rutaDefinitiva("owner", "p1", idN(i), "original"), VIEJO);
      poner(rutaDefinitiva("owner", "p1", idN(i), "texto.txt"), VIEJO);
    }
    db.reset(docs);
  }
  it("120 documentos legítimos (240 archivos) + 1 carpeta huérfana vieja que ordena la ÚLTIMA: se borra, y las legítimas ni se tocan", async () => {
    poner("moddulo/owner/p1/documentos/x", NUEVO); // ruido
    proyectoLleno(120);
    poner(rutaDefinitiva("owner", "p1", HUERFANA, "original"), VIEJO);
    poner(rutaDefinitiva("owner", "p1", HUERFANA, "texto.txt"), VIEJO);
    const r = await correr();
    expect(r.borrados).toBe(1);
    expect(r.listadoCortado).toBe(false);
    expect(alm.existe(rutaDefinitiva("owner", "p1", HUERFANA, "original"))).toBe(false);
    expect(alm.rutas().filter((x) => x.includes("/documentos/d_"))).toHaveLength(240);
  });
  it("LECTURAS de Firestore con 120 documentos y 1 huérfana: UNA lista de ids (120) + 1 comprobación del documento (no 2 por carpeta legítima)", async () => {
    proyectoLleno(120);
    poner(rutaDefinitiva("owner", "p1", HUERFANA, "original"), VIEJO);
    const antes = db.contadores().lecturas;
    await correr();
    const lecturas = db.contadores().lecturas - antes;
    expect(lecturas).toBe(121); // MEDIDO: 120 de la lista de ids + 1 comprobación del documento de la única candidata (la consulta de subidas devuelve 0 filas)
    // El diseño anterior habría hecho 2 por carpeta legítima: más de 240.
    expect(lecturas).toBeLessThan(240);
  });
  it("solo la carpeta CANDIDATA pasa por la comprobación individual del documento: 1 `get` de documento, no 121", async () => {
    proyectoLleno(120);
    poner(rutaDefinitiva("owner", "p1", HUERFANA, "original"), VIEJO);
    let gets = 0;
    const dbEspia = {
      ...db,
      collection: (n: string) => {
        const c = db.collection(n);
        return {
          ...c,
          doc: (id?: string) => {
            const r = c.doc(id);
            return { ...r, collection: (sub: string) => {
              const cc = r.collection(sub);
              if (sub !== COLECCION_DOCUMENTOS) return cc;
              return { ...cc, doc: (did?: string) => { const rr = cc.doc(did); return { ...rr, get: async () => { gets++; return rr.get(); } }; } };
            } };
          },
        };
      },
    } as never;
    await barrerHuerfanos({ db: dbEspia, almacen: alm.almacen, proyectoId: "p1", uids: ["owner"], dueno: "owner", ahora: () => AHORA, registrar: () => undefined });
    expect(gets).toBe(1);
  });
  it("sin ninguna carpeta candidata (todas con documento y nuevas) no se lee NADA de Firestore", async () => {
    proyectoLleno(120);
    for (const o of await alm.almacen.listar("moddulo/owner/p1/documentos/", 1000)) poner(o.ruta, NUEVO);
    const antes = db.contadores().lecturas;
    expect((await correr()).borrados).toBe(0);
    expect(db.contadores().lecturas - antes).toBe(0);
  });
  it("20+ subidas RECIENTES con registro delante de un objeto huérfano viejo: el tope cuenta solo lo borrado, así que llega al huérfano", async () => {
    const docs: Record<string, unknown> = { [P]: {} };
    for (let i = 0; i < 25; i++) {
      const id = i.toString(16).padStart(32, "0");
      docs[`${P}/${COLECCION_SUBIDAS}/${id}`] = sub();
      poner(rutaSubida("owner", "p1", id), NUEVO);
    }
    db.reset(docs);
    poner(rutaSubida("owner", "p1", "f".repeat(32)), VIEJO); // ordena después de las 25
    const r = await correr();
    expect(r.borrados).toBe(1);
    expect(alm.existe(rutaSubida("owner", "p1", "f".repeat(32)))).toBe(false);
    expect(alm.rutas().filter((x) => x.includes("/subidas/"))).toHaveLength(25);
  });
  it("25 objetos VIEJOS con registro (se dejan) delante de un huérfano viejo: tampoco gastan tope", async () => {
    const docs: Record<string, unknown> = { [P]: {} };
    for (let i = 0; i < 25; i++) {
      const id = i.toString(16).padStart(32, "0");
      docs[`${P}/${COLECCION_SUBIDAS}/${id}`] = sub();
      poner(rutaSubida("owner", "p1", id), VIEJO);
    }
    db.reset(docs);
    poner(rutaSubida("owner", "p1", "f".repeat(32)), VIEJO);
    const r = await correr({ maxElementos: 20 });
    expect(r.borrados).toBe(1);
  });
  it("el tope de elementos cuenta lo BORRADO: con maxElementos 2 y 5 huérfanas borra 2", async () => {
    db.reset({ [P]: {} });
    for (let i = 1; i <= 5; i++) {
      poner(rutaDefinitiva("owner", "p1", idN(i), "original"), VIEJO);
    }
    expect((await correr({ maxElementos: 2 })).borrados).toBe(2);
  });
  it("el listado de CARPETAS que vuelve lleno (500 objetos) también se declara", async () => {
    db.reset({ [P]: {} });
    for (let i = 0; i < 505; i++) poner(rutaDefinitiva("owner", "p1", idN(i), "original"), NUEVO);
    const r = await correr({ uids: [] });
    expect(r.listadoCortado).toBe(true);
    expect(r.borrados).toBe(0);
  });
  it("un listado que vuelve LLENO se declara (listadoCortado) y lo que se pudo ver se barre", async () => {
    db.reset({ [P]: {} });
    for (let i = 0; i < 6; i++) poner(rutaSubida("owner", "p1", i.toString(16).padStart(32, "0")), VIEJO);
    const original = alm.almacen.listar;
    alm.almacen.listar = (prefijo, max) => original(prefijo, Math.min(max, 6));
    const r = await correr({ uids: ["owner"] });
    expect(r.listadoCortado).toBe(false); // pidió 500 y devolvió 6: no está lleno
    alm.almacen.listar = async (prefijo) => (await original(prefijo, 1000)).slice(0, 500);
    for (let i = 10; i < 520; i++) poner(rutaSubida("owner", "p1", i.toString(16).padStart(32, "0")), NUEVO);
    expect((await correr({ uids: ["owner"] })).listadoCortado).toBe(true);
  });
});
