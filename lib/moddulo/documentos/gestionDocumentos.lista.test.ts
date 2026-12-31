// lib/moddulo/documentos/gestionDocumentos.lista.test.ts
// docs-1b-A — los 3 campos ADITIVOS de la lista: `permisos` (qué puede hacer quien mira), `avisos` por documento vigente (como `{texto}`, desde la única fuente de textos) y
// `eliminacionesPendientes` (solo la persona dueña; salen de la MISMA consulta: ninguna lectura nueva). Lo demás de la lista no cambia (lo prueban gestionDocumentos.test.ts y la ruta).
import { beforeEach, describe, expect, it } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { avisosParaLista, listarDocumentos, pendientesDeEliminar } from "./gestionDocumentos";
import { resumenDeDocumentos } from "./resumen";
import { textoAviso } from "./textos";

const db = createMockAdminDb();
const P = "moddulo_projects/p1";
const COLABS = [{ uid: "owner", role: "owner" }, { uid: "coco", role: "co-consultant" }, { uid: "anal", role: "analyst" }, { uid: "cli", role: "client" }];
const id = (n: number) => "d_" + n.toString(16).padStart(24, "0");
const AHORA = Date.UTC(2026, 11, 28, 12, 0, 0);

type Sem = { n: number; nombre: string; version?: number; estado?: string; avisos?: unknown; eliminandoEnMs?: number | null };
function sembrar(docs: Sem[]) {
  const base: Record<string, unknown> = { [P]: { name: "Proyecto", userId: "owner", collaborators: COLABS } };
  for (const d of docs) {
    base[`${P}/documentos/${id(d.n)}`] = {
      docId: id(d.n), nombre: d.nombre, nombreClave: d.nombre.toLowerCase(), version: d.version ?? 1, estado: d.estado ?? "vigente", huella: "h".repeat(64), tipo: "docx", bytes: 100, chars: 50, tokens: 15,
      avisos: d.avisos ?? [], estadoIngesta: "listo", tieneTexto: true, creadoEnMs: AHORA, creadoPor: "owner",
      ...(d.eliminandoEnMs !== null && d.estado === "eliminando" ? { eliminandoEnMs: d.eliminandoEnMs ?? AHORA - 5000 } : {}),
    };
  }
  base[`${P}/documentosResumen/actual`] = resumenDeDocumentos(docs.map((d) => ({ estado: d.estado ?? "vigente" })));
  db.reset(base);
  db.atomico(true);
}
const lista = async (uid = "owner") => (await listarDocumentos({ proyectoId: "p1", uid }, { db: db as never, ahora: () => AHORA })).body as any;

beforeEach(() => sembrar([]));

describe("permisos (el servidor decide; la pantalla solo oculta)", () => {
  it("dueña: subir, gestionar y eliminar; co-consultor: subir y gestionar, NO eliminar; analista: nada", async () => {
    sembrar([{ n: 1, nombre: "A" }]);
    expect((await lista("owner")).permisos).toEqual({ subir: true, gestionar: true, eliminar: true });
    expect((await lista("coco")).permisos).toEqual({ subir: true, gestionar: true, eliminar: false });
    expect((await lista("anal")).permisos).toEqual({ subir: false, gestionar: false, eliminar: false });
  });
  it("cliente y ajeno siguen recibiendo el mismo 404 (sin campos nuevos)", async () => {
    sembrar([{ n: 1, nombre: "A" }]);
    for (const uid of ["cli", "ajeno"]) expect(await listarDocumentos({ proyectoId: "p1", uid }, { db: db as never }), uid).toEqual({ status: 404, body: { error: "Proyecto no encontrado" } });
  });
});

describe("avisos por documento vigente", () => {
  it("salen como {texto} con la redacción de la ÚNICA fuente (textoAviso), con cantidad cuando cuenta; sin duplicados", async () => {
    sembrar([{ n: 1, nombre: "A", avisos: [{ codigo: "notas_al_pie", texto: "texto guardado que NO se usa" }, { codigo: "paginas_sin_texto", cantidad: 3 }, { codigo: "notas_al_pie" }] }]);
    const a = (await lista()).documentos[0].avisos;
    expect(a).toEqual([{ texto: textoAviso("notas_al_pie") }, { texto: textoAviso("paginas_sin_texto", 3) }]);
    expect(JSON.stringify(a)).not.toContain("guardado");
  });
  it("solo texto: nunca códigos, claves ni contenido; ignora códigos desconocidos, entradas rotas y cantidades raras", () => {
    const r = avisosParaLista([null, 7, {}, { codigo: "inventado" }, { codigo: "__proto__" }, { codigo: "constructor" }, { codigo: "hojas_ocultas", cantidad: -4 }, { codigo: "hojas_ocultas", cantidad: "9" }, { codigo: "comentarios", cantidad: 2.9 }]);
    expect(r).toEqual([{ texto: textoAviso("hojas_ocultas") }, { texto: textoAviso("comentarios", 2) }]);
    for (const x of r) expect(Object.keys(x)).toEqual(["texto"]);
    expect(avisosParaLista(undefined)).toEqual([]);
    expect(avisosParaLista("notas_al_pie")).toEqual([]);
  });
  it("un documento sin avisos trae una lista vacía (no falta el campo); las versiones anteriores y quitadas NO llevan avisos", async () => {
    sembrar([{ n: 1, nombre: "A", version: 1, estado: "anterior", avisos: [{ codigo: "comentarios" }] }, { n: 2, nombre: "A", version: 2 }]);
    const b = await lista();
    expect(b.documentos[0].avisos).toEqual([]);
    expect(b.documentos[0].versiones[0]).not.toHaveProperty("avisos");
  });
});

