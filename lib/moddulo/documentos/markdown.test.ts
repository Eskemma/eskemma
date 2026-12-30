// lib/moddulo/documentos/markdown.test.ts
// docs-1b-B3b (Parte 3 y Adenda A) — Markdown (.md): lista de formatos de UNA sola fuente, texto extraído FIEL (solo se quita la marca de orden de bytes y CRLF pasa a LF), `original` byte por byte con tipo
// `text/markdown`, y un binario con nombre «.md» se rechaza igual que uno con nombre «.pdf» o «.txt» (manda el contenido). Firestore y Storage simulados.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { crearAlmacenMemoria } from "./__tests__/fixtures/almacenMemoria";
import { crearPdf } from "./__tests__/fixtures/pdfPrueba";
import { ACCEPT_DOCUMENTOS, CAPACIDAD_CARACTERES, VIGENCIA_SUBIDA_MS } from "./constantes";
import { detectar } from "./detectar";
import { extraerTexto } from "./extraerTexto";
import { ACCEPT_DOCUMENTOS as ACCEPT_F, EXTENSIONES_ADMITIDAS, esNombreMarkdown, FORMATOS_CORTOS, FORMATOS_DOCUMENTOS, FORMATOS_LARGOS, tipoContenidoOriginal } from "./formatos";
import { ingerir } from "./ingerir";
import { registrarSubida, type DepsRegistrar, type Respuesta } from "./registrarDocumento";
import { crearSemaforo } from "./semaforo";
import { COLECCION_SUBIDAS, rutaDefinitiva, rutaSubida, type SubidaPendiente } from "./subidas";
import { textoRechazo } from "./textos";
import { TEXTOS_SUBIDA } from "@/lib/documentos-cliente/textosSubida";

const leer = (f: string) => readFileSync(f, "utf8");
const MD = Buffer.from("# Título\n\nUna línea con dos espacios al final  \nsigue aquí.\n\n    código con 4 espacios\n\n- uno\n  - anidado\n    - más\n\n```ts\nconst a = 1;\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nTexto con \\*escape\\* y \\_guion\\_.\n\n\n\nTres líneas en blanco arriba.\n", "utf8");
const infoUtf8 = { codificacion: "utf-8" as const, saltar: 0 };

