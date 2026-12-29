// lib/moddulo/documentos/gestionDocumentos.invariantes.test.ts
// 1a-2a / 1a-2b — PRUEBA DE INVARIANTES (H-V165). Secuencias DETERMINISTAS (PRNG con semilla, sin red, sin reloj) de subir, quitar, restaurar, poner como actual, usar/no usar, ELIMINAR y
// ELIMINAR CON FALLO DE STORAGE seguido de reintento (1a-2b) sobre 5 nombres,
// con Firestore simulado todo-o-nada y un almacén en memoria. TRAS CADA PASO se comprueba:
//   1. el resumen guardado = el recuento real (visibles = vigentes, total = todos);
//   2. a lo más UNA versión vigente por nombre;
//   3. ningún objeto huérfano ni documento sin objetos (todo documento tiene `original` y, si tiene texto, `texto.txt`; todo objeto de `documentos/{docId}/` es de un documento; ninguno
//      queda en `subidas/`);
//   4. visibles ≤ 40 y total ≤ 120;
//   5. `documentosUsables` ⊆ vigentes con «usar» encendido;
//   6. TODA versión es alcanzable desde la lista (en `documentos` como actual o dentro de sus `versiones`, o en `quitados`): ninguna queda invisible (ajuste 1);
//   7. una operación que no sea subir ni eliminar nunca cambia el total;
//   8. (1a-2b) las lápidas no cuentan en el resumen, no salen en la lista ni en `documentosUsables`, y NINGUNA sobrevive a un paso (tras un fallo de Storage y su reintento: cero lápidas y
//      cero objetos del nombre); mientras existe una, tiene su constancia;
//   9. (1a-2b) ninguna subida consumida apunta a un documento inexistente, y hay constancia de lo eliminado SOLO si no hay un documento vivo con ese id (volver a subir el mismo contenido la borra).
// Para ir rápido la ingesta es un doble determinista (la real ya la prueban registrarDocumento.test.ts y el resto); `registrar` y la gestión SON las reales.
// Variante CORTA en la suite normal; con INVARIANTES_LARGO=1 corre la LARGA (más secuencias y más pasos). Al fallar imprime la semilla y el paso.
import { describe, expect, it } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { TOPES_PROYECTO, VIGENCIA_SUBIDA_MS } from "./constantes";
import { eliminarDocumento } from "./eliminarDocumento";
import { gestionarDocumento, listarDocumentos } from "./gestionDocumentos";
import type { ResultadoIngesta } from "./ingerir";
import { registrarSubida, type PuntoDeCaida } from "./registrarDocumento";
import { resumenDeDocumentos } from "./resumen";
import { crearSemaforo } from "./semaforo";
import { rutaDefinitiva, rutaSubida } from "./subidas";
import { documentosUsables } from "./usables";
import { docIdDeHuella, huellaDeBytes } from "./versiones";

const LARGO = process.env.INVARIANTES_LARGO === "1";
// El simulador de Firestore crea un `vi.fn` por llamada y vitest los retiene todos: por eso la variante larga es la del plan (200 secuencias de 40 pasos + 20 intercaladas) y no más: con 400 de 50 se agota la memoria.
const SECUENCIAS = LARGO ? 200 : 120;
const PASOS = LARGO ? 40 : 30;
const INTERCALADAS = 20; // secuencias en las que una operación se mete en medio de `registrar` (justo antes de su transacción 2)
const TIEMPO_MAX = LARGO ? 300_000 : 120_000;
const NOMBRES = 5;
const CONTENIDOS = 5; // por nombre: máx. 5 versiones → nunca se llega a un tope (esos rechazos dejan archivos por diseño y los prueba registrarDocumento.test.ts)

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ingesta determinista: el contenido «SCAN …» es un escaneo guardado (sin texto); lo demás, texto leído. */
const ingerirDoble = async (b: Buffer): Promise<ResultadoIngesta> => {
  const t = b.toString("utf8");
  const escaneo = t.startsWith("SCAN");
  return { ok: true, tipo: escaneo ? "pdf" : "txt", estado: escaneo ? "escaneo_pendiente" : "listo", texto: escaneo ? "" : t, chars: escaneo ? 0 : t.length, tokens: escaneo ? 0 : 5, paginas: escaneo ? 2 : undefined, avisos: [], omitido: false } as unknown as ResultadoIngesta;
};