describe("eliminaciones pendientes (solo la persona dueña)", () => {
  it("una entrada por NOMBRE con lápidas: docId de una, nombre para mostrar y los segundos que lleva la más antigua; no salen en documentos, quitados ni resumen", async () => {
    sembrar([
      { n: 1, nombre: "Informe", version: 1, estado: "eliminando", eliminandoEnMs: AHORA - 300_000 },
      { n: 2, nombre: "Informe", version: 2, estado: "eliminando", eliminandoEnMs: AHORA - 90_000 },
      { n: 3, nombre: "Otro", estado: "vigente" },
    ]);
    const b = await lista();
    expect(b.eliminacionesPendientes).toEqual([{ docId: id(1), clave: "informe", nombre: "Informe", segundos: 300 }]); // C2: `clave` aditiva
    expect(b.documentos.map((d: any) => d.nombre)).toEqual(["Otro"]);
    expect(b.quitados).toEqual([]);
    expect(b.resumen).toEqual({ visibles: 1, total: 1 });
  });
  it("una lápida reciente muestra pocos segundos (puede ser una eliminación EN MARCHA); sin fecha → segundos null; reloj adelantado → 0", async () => {
    sembrar([{ n: 1, nombre: "Reciente", estado: "eliminando", eliminandoEnMs: AHORA - 4000 }, { n: 2, nombre: "SinFecha", estado: "eliminando", eliminandoEnMs: null }, { n: 3, nombre: "Futura", estado: "eliminando", eliminandoEnMs: AHORA + 99_000 }]);
    const p = (await lista()).eliminacionesPendientes as Array<{ nombre: string; segundos: number | null }>;
    expect(Object.fromEntries(p.map((x) => [x.nombre, x.segundos]))).toEqual({ Reciente: 4, SinFecha: null, Futura: 0 });
  });
  it("co-consultor y analista reciben una lista vacía (no ven nombres de lo que se está eliminando)", async () => {
    sembrar([{ n: 1, nombre: "Informe", estado: "eliminando" }]);
    expect((await lista("owner")).eliminacionesPendientes).toHaveLength(1);
    for (const uid of ["coco", "anal"]) expect((await lista(uid)).eliminacionesPendientes, uid).toEqual([]);
  });
  it("sin lápidas: lista vacía; la función pura ordena por nombre y no mezcla estados vivos", () => {
    expect(pendientesDeEliminar([], AHORA)).toEqual([]);
    const docs = [
      { docId: id(2), nombre: "Zeta", nombreClave: "zeta", estado: "eliminando", eliminandoEnMs: AHORA - 1000 },
      { docId: id(1), nombre: "Alfa", nombreClave: "alfa", estado: "eliminando", eliminandoEnMs: AHORA - 2000 },
      { docId: id(3), nombre: "Beta", nombreClave: "beta", estado: "vigente" },
    ] as never[];
    expect(pendientesDeEliminar(docs, AHORA).map((x) => x.nombre)).toEqual(["Alfa", "Zeta"]);
  });
});

describe("la lista cuesta lo mismo que antes y no escribe", () => {
  it("lecturas = proyecto + resumen + los documentos (lápidas incluidas); 0 escrituras", async () => {
    sembrar([{ n: 1, nombre: "A" }, { n: 2, nombre: "B", estado: "eliminando" }, { n: 3, nombre: "C", estado: "quitado" }]);
    await lista();
    const c = db.contadores();
    expect(c.lecturas).toBe(1 + 1 + 3);
    expect(c.escrituras).toBe(0);
    expect(c.borrados).toBe(0);
  });
  it("sin fugas: ni huellas, uids, rutas, nombres internos ni tokens en los campos nuevos", async () => {
    sembrar([{ n: 1, nombre: "A", avisos: [{ codigo: "comentarios" }] }, { n: 2, nombre: "B", estado: "eliminando" }]);
    const nuevos = JSON.stringify({ p: (await lista()).permisos, e: (await lista()).eliminacionesPendientes, a: (await lista()).documentos[0].avisos });
    for (const prohibido of ["huella", "creadoPor", "owner", "moddulo/", "nombreClave", "hhhh", "tieneTexto"]) expect(nuevos, prohibido).not.toContain(prohibido);
  });
});