describe("una sola fuente para la lista de formatos", () => {
  it("el selector, la ayuda y el texto de rechazo salen de `formatos.ts` y dicen Markdown", () => {
    expect(EXTENSIONES_ADMITIDAS).toEqual([".pdf", ".docx", ".xlsx", ".txt", ".md", ".csv"]);
    expect(ACCEPT_DOCUMENTOS).toBe(ACCEPT_F);
    expect(ACCEPT_DOCUMENTOS).toBe(".pdf,.docx,.xlsx,.txt,.md,.csv");
    expect(FORMATOS_CORTOS).toBe("PDF, Word, Excel, texto, Markdown o CSV");
    expect(TEXTOS_SUBIDA.ayuda(10, FORMATOS_CORTOS)).toBe("Puedes elegir hasta 10 archivos a la vez (PDF, Word, Excel, texto, Markdown o CSV). Se suben de uno en uno.");
    expect(FORMATOS_LARGOS).toBe("PDF, Word (.docx), Excel (.xlsx), texto (.txt), Markdown (.md) o CSV");
    expect(textoRechazo("formato_no_admitido")).toBe("Este tipo de archivo no se puede leer. Puedes subir PDF, Word (.docx), Excel (.xlsx), texto (.txt), Markdown (.md) o CSV.");
    expect(FORMATOS_DOCUMENTOS.every((f) => f.ext.startsWith("."))).toBe(true);
  });
  it("nadie más escribe la lista a mano (cliente, servidor ni textos)", () => {
    expect(leer("app/moddulo/proyecto/[projectId]/documentos/useSubidaDocumentos.ts")).not.toMatch(/PDF, Word, Excel/);
    expect(leer("app/moddulo/proyecto/[projectId]/documentos/useSubidaDocumentos.ts")).toMatch(/FORMATOS_CORTOS/);
    expect(leer("lib/moddulo/documentos/textos.ts")).not.toMatch(/Excel \(\.xlsx\), texto/);
    expect(leer("lib/moddulo/documentos/constantes.ts")).not.toMatch(/\["\.pdf"/);
    expect(leer("lib/moddulo/documentos/constantes.ts")).toMatch(/from "\.\/formatos"/);
  });
  it("esNombreMarkdown: solo por la extensión final, sin importar mayúsculas", () => {
    for (const n of ["a.md", "Notas en Markdown.md", "A.MD", "x.Md "]) expect(esNombreMarkdown(n), n).toBe(true);
    for (const n of ["a.markdown", "md", "a.md.txt", "amd", "a.pdf"]) expect(esNombreMarkdown(n), n).toBe(false);
  });
  it("tipo de contenido del original: «text/markdown» solo para texto con nombre .md; lo demás, el genérico", () => {
    expect(tipoContenidoOriginal("a.md", "texto")).toBe("text/markdown");
    expect(tipoContenidoOriginal("a.txt", "texto")).toBe("application/octet-stream");
    expect(tipoContenidoOriginal("a.md", "pdf")).toBe("application/octet-stream");
  });
});

describe("el texto extraído de un .md es FIEL", () => {
  const ok = (b: Buffer, info = infoUtf8) => {
    const r = extraerTexto(b, info, { markdown: true });
    if (!r.ok) throw new Error(r.motivo);
    return r.texto;
  };
  it("un .md con LF y sin BOM sale idéntico, byte por byte (ida y vuelta)", () => {
    const t = ok(MD);
    expect(t).toBe(MD.toString("utf8"));
    expect(Buffer.from(t, "utf8").equals(MD)).toBe(true);
  });
  it("espacios finales de línea (el salto de línea duro), sangría de 4 espacios, lista anidada, bloque de código, tabla, escapes y líneas en blanco repetidas se conservan", () => {
    const t = ok(MD);
    expect(t).toContain("dos espacios al final  \nsigue");
    expect(t).toContain("\n    código con 4 espacios\n");
    expect(t).toContain("- uno\n  - anidado\n    - más\n");
    expect(t).toContain("```ts\nconst a = 1;\n```");
    expect(t).toContain("| a | b |\n|---|---|\n| 1 | 2 |");
    expect(t).toContain("\\*escape\\* y \\_guion\\_");
    expect(t).toContain("\n\n\n\nTres líneas en blanco");
  });
  it("no recorta: las líneas en blanco y los espacios al inicio y al final del archivo se conservan", () => {
    expect(ok(Buffer.from("\n\n   hola  \n\n", "utf8"))).toBe("\n\n   hola  \n\n");
  });
  it("CRLF pasa a LF; un CR suelto NO se toca; los caracteres de control NO se quitan", () => {
    expect(ok(Buffer.from("a  \r\nb\r\n\r\nc", "utf8"))).toBe("a  \nb\n\nc");
    expect(ok(Buffer.from("a\rb", "utf8"))).toBe("a\rb");
    expect(ok(Buffer.from("a\u0001b\u007fc", "utf8"))).toBe("a\u0001b\u007fc");
  });
  it("la marca de orden de bytes (BOM) se quita", () => {
    const con = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("# Hola\n", "utf8")]);
    const d = detectar(con);
    expect(d.ok && d.tipo === "texto" && d.texto).toEqual({ codificacion: "utf-8", saltar: 3 });
    expect(ok(con, { codificacion: "utf-8", saltar: 3 })).toBe("# Hola\n");
  });
  it("un archivo con solo espacios o saltos → sin_texto; más de la capacidad → tope_caracteres (rechazo, nunca recorte)", () => {
    expect(extraerTexto(Buffer.from(" \n \r\n\t", "utf8"), infoUtf8, { markdown: true })).toEqual({ ok: false, motivo: "sin_texto" });
    expect(extraerTexto(Buffer.from("a".repeat(11), "utf8"), infoUtf8, { markdown: true, capacidad: 10 })).toEqual({ ok: false, motivo: "tope_caracteres" });
    expect(extraerTexto(Buffer.from("a".repeat(10), "utf8"), infoUtf8, { markdown: true, capacidad: 10 }).ok).toBe(true);
    expect(CAPACIDAD_CARACTERES).toBeGreaterThan(0);
  });
  it("un .txt (sin la opción) sigue exactamente igual que antes: recorta y quita controles", () => {
    expect(extraerTexto(Buffer.from("  hola \r\n\u0001x  \n\n", "utf8"), infoUtf8)).toEqual({ ok: true, texto: "hola \nx", avisos: [] });
  });
});

describe("ingerir: el contenido manda sobre la extensión", () => {
  it("con la marca de Markdown, un texto se lee fiel; sin ella (un .txt), como antes", async () => {
    const a = await ingerir(MD, { semaforo: "ya_tomado", markdown: true, registrar: () => undefined });
    const b = await ingerir(MD, { semaforo: "ya_tomado", registrar: () => undefined });
    expect(a.ok && a.omitido !== true && a.texto).toBe(MD.toString("utf8"));
    expect(b.ok && b.omitido !== true && b.texto).toBe(MD.toString("utf8").trim());
  });
  it("«Markdown enganoso.md»: unos bytes de imagen con nombre .md se rechazan con el MISMO motivo y texto que con nombre .pdf o .txt (no hay lectura por extensión)", async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]), Buffer.from("IHDR")]);
    const comoMd = await ingerir(png, { semaforo: "ya_tomado", markdown: true, registrar: () => undefined });
    const comoOtro = await ingerir(png, { semaforo: "ya_tomado", registrar: () => undefined });
    expect(comoMd).toMatchObject({ ok: false, motivo: "formato_no_admitido", texto: textoRechazo("formato_no_admitido") });
    expect(comoOtro).toMatchObject({ ok: false, motivo: "formato_no_admitido", texto: textoRechazo("formato_no_admitido") });
  });
  it("un PDF con nombre .md se lee como PDF (manda el contenido), no como Markdown", async () => {
    const r = await ingerir(crearPdf({ paginas: ["La educación pública del municipio mejoró durante 2025. ".repeat(6)] }), { semaforo: "ya_tomado", markdown: true, registrar: () => undefined });
    expect(r).toMatchObject({ ok: true, tipo: "pdf" });
  }, 60_000);
});