/** Cobertura REAL de las secuencias (se afirma al final: que no pasen «en vacío»). */
const cobertura = { eliminadas: 0, conFalloYReintento: 0, reRegistradas: 0, registrar409: 0, coconegado: 0 };
const P = "moddulo_projects/p1";
const T0 = Date.UTC(2026, 11, 28, 12, 0, 0);

async function correrSecuencia(semilla: number, intercalar: boolean, sabotaje?: "resumen" | "huerfano" | "sin_original" | "lapida_colgada" | "constancia_de_vivo"): Promise<void> {
  const rnd = mulberry32(semilla);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const db = createMockAdminDb();
  db.reset({ [P]: { name: "Proyecto", userId: "owner", collaborators: [{ uid: "owner", role: "owner" }, { uid: "coco", role: "co-consultant" }] } });
  db.atomico(true);
  db.rechazarUndefined(true);
  const alm = crearAlmacenMemoria(() => T0);
  let contadorSubidas = 0;
  /** docIds que esta secuencia eliminó (y no volvió a registrar). */
  const eliminadosModelo = new Set<string>();
  const falla = (paso: number, que: string): never => {
    throw new Error(`INVARIANTE ROTO (semilla ${semilla}, paso ${paso}${intercalar ? ", intercalada" : ""}): ${que}`);
  };

  const docs = () => Object.entries(db.snapshot() as Record<string, any>).filter(([k]) => k.startsWith(`${P}/documentos/d_`)).map(([k, v]) => ({ ...v, docId: k.split("/").pop() as string }));
  const resumen = () => (db.snapshot() as Record<string, any>)[`${P}/documentosResumen/actual`] ?? { visibles: 0, total: 0 };

  async function comprobar(paso: number, totalAntes: number | null, opciones: { lapidas?: boolean } = {}) {
    const dsTodos = docs();
    // Una LÁPIDA solo puede existir a mitad de una eliminación con fallo (y se comprueba aparte); ninguna sobrevive a un paso.
    const lapidas = dsTodos.filter((d) => d.estado === "eliminando");
    if (lapidas.length > 0 && !opciones.lapidas) falla(paso, "quedó una lápida al terminar el paso");
    const ds = dsTodos.filter((d) => d.estado !== "eliminando");
    const real = resumenDeDocumentos(dsTodos);
    const r = resumen();
    if (r.visibles !== real.visibles || r.total !== real.total) falla(paso, `resumen ${JSON.stringify(r)} ≠ recuento ${JSON.stringify(real)}`);
    const vigPorNombre = new Map<string, number>();
    for (const d of ds) if (d.estado === "vigente") vigPorNombre.set(d.nombreClave, (vigPorNombre.get(d.nombreClave) ?? 0) + 1);
    for (const [n, c] of vigPorNombre) if (c > 1) falla(paso, `dos vigentes en «${n}»`);
    if (real.visibles > TOPES_PROYECTO.visibles || real.total > TOPES_PROYECTO.total) falla(paso, "topes");
    // Objetos: ni huérfanos ni documentos sin objetos; nada en subidas/.
    const objetos = await alm.almacen.listar("moddulo/owner/p1/documentos/", 100000);
    const rutas = new Set(objetos.map((o) => o.ruta));
    const idsDocs = new Set(dsTodos.map((d) => d.docId));
    for (const ruta of rutas) {
      if (ruta.startsWith("moddulo/owner/p1/documentos/subidas/")) falla(paso, "objeto provisional sin limpiar");
      const m = /\/documentos\/(d_[0-9a-f]{24})\/(original|texto\.txt)$/.exec(ruta);
      if (!m || !idsDocs.has(m[1])) falla(paso, "objeto huérfano");
    }
    for (const d of ds) {
      if (!rutas.has(rutaDefinitiva("owner", "p1", d.docId, "original"))) falla(paso, "documento sin su original");
      if (d.tieneTexto && !rutas.has(rutaDefinitiva("owner", "p1", d.docId, "texto.txt"))) falla(paso, "documento con texto sin texto.txt");
    }
    // Usables.
    for (const u of documentosUsables(ds)) if (u.estado !== "vigente" || u.usar === false) falla(paso, "usable que no es vigente o está apagado");
    // Alcanzable desde la lista.
    const lista = (await listarDocumentos({ proyectoId: "p1", uid: "owner" }, { db: db as never })).body as any;
    const vistos = new Map<string, number>();
    const ver = (docId: string) => vistos.set(docId, (vistos.get(docId) ?? 0) + 1);
    for (const f of lista.documentos) { ver(f.docId); for (const v of f.versiones) ver(v.docId); }
    for (const q of lista.quitados) for (const v of q.versiones) ver(v.docId);
    for (const d of ds) if (vistos.get(d.docId) !== 1) falla(paso, `una versión no es alcanzable desde la lista (o sale dos veces)`);
    for (const l of lapidas) if (vistos.has(l.docId)) falla(paso, "una lápida sale en la lista");
    for (const u of documentosUsables(dsTodos)) if (lapidas.some((l) => l.docId === u.docId)) falla(paso, "una lápida es usable");
    // Constancias (1a-2b): una por lo eliminado, y NINGUNA de un documento vivo.
    const claves = Object.keys(db.snapshot() as Record<string, unknown>);
    const constancias = new Set(claves.filter((k) => k.startsWith(`${P}/documentosEliminados/`)).map((k) => k.split("/").pop() as string));
    const vivosIds = new Set(ds.map((d) => d.docId));
    for (const c of constancias) if (vivosIds.has(c)) falla(paso, "constancia de un documento vivo");
    for (const l of lapidas) if (!constancias.has(l.docId)) falla(paso, "lápida sin constancia");
    for (const e of eliminadosModelo) if (!vivosIds.has(e) && !constancias.has(e)) falla(paso, "eliminado sin constancia");
    // Ninguna subida consumida apunta a un documento inexistente.
    for (const [k, v] of Object.entries(db.snapshot() as Record<string, any>)) {
      if (k.startsWith(`${P}/documentosSubidas/`) && v.estado === "consumida" && v.docId && !idsDocs.has(v.docId)) falla(paso, "subida consumida apunta a un documento inexistente");
    }
    if (totalAntes !== null && real.total !== totalAntes) falla(paso, "una operación que no era subir cambió el total");
  }

  async function subir(paso: number) {
    const nombre = Math.floor(rnd() * NOMBRES);
    const k = Math.floor(rnd() * CONTENIDOS);
    const escaneo = rnd() < 0.15;
    const bytes = Buffer.from(`${escaneo ? "SCAN" : "TXT"} ${nombre} ${k}`);
    const subidaId = (contadorSubidas++).toString(16).padStart(32, "0");
    await db.collection("moddulo_projects").doc("p1").collection("documentosSubidas").doc(subidaId).set({
      uid: "owner", nombre: `Nombre ${nombre}.txt`, bytesDeclarados: bytes.length, estado: "pendiente", creadaEnMs: T0, expiraEnMs: T0 + VIGENCIA_SUBIDA_MS, leaseHastaMs: null, docId: null,
    });
    alm.poner(rutaSubida("owner", "p1", subidaId), bytes);
    // Intercalada: una operación se mete JUSTO ANTES de la transacción 2 de este `registrar`.
    let metida = false;
    const punto = intercalar
      ? async (n: PuntoDeCaida) => {
          if (n === "texto_escrito" && !metida && rnd() < 0.7) { metida = true; await operar(paso, false); }
        }
      : undefined;
    const r = await registrarSubida(
      { proyectoId: "p1", uid: "owner", subidaId },
      { db: db as never, almacen: alm.almacen, semaforo: crearSemaforo({ programar: () => () => undefined }), ahora: () => T0, registrar: () => undefined, rssMB: () => 1, ingerir: ingerirDoble as never, ...(punto ? { punto } : {}) }
    );
    if (r.status === 409 && r.body.error === "se_esta_eliminando") {
      // Solo puede pasar con una lápida a mitad de eliminación: el reintento vendría después; aquí se simula el barrido de subidas (se limpia el provisional y el registro).
      await alm.almacen.borrar(rutaSubida("owner", "p1", subidaId));
      await db.collection("moddulo_projects").doc("p1").collection("documentosSubidas").doc(subidaId).delete();
      cobertura.registrar409++;
      return;
    }
    if (![200, 201].includes(r.status)) falla(paso, `registrar respondió ${r.status} ${String(r.body.error)}`);
    if (eliminadosModelo.delete(docIdDeHuella(huellaDeBytes(bytes)))) cobertura.reRegistradas++; // volver a registrar el mismo contenido borra su constancia
  }

  /** «eliminar» (con o sin fallo de Storage inyectado en el n-ésimo borrado y reintento). */
  async function eliminar(paso: number, conFallo: boolean, comprobarTodo: boolean) {
    const ds = docs();
    const objetivo = ds.length > 0 && rnd() < 0.93 ? pick(ds).docId : "d_" + "f".repeat(24);
    const objDoc = ds.find((d) => d.docId === objetivo);
    const uid = rnd() < 0.2 ? "coco" : "owner";
    const idsDelNombre = objDoc ? ds.filter((d) => d.nombreClave === objDoc.nombreClave).map((d) => d.docId) : [];
    const deps = { db: db as never, almacen: alm.almacen, ahora: () => T0, registrar: () => undefined };
    let n = 0;
    const falloEn = 1 + Math.floor(rnd() * 3);
    if (conFallo) alm.fallos.borrar = () => ++n === falloEn;
    const r = await eliminarDocumento({ proyectoId: "p1", uid, docId: objetivo, confirmar: true }, deps);
    alm.fallos.borrar = undefined;
    if (uid === "coco") {
      if (r.status !== 403) falla(paso, `el co-consultor recibió ${r.status}`);
      cobertura.coconegado++;
      return;
    }
    if (!objDoc) {
      if (r.status !== 404) falla(paso, `eliminar un documento inexistente respondió ${r.status}`);
      return;
    }
    if (r.status === 500) {
      if (!conFallo) falla(paso, "eliminar falló sin fallo inyectado");
      if (r.body.error !== "eliminacion_incompleta") falla(paso, `fallo de Storage respondió ${String(r.body.error)}`);
      // A MITAD: las lápidas ya son invisibles y el resumen ya bajó; se comprueba y se REINTENTA.
      if (comprobarTodo) await comprobar(paso, null, { lapidas: true });
      const r2 = await eliminarDocumento({ proyectoId: "p1", uid, docId: objetivo, confirmar: true }, deps);
      if (r2.status !== 200) falla(paso, `el reintento de eliminar respondió ${r2.status}`);
      cobertura.conFalloYReintento++;
    } else if (r.status !== 200) falla(paso, `eliminar respondió ${r.status}`);
    cobertura.eliminadas++;
    for (const x of idsDelNombre) eliminadosModelo.add(x);
    // Tras terminar (también tras el reintento): cero lápidas y cero objetos del nombre.
    if (docs().some((d) => idsDelNombre.includes(d.docId))) falla(paso, "quedó un documento o una lápida del nombre eliminado");
    for (const x of idsDelNombre) if (alm.rutas().some((r) => r.includes(`/documentos/${x}/`))) falla(paso, "quedó un objeto del nombre eliminado");
    if (comprobarTodo) await comprobar(paso, null);
  }

  async function operar(paso: number, comprobarTotal: boolean) {
    const ds = docs();
    const accion = pick(["quitar", "quitar", "restaurar", "restaurar", "poner_vigente", "poner_vigente", "usar", "usar", "eliminar", "eliminar_con_fallo"] as const);
    if (accion === "eliminar" || accion === "eliminar_con_fallo") {
      await eliminar(paso, accion === "eliminar_con_fallo", comprobarTotal);
      return;
    }
    const objetivo = ds.length > 0 && rnd() < 0.93 ? pick(ds).docId : "d_" + "f".repeat(24);
    const antes = resumenDeDocumentos(ds).total;
    const r = await gestionarDocumento({ proyectoId: "p1", uid: pick(["owner", "coco"]), docId: objetivo, accion, ...(accion === "usar" ? { usar: rnd() < 0.5 } : {}) }, { db: db as never, registrar: () => undefined });
    if (![200, 404, 409].includes(r.status)) falla(paso, `${accion} respondió ${r.status}`);
    if (comprobarTotal) await comprobar(paso, antes);
  }

  for (let paso = 1; paso <= PASOS; paso++) {
    if (rnd() < 0.4) { await subir(paso); await comprobar(paso, null); }
    else await operar(paso, true);
  }
  // Solo para probar la propia prueba: se rompe a propósito UN invariante y se vuelve a comprobar.
  if (sabotaje) {
    const ds = docs();
    if (ds.length === 0) falla(PASOS + 1, "sin documentos para sabotear");
    if (sabotaje === "resumen") await db.collection("moddulo_projects").doc("p1").collection("documentosResumen").doc("actual").set({ visibles: resumen().visibles + 1, total: resumen().total });
    if (sabotaje === "huerfano") alm.poner(rutaDefinitiva("owner", "p1", "d_" + "e".repeat(24), "original"), Buffer.from("x"));
    if (sabotaje === "sin_original") await alm.almacen.borrar(rutaDefinitiva("owner", "p1", ds[0].docId, "original"));
    if (sabotaje === "lapida_colgada") await db.collection("moddulo_projects").doc("p1").collection("documentos").doc(ds[0].docId).update({ estado: "eliminando" });
    if (sabotaje === "constancia_de_vivo") await db.collection("moddulo_projects").doc("p1").collection("documentosEliminados").doc(ds[0].docId).set({ docId: ds[0].docId, nombre: "x", version: 1, eliminadoEnMs: 1 });
    await comprobar(PASOS + 1, null);
  }
}

