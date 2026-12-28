// RUTA TEMPORAL (vista-previa-diag). Compuerta VERCEL_ENV, forma de la salida con un lector falso, pruebas estáticas de B/C/G y rastreo.
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { crearSemaforo, Ocupado } from "../../semaforo";
import { _reiniciarContador, CASOS, ejecutarDiagnostico, esVistaPrevia, existenciaArchivos, medirCaso, resumirRegistro } from "./diagnosticoVistaPrevia";
import { crearPdfEscaneado, crearPdfTexto } from "./pdfsSinteticos";
import { GET } from "../../../../../app/api/diagnostico-vista-previa/pdf/route";

const RUTA = "app/api/diagnostico-vista-previa/pdf/route.ts";
const NUCLEO = "lib/moddulo/documentos/pdf/diagnostico/diagnosticoVistaPrevia.ts";
const peticion = (q = "") => ({ nextUrl: new URL(`http://x/api/diagnostico-vista-previa/pdf${q}`) }) as never;

describe("compuerta: solo existe en vistas previas", () => {
  const original = process.env.VERCEL_ENV;
  afterEach(() => {
    if (original === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = original;
  });
  for (const v of [undefined, "production", "development", "Preview", "", "preview "]) {
    it(`VERCEL_ENV=${JSON.stringify(v)} → 404 vacío, sin cache y sin leer nada`, async () => {
      if (v === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = v;
      const r = await GET(peticion());
      expect(r.status).toBe(404);
      expect(await r.text()).toBe("");
      expect(r.headers.get("cache-control")).toBe("no-store");
    });
  }
  it("esVistaPrevia solo es verdadero con «preview» exacto", () => {
    expect(esVistaPrevia({ VERCEL_ENV: "preview" })).toBe(true);
    for (const v of [undefined, "production", "development", "PREVIEW"]) expect(esVistaPrevia({ VERCEL_ENV: v })).toBe(false);
  });
});

const lectorFalso = (resultado: object = { ok: true, estado: "listo", paginas: 3, avisos: [] }) =>
  vi.fn(async (_b: Buffer, d: { registrar?: (l: string) => void }) => {
    d.registrar?.("[documentos] pdf tope memoria topeMB=700 maximoMB=900 origen=total");
    d.registrar?.("[documentos] pdf aislado intento=1 ms=120 picoMB=88 topeMB=700 resultado=listo");
    return resultado as never;
  });

describe("forma de la salida (lector falso inyectado)", () => {
  beforeEach(() => _reiniciarContador());
  const deps = (leer = lectorFalso()) => ({ leer, importarPesados: async () => {}, existe: () => true, listar: () => ["canvas-linux-x64-gnu"], cwd: () => "/x", rss: () => 300 * 1048576 });
  it("globales y casos: solo números, booleanos y palabras cerradas", async () => {
    const s = await ejecutarDiagnostico({}, deps());
    expect(Object.keys(s)).toEqual(["globales", "casos", "paralelo"]);
    expect(s.casos.map((c) => c.caso)).toEqual(["texto_1p", "texto_50p", "escaneo_20p"]);
    expect(s.casos[0]).toMatchObject({ resultado: "listo", hijoPicoMb: 88, topeMb: 700, origenTope: "total", intentos: 1, padreRssMb: { antes: 300, pico: 300, despues: 300 } });
    expect(s.globales).toMatchObject({ node: process.version, peticionesAtendidas: 1, scriptHijo: true });
    expect(typeof s.globales.cpus).toBe("number");
    expect(s.paralelo).toBeNull();
  });
  it("el contador de peticiones sube en cada llamada (sirve para ver si dos pestañas comparten instancia)", async () => {
    await ejecutarDiagnostico({}, deps());
    expect((await ejecutarDiagnostico({}, deps())).globales.peticionesAtendidas).toBe(2);
  });
  it("?caso= elige un solo caso", async () => {
    const leer = lectorFalso();
    const s = await ejecutarDiagnostico({ soloCaso: "escaneo_20p" }, deps(leer));
    expect(s.casos).toHaveLength(1);
    expect(leer).toHaveBeenCalledTimes(1);
  });
  it("?paralelo=2 lanza dos lecturas a la vez y el semáforo hace esperar a la segunda", async () => {
    const leer = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 40));
      return { ok: true, estado: "listo", avisos: [] } as never;
    });
    const s = await ejecutarDiagnostico({ soloCaso: "texto_1p", paralelo: 2 }, { ...deps(leer as never), semaforo: crearSemaforo({ capacidad: 1 }) });
    expect(s.paralelo).toHaveLength(2);
    const [a, b] = s.paralelo!;
    expect(b.esperaSemaforoMs).toBeGreaterThan(a.esperaSemaforoMs);
  });
  it("un semáforo ocupado se reporta como «ocupado», no como error con mensaje", async () => {
    const sem = { ejecutar: async () => { throw new Ocupado(); }, estado: () => ({ enCurso: 1, esperando: 0 }) };
    const c = await medirCaso("x", Buffer.from("a"), { leer: lectorFalso() as never, semaforo: sem as never, rss: () => 1, ahora: () => 0, muestreoMs: 100 });
    expect(c.resultado).toBe("ocupado");
  });
  it("un fallo del lector sale solo con su clase, nunca con el mensaje", async () => {
    const leer = vi.fn(async () => { throw new Error("detalle SECRETO /ruta/privada"); });
    const c = await medirCaso("x", Buffer.from("a"), { leer: leer as never, semaforo: crearSemaforo(), rss: () => 1, ahora: () => 0, muestreoMs: 100 });
    expect(c.resultado).toBe("error_Error");
    expect(JSON.stringify(c)).not.toMatch(/SECRETO|ruta/);
  });
  it("el registro del lector se reduce a números y vocabulario cerrado (una línea con texto raro no se cuela)", () => {
    const r = resumirRegistro(["[documentos] pdf aislado intento=1 ms=5 picoMB=40 topeMB=7 resultado=pdf_excede_limites causa=memoria senal=SIGKILL", "[documentos] pdf aislado intento=2 ms=5 picoMB=90 infra=/etc/passwd"]);
    expect(r).toMatchObject({ intentos: 2, hijoPicoMb: 90, causa: "memoria", senal: "SIGKILL", infra: null });
  });
});