// ── registrar: `original` byte por byte y con su tipo de contenido ─────────────────────────────────────────────────────────────────────────
const T0 = Date.UTC(2026, 11, 30, 12, 0, 0);
const P = "moddulo_projects/p1";
const ID = "d".repeat(32);
const db = createMockAdminDb();
let alm = crearAlmacenMemoria(() => T0);
const sub = (bytes: Buffer, nombre: string): SubidaPendiente => ({ uid: "owner", nombre, bytesDeclarados: bytes.length, estado: "pendiente", creadaEnMs: T0, expiraEnMs: T0 + VIGENCIA_SUBIDA_MS, leaseHastaMs: null, docId: null } as unknown as SubidaPendiente);
async function subir(bytes: Buffer, nombre: string): Promise<Respuesta> {
  db.reset({ [P]: { name: "Proyecto", userId: "owner", collaborators: [{ uid: "owner", role: "owner" }] }, [`${P}/${COLECCION_SUBIDAS}/${ID}`]: sub(bytes, nombre) });
  db.atomico(true);
  db.rechazarUndefined(true);
  alm = crearAlmacenMemoria(() => T0);
  alm.poner(rutaSubida("owner", "p1", ID), bytes);
  const deps: DepsRegistrar = { db: db as never, almacen: alm.almacen, semaforo: crearSemaforo({ programar: () => () => undefined }), ahora: () => T0, registrar: () => undefined, rssMB: () => 100 };
  return registrarSubida({ proyectoId: "p1", uid: "owner", subidaId: ID }, deps);
}
describe("registrar un .md", () => {
  beforeEach(() => undefined);
  it("201: `original` queda IDÉNTICO byte por byte (incluso con CRLF y BOM) con tipo text/markdown; `texto.txt` es el texto fiel (LF, sin BOM)", async () => {
    const crlf = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("# Notas  \r\n\r\n    código\r\n- a\r\n", "utf8")]);
    const r = await subir(crlf, "Notas en Markdown.md");
    expect([r.status, r.body.tipo]).toEqual([201, "texto"]);
    const docId = r.body.docId as string;
    const rOriginal = rutaDefinitiva("owner", "p1", docId, "original");
    expect(alm.leer(rOriginal)?.equals(crlf)).toBe(true);
    expect(alm.tipoContenido(rOriginal)).toBe("text/markdown");
    expect(alm.leer(rutaDefinitiva("owner", "p1", docId, "texto.txt"))?.toString("utf8")).toBe("# Notas  \n\n    código\n- a\n");
    expect(alm.tipoContenido(rutaDefinitiva("owner", "p1", docId, "texto.txt"))).toBeUndefined();
  });
  it("el mismo texto con nombre .txt: `original` con el tipo genérico y texto recortado como siempre", async () => {
    const r = await subir(MD, "Notas.txt");
    const docId = r.body.docId as string;
    expect(alm.tipoContenido(rutaDefinitiva("owner", "p1", docId, "original"))).toBe("application/octet-stream");
    expect(alm.leer(rutaDefinitiva("owner", "p1", docId, "texto.txt"))?.toString("utf8")).toBe(MD.toString("utf8").trim());
  });
  it("«Markdown enganoso.md» (imagen con nombre .md): 422 formato_no_admitido, no se guarda nada y la subida queda rechazada", async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]), Buffer.from("IHDR")]);
    const r = await subir(png, "Markdown enganoso.md");
    expect([r.status, r.body.error, r.body.texto]).toEqual([422, "formato_no_admitido", textoRechazo("formato_no_admitido")]);
    expect(Object.keys(db.snapshot() as Record<string, unknown>).filter((k) => k.includes("/documentos/d_"))).toHaveLength(0);
    expect(alm.rutas().filter((x) => x.includes("/original"))).toEqual([]);
  });
  it("un .md vacío (solo espacios) → 422 sin_texto", async () => {
    const r = await subir(Buffer.from("  \n \n", "utf8"), "vacio.md");
    expect([r.status, r.body.error]).toEqual([422, "sin_texto"]);
  });
});