describe(`invariantes de la lista de documentos (${LARGO ? "LARGA" : "corta"}: ${SECUENCIAS} secuencias de ${PASOS} pasos + ${INTERCALADAS} intercaladas)`, () => {
  it(`${SECUENCIAS} secuencias deterministas (semillas 1 a ${SECUENCIAS}): el resumen, los vigentes, los objetos y la lista cuadran tras CADA paso`, async () => {
    for (let s = 1; s <= SECUENCIAS; s++) await correrSecuencia(s, false);
  }, TIEMPO_MAX);
  it(`${INTERCALADAS} secuencias con una operación metida justo antes de la transacción 2 de un registro (semillas 1001 a ${1000 + INTERCALADAS})`, async () => {
    for (let s = 1001; s <= 1000 + INTERCALADAS; s++) await correrSecuencia(s, true);
  }, TIEMPO_MAX);
  it("las secuencias de verdad ejercitaron eliminar, el fallo de Storage con reintento, el re-registro tras eliminar y la negativa al co-consultor (la prueba no pasa «en vacío»)", () => {
    expect(cobertura.eliminadas).toBeGreaterThan(50);
    expect(cobertura.conFalloYReintento).toBeGreaterThan(10);
    expect(cobertura.reRegistradas).toBeGreaterThan(5);
    expect(cobertura.coconegado).toBeGreaterThan(5);
    console.info(`[invariantes] cobertura ${JSON.stringify(cobertura)}`);
  });
  it("el generador es determinista: la misma semilla da la misma secuencia de números (y distinta semilla, otra)", () => {
    const a = mulberry32(7), b = mulberry32(7), c = mulberry32(8);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    expect([c(), c(), c()]).not.toEqual(xs);
  });
  it("el comprobador DETECTA un resumen alterado, un objeto huérfano, un documento sin su original, una lápida que sobrevive y una constancia de un documento vivo (prueba de la propia prueba)", async () => {
    for (const sabotaje of ["resumen", "huerfano", "sin_original", "lapida_colgada", "constancia_de_vivo"] as const) {
      await expect(correrSecuencia(1, false, sabotaje), sabotaje).rejects.toThrow(/INVARIANTE ROTO \(semilla 1, paso \d+/);
    }
  });
});