describe("existencia de archivos: solo booleanos", () => {
  it("script del hijo y binario nativo de Linux", () => {
    const e = existenciaArchivos({ existe: () => true, listar: (r) => (r.endsWith("@napi-rs") ? ["canvas", "canvas-linux-x64-gnu", "canvas-darwin-x64"] : ["skia.node"]), cwd: () => "/x" });
    expect(e).toEqual({ scriptHijo: true, canvasLinuxGnu: true, canvasLinuxMusl: false, canvasLinuxOtro: true });
  });
  it("sin nada → todo falso", () => {
    expect(existenciaArchivos({ existe: () => false, listar: () => [], cwd: () => "/x" })).toEqual({ scriptHijo: false, canvasLinuxGnu: false, canvasLinuxMusl: false, canvasLinuxOtro: false });
  });
});

describe("PDF sintéticos", () => {
  it("son PDF bien formados con el número de páginas pedido", () => {
    for (const b of [crearPdfTexto(1), crearPdfTexto(50), crearPdfEscaneado(20)]) {
      expect(b.subarray(0, 5).toString()).toBe("%PDF-");
      expect(b.subarray(-6).toString()).toContain("%%EOF");
    }
    expect(crearPdfTexto(50).toString("latin1").match(/\/Type \/Page /g)).toHaveLength(50);
    expect(crearPdfEscaneado(20).toString("latin1").match(/\/Type \/Page /g)).toHaveLength(20);
    expect(crearPdfEscaneado(20).toString("latin1")).not.toContain("BT /F1");
  });
  it("son deterministas y los tres casos existen", () => {
    expect(crearPdfTexto(2).equals(crearPdfTexto(2))).toBe(true);
    expect(CASOS.map((c) => c.id)).toEqual(["texto_1p", "texto_50p", "escaneo_20p"]);
  });
});

describe("el lector REAL clasifica los sintéticos (hijo con pdf.js, sin red)", () => {
  it("texto → listo; escaneo de 20 páginas → escaneo_pendiente", async () => {
    const { leerPdfAislado } = await import("../leerPdfAislado");
    const a = await leerPdfAislado(crearPdfTexto(3), { registrar: () => {} });
    const b = await leerPdfAislado(crearPdfEscaneado(20), { registrar: () => {} });
    expect(a.ok && a.estado).toBe("listo");
    expect(b.ok && b.estado).toBe("escaneo_pendiente");
  }, 60000);
});

describe("estáticas: B/C (no toca nada de pago ni de datos), G (temporal) y rastreo", () => {
  const codigo = (f: string) => readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  const FUENTES = [RUTA, NUCLEO, "lib/moddulo/documentos/pdf/diagnostico/pdfsSinteticos.ts"];
  it("no inicializa Firebase ni crea el cliente del modelo, ni toca Firestore, Storage o red", () => {
    for (const f of FUENTES) {
      const c = codigo(f);
      for (const prohibido of [/getFirestore\s*\(/, /initializeApp\s*\(/, /\bcert\s*\(/, /messages\.create/, /new Anthropic/, /adminDb/, /adminStorage/, /@\/lib\/firebase-admin/, /@\/lib\/ai\/claude/, /\bfetch\s*\(/, /\.collection\s*\(/, /documentosFreno/, /leerPdfsDeMensaje/, /anotarGolpesFreno/]) expect(c, `${f} ${prohibido}`).not.toMatch(prohibido);
    }
  });
  it("llama a leerPdfAislado directamente, con el semáforo de instancia", () => {
    const c = codigo(NUCLEO);
    expect(c).toMatch(/import \{ leerPdfAislado/);
    expect(c).toMatch(/semaforoDeInstancia/);
  });
  it("solo importa (dinámico) las bibliotecas pesadas: firebase-admin y el SDK del modelo", () => {
    const c = codigo(NUCLEO);
    expect(c).toMatch(/import\("firebase-admin\/app"\)/);
    expect(c).toMatch(/import\("@anthropic-ai\/sdk"\)/);
  });
  it("la salida no contiene rutas ni valores de variables: no se lee ninguna variable por nombre (la puerta recibe `process.env` entero y solo mira VERCEL_ENV), ni __dirname, ni cwd en la salida", () => {
    for (const f of FUENTES) expect(codigo(f).match(/process\.env\.[A-Z_]+/g) ?? []).toEqual([]);
    expect(codigo(NUCLEO)).not.toMatch(/__dirname|__filename/);
  });
  it("[G] la ruta está marcada como TEMPORAL en el código, en next.config y en CLAUDE.md, y la lista blanca de rutas de prueba solo la tiene a ella", () => {
    for (const f of FUENTES.slice(0, 2)) expect(readFileSync(f, "utf8")).toMatch(/RUTA TEMPORAL/);
    expect(readFileSync("next.config.ts", "utf8")).toMatch(/RUTA TEMPORAL[^\n]*vista-previa-diag/);
    expect(readFileSync("CLAUDE.md", "utf8")).toMatch(/ruta temporal; se elimina en el corte que registre las mediciones/i);
    expect(readFileSync("lib/seguridad/sinRutasDePrueba.test.ts", "utf8")).toMatch(/LISTA_BLANCA: string\[\] = \["diagnostico-vista-previa"\]/);
    expect(readdirSync("app/api/diagnostico-vista-previa")).toEqual(["pdf"]);
  });
  it("la compuerta es lo primero que hace la ruta y es el único criterio", () => {
    const c = codigo(RUTA);
    expect(c.indexOf("esVistaPrevia()")).toBeLessThan(c.indexOf("ejecutarDiagnostico("));
    expect(c).not.toMatch(/getSessionFromRequest|cookies/);
  });
  it("[F] la llave de rastreo de la ruta usa la misma lista que el chat", () => {
    const n = readFileSync("next.config.ts", "utf8");
    expect(n).toMatch(/"\/api\/diagnostico-vista-previa\/pdf": HIJO_PDF_TRACING/);
    expect(existsSync("lib/moddulo/documentos/pdf/hijoPdf.mjs") && statSync("lib/moddulo/documentos/pdf/hijoPdf.mjs").isFile()).toBe(true);
  });
});
