// lib/moddulo/documentos/ingerir.test.ts
// La ingesta de punta a punta con archivos sintéticos de TODOS los tipos, dependencias inyectadas (reloj, memoria, registro, semáforo).
import { describe, expect, it, vi } from "vitest";
import { _reiniciarAvisoCrc32, ingerir, lineaDeIngesta, type DepsIngesta } from "./ingerir";
import { Ocupado, crearSemaforo, type Semaforo } from "./semaforo";
import { TiempoExcedido } from "./guardiaTiempo";
import { extraerPdf } from "./extraerPdf";
import { LectorPdfNoDisponible } from "./pdf/errores";
import { CAPACIDAD_CARACTERES, ESCANEO_PAGINAS_MAX } from "./constantes";
import { textoRechazo } from "./textos";
import { huellaDeBytes, docIdDeHuella } from "./versiones";
import { tokensEstimados } from "./presupuesto";
import { celda, docx, fila, p, xlsx } from "./__tests__/fixtures/ooxmlPrueba";
import { crearPdf } from "./__tests__/fixtures/pdfPrueba";
import { crearZip } from "./__tests__/fixtures/zipPrueba";

const T = "La educación pública en el municipio mejoró durante 2025. ".repeat(4);
function deps(extra: Partial<DepsIngesta> = {}): DepsIngesta & { lineas: string[] } {
  const lineas: string[] = [];
  let t = 1000;
  // Solo PRUEBAS: el lector de PDF EN PROCESO (el de antes), para no lanzar un hijo real en cada caso que ingiere un PDF. La app NO tiene este camino: ver «O3» abajo.
  return { registrar: (l) => lineas.push(l), ahora: () => (t += 25), rssMB: () => 123.6, avisarCrc32: () => undefined, lineas, leerPdf: (b) => extraerPdf(b) as never, ...extra };
}

describe("ingerir: un caso por tipo, con las cifras y el estado", () => {
  it("DOCX", async () => {
    const b = docx(p("Hola mundo ") + p("Segunda línea"));
    const r = await ingerir(b, deps());
    expect(r).toMatchObject({ ok: true, tipo: "docx", estado: "listo", chars: "Hola mundo \nSegunda línea".length });
    if (!r.ok || r.omitido) throw new Error();
    expect(r.texto).toContain("Hola mundo");
    expect(r.tokens).toBe(tokensEstimados(r.chars));
    expect(r.paginas).toBeUndefined();
  });
  it("XLSX (con aviso de hoja oculta)", async () => {
    const b = xlsx([{ nombre: "Datos", filas: fila(1, celda("A1", "5")) }, { nombre: "Aux", estado: "hidden", filas: fila(1, celda("A1", "9")) }]);
    const r = await ingerir(b, deps());
    expect(r).toMatchObject({ ok: true, tipo: "xlsx", estado: "listo" });
    expect(r.ok && !r.omitido && r.avisos.map((a) => a.codigo)).toEqual(["hojas_ocultas"]);
  });
  it("PDF con texto: trae el número de páginas y los avisos de páginas sin texto", async () => {
    const r = await ingerir(crearPdf({ paginas: [T, "", T] }), deps());
    expect(r).toMatchObject({ ok: true, tipo: "pdf", estado: "listo", paginas: 3 });
    expect(r.ok && !r.omitido && r.avisos.map((a) => [a.codigo, a.cantidad])).toEqual([["paginas_sin_texto", 1]]);
  });
  it("PDF escaneado corto: escaneo_pendiente, sin texto, 0 caracteres y 0 tokens", async () => {
    const r = await ingerir(crearPdf({ paginas: ["", "", ""] }), deps());
    expect(r).toMatchObject({ ok: true, tipo: "pdf", estado: "escaneo_pendiente", texto: "", chars: 0, tokens: 0, paginas: 3 });
  });
  it("TXT y CSV", async () => {
    expect(await ingerir(Buffer.from("Año nuevo"), deps())).toMatchObject({ ok: true, tipo: "texto", estado: "listo", texto: "Año nuevo" });
    expect(await ingerir(Buffer.from("a,b\n1,2"), deps())).toMatchObject({ ok: true, tipo: "texto", chars: 7 });
  });
});

describe("ingerir: identidad (docId y huella salen de los bytes, antes de extraer)", () => {
  it("el docId es «d_» + 24 hexadecimales de la huella sha-256 de los mismos bytes", async () => {
    const b = docx(p("x"));
    const r = await ingerir(b, deps());
    if (!r.ok) throw new Error();
    expect(r.huella).toBe(huellaDeBytes(b));
    expect(r.docId).toBe(docIdDeHuella(r.huella));
    expect(r.docId).toMatch(/^d_[0-9a-f]{24}$/);
  });
  it("también en un rechazo posterior a la identificación viene el docId", async () => {
    const r = await ingerir(Buffer.from("   "), deps());
    expect(r).toMatchObject({ ok: false, motivo: "sin_texto" });
    expect(r.ok === false && r.docId).toMatch(/^d_/);
  });
  it("los bytes se leen UNA vez: el lector recibe el MISMO buffer y no se cambia", async () => {
    const b = crearPdf({ paginas: [T] });
    const copia = Buffer.from(b);
    const espia = vi.fn(async (buf: Buffer) => ({ ok: true as const, estado: "listo" as const, texto: "texto", paginas: 1, avisos: [] }));
    await ingerir(b, deps({ leerPdf: espia as never }));
    expect(espia.mock.calls[0][0]).toBe(b);
    expect(b.equals(copia)).toBe(true);
  });
});

describe("ingerir: yaExiste salta la extracción", () => {
  it("si ya existe, no se extrae nada, no se pide lugar al semáforo y se devuelve omitido", async () => {
    const semaforo = { ejecutar: vi.fn(), estado: () => ({ enCurso: 0, esperando: 0 }) } as unknown as Semaforo;
    const extraer = vi.fn();
    const d = deps({ yaExiste: () => true, semaforo, leerPdf: extraer as never });
    const r = await ingerir(crearPdf({ paginas: [T] }), d);
    expect(r).toMatchObject({ ok: true, omitido: true, tipo: "pdf" });
    expect(semaforo.ejecutar).not.toHaveBeenCalled();
    expect(extraer).not.toHaveBeenCalled();
    expect(d.lineas[0]).toContain("resultado=duplicado");
  });
  it("yaExiste recibe el docId, y puede ser asíncrono; si dice que no, se extrae", async () => {
    const yaExiste = vi.fn(async () => false);
    const b = docx(p("hola"));
    const r = await ingerir(b, deps({ yaExiste }));
    expect(yaExiste).toHaveBeenCalledWith(docIdDeHuella(huellaDeBytes(b)));
    expect(r).toMatchObject({ ok: true, estado: "listo" });
  });
  it("un archivo que ni siquiera se identifica (vacío) no llama a yaExiste", async () => {
    const yaExiste = vi.fn();
    await ingerir(Buffer.alloc(0), deps({ yaExiste }));
    expect(yaExiste).not.toHaveBeenCalled();
  });
});

describe("ingerir: rechazos con su texto en español", () => {
  const casos: [string, Buffer, string][] = [
    ["vacío", Buffer.alloc(0), "vacio"],
    ["tipo no admitido (binario)", Buffer.from([1, 2, 0, 3, 4, 0, 5]), "formato_no_admitido"],
    ["formato antiguo (.doc)", Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)]), "formato_antiguo"],
    ["Office protegido con contraseña", Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(8), Buffer.from("EncryptedPackage", "utf16le")]), "protegido"],
    ["libro binario .xlsb", crearZip([{ nombre: "[Content_Types].xml", datos: Buffer.from("<a/>") }, { nombre: "xl/workbook.bin", datos: Buffer.from("x") }]).buf, "formato_xlsb"],
    ["PDF con contraseña de usuario", crearPdf({ paginas: [T], cifrado: { usuario: "s", propietario: "d" } }), "protegido"],
    ["PDF escaneado largo", crearPdf({ paginas: Array(ESCANEO_PAGINAS_MAX + 1).fill("") }), "escaneo_largo"],
    ["texto que empieza como PDF pero no lo es", Buffer.from("%PDF-1.7\nsolo texto"), "pdf_danado"],
    ["ZIP dañado", Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40, 1)]), "zip_danado"],
    ["texto más largo que la capacidad", Buffer.alloc(CAPACIDAD_CARACTERES + 1, "a"), "tope_caracteres"],
    ["DOCX sin texto", docx(""), "sin_texto"],
  ];
  for (const [nombre, bytes, motivo] of casos) {
    it(`${nombre} → ${motivo}`, async () => {
      const r = await ingerir(bytes, deps());
      expect(r).toMatchObject({ ok: false, motivo });
      if (r.ok) throw new Error();
      expect(r.texto).toBe(textoRechazo(motivo));
      expect(r.texto).not.toMatch(/_/);
    });
  }
});

describe("ingerir: semáforo y errores", () => {
  it("la extracción pasa por el semáforo; si está ocupado → rechazo «ocupado» con su texto", async () => {
    const semaforo: Semaforo = { ejecutar: async () => { throw new Ocupado(); }, estado: () => ({ enCurso: 1, esperando: 1 }) };
    const d = deps({ semaforo });
    const r = await ingerir(docx(p("x")), d);
    expect(r).toEqual({ ok: false, motivo: "ocupado", texto: textoRechazo("ocupado") });
    expect(d.lineas[0]).toContain("resultado=ocupado");
  });
  it("libera el semáforo aunque la extracción falle (la siguiente ingesta entra)", async () => {
    const semaforo = crearSemaforo({ programar: () => () => undefined });
    const mal = deps({ semaforo, leerPdf: (async () => { throw new Error("secreto del proveedor"); }) as never });
    expect(await ingerir(crearPdf({ paginas: [T] }), mal)).toMatchObject({ ok: false, motivo: "error_interno" });
    expect(semaforo.estado().enCurso).toBe(0);
    expect(await ingerir(docx(p("sí")), deps({ semaforo }))).toMatchObject({ ok: true });
  });
  it("dos ingestas a la vez se atienden de una en una (INGESTAS_SIMULTANEAS = 1)", async () => {
    const semaforo = crearSemaforo({ programar: () => () => undefined });
    let dentro = 0;
    let maximo = 0;
    const lento = (async () => {
      dentro++;
      maximo = Math.max(maximo, dentro);
      await new Promise((r) => setTimeout(r, 10));
      dentro--;
      return { ok: true, estado: "listo", texto: "t", paginas: 1, avisos: [] };
    }) as never;
    const d = () => deps({ semaforo, leerPdf: lento });
    await Promise.all([ingerir(crearPdf({ paginas: [T] }), d()), ingerir(crearPdf({ paginas: [T + "!"] }), d())]);
    expect(maximo).toBe(1);
  });
  it("un error que no es del archivo → error_interno, sin filtrar el mensaje ni nada del contenido", async () => {
    const d = deps({ leerPdf: (async () => { throw Object.assign(new Error("clave sk-secreta en /ruta/x"), { name: "ErrorRaro" }); }) as never });
    const r = await ingerir(crearPdf({ paginas: [T] }), d);
    expect(r).toEqual({ ok: false, motivo: "error_interno", texto: textoRechazo("error_interno") });
    expect(JSON.stringify(r)).not.toContain("sk-secreta");
    expect(d.lineas.join("\n")).not.toContain("sk-secreta");
    expect(d.lineas[0]).toContain("resultado=error:ErrorRaro");
  });
  it("la librería de PDF que no carga también es error_interno (no culpa al archivo)", async () => {
    const d = deps({ leerPdf: (async () => { throw new LectorPdfNoDisponible(); }) as never });
    expect(await ingerir(crearPdf({ paginas: [T] }), d)).toMatchObject({ ok: false, motivo: "error_interno" });
    expect(d.lineas[0]).toContain("resultado=lector_no_disponible");
  });
  it("un tiempo excedido dentro del lector es un rechazo conocido", async () => {
    const d = deps({ leerPdf: (async () => { throw new TiempoExcedido(); }) as never });
    expect(await ingerir(crearPdf({ paginas: [T] }), d)).toMatchObject({ ok: false, motivo: "tiempo_excedido" });
  });
});

describe("ingerir: aviso de CRC32 una vez por proceso", () => {
  it("se llama la primera vez y no las siguientes; dentro del semáforo y no para un duplicado", async () => {
    _reiniciarAvisoCrc32();
    const aviso = vi.fn();
    await ingerir(docx(p("a")), deps({ avisarCrc32: aviso, yaExiste: () => true }));
    expect(aviso).not.toHaveBeenCalled();
    await ingerir(docx(p("b")), deps({ avisarCrc32: aviso }));
    await ingerir(docx(p("c")), deps({ avisarCrc32: aviso }));
    expect(aviso).toHaveBeenCalledTimes(1);
    _reiniciarAvisoCrc32();
    await ingerir(docx(p("d")), deps({ avisarCrc32: aviso }));
    expect(aviso).toHaveBeenCalledTimes(2);
  });
});

describe("ingerir: UNA línea de registro por ingestión, sin nombres ni ids ni contenido", () => {
  it("formato exacto con reloj y memoria inyectados", async () => {
    const d = deps();
    const b = Buffer.from("contenido SECRETO del documento");
    await ingerir(b, d);
    expect(d.lineas).toHaveLength(1);
    expect(d.lineas[0]).toBe(`[documentos] ingesta tipo=texto bytes=${b.length} ms=25 rssMB=124 resultado=ok`);
    expect(d.lineas[0]).not.toContain("SECRETO");
    expect(d.lineas[0]).not.toMatch(/d_[0-9a-f]{24}/);
  });
  it("una línea también en rechazos, duplicados y errores (en todos los desenlaces)", async () => {
    for (const [bytes, extra] of [
      [Buffer.alloc(0), {}],
      [Buffer.from("x"), { yaExiste: () => true }],
      [Buffer.from("%PDF-1.7\nbasura"), {}],
      [crearPdf({ paginas: ["", ""] }), {}],
    ] as [Buffer, Partial<DepsIngesta>][]) {
      const d = deps(extra);
      await ingerir(bytes, d);
      expect(d.lineas).toHaveLength(1);
      expect(d.lineas[0]).toMatch(/^\[documentos\] ingesta tipo=\S+ bytes=\d+ ms=\d+ rssMB=\d+ resultado=\S+$/);
    }
  });
  it("la línea de un escaneo pendiente dice resultado=escaneo_pendiente", async () => {
    const d = deps();
    await ingerir(crearPdf({ paginas: ["", ""] }), d);
    expect(d.lineas[0]).toContain("tipo=pdf");
    expect(d.lineas[0]).toContain("resultado=escaneo_pendiente");
  });
  it("lineaDeIngesta redondea ms y memoria", () => {
    expect(lineaDeIngesta({ tipo: "pdf", bytes: 10, ms: 12.6, rssMB: 380.4, resultado: "ok" })).toBe("[documentos] ingesta tipo=pdf bytes=10 ms=13 rssMB=380 resultado=ok");
  });
});

describe("O3 (1a-1c-2): la ingesta de PDF pasa SIEMPRE por la lectura aislada", () => {
  it("por omisión (sin dependencias) un PDF se lee con `leerPdfAislado`, nunca en proceso", async () => {
    vi.resetModules();
    const aislado = vi.fn(async () => ({ ok: true as const, estado: "listo" as const, texto: "texto aislado", paginas: 1, avisos: [] }));
    vi.doMock("./pdf/leerPdfAislado", () => ({ leerPdfAislado: aislado }));
    const enProceso = vi.fn();
    vi.doMock("./extraerPdf", () => ({ extraerPdf: enProceso }));
    const { ingerir: ingerirNuevo } = await import("./ingerir");
    const r = await ingerirNuevo(crearPdf({ paginas: [T] }), { registrar: () => undefined, avisarCrc32: () => undefined });
    expect(r).toMatchObject({ ok: true, tipo: "pdf", texto: "texto aislado" });
    expect(aislado).toHaveBeenCalledTimes(1);
    expect(enProceso).not.toHaveBeenCalled();
    vi.doUnmock("./pdf/leerPdfAislado");
    vi.doUnmock("./extraerPdf");
    vi.resetModules();
  });
  it("un rechazo terminal del vigilante llega con su texto y marca `cuentaParaFreno` (solo si cuenta)", async () => {
    const cuenta = deps({ leerPdf: (async () => ({ ok: false, motivo: "pdf_excede_limites", causa: "tiempo", cuentaParaFreno: true })) as never });
    expect(await ingerir(crearPdf({ paginas: [T] }), cuenta)).toMatchObject({ ok: false, motivo: "pdf_excede_limites", texto: textoRechazo("pdf_excede_limites"), cuentaParaFreno: true });
    const noCuenta = deps({ leerPdf: (async () => ({ ok: false, motivo: "pdf_excede_limites", causa: "otro", cuentaParaFreno: false })) as never });
    const r = await ingerir(crearPdf({ paginas: [T] }), noCuenta);
    expect(r).toMatchObject({ ok: false, motivo: "pdf_excede_limites" });
    expect(r).not.toHaveProperty("cuentaParaFreno");
    expect(noCuenta.lineas[0]).toContain("resultado=pdf_excede_limites");
  });
  it("un rechazo de DOMINIO (protegido) NO marca el freno", async () => {
    const d = deps({ leerPdf: (async () => ({ ok: false, motivo: "protegido" })) as never });
    expect(await ingerir(crearPdf({ paginas: [T] }), d)).not.toHaveProperty("cuentaParaFreno");
  });
  it("el hijo que no está disponible es error interno (la subida vuelve a pendiente), nunca una lectura en proceso", async () => {
    const enProceso = vi.fn();
    const d = deps({ leerPdf: (async () => { throw new LectorPdfNoDisponible("sin_medicion"); }) as never });
    expect(await ingerir(crearPdf({ paginas: [T] }), d)).toMatchObject({ ok: false, motivo: "error_interno" });
    expect(enProceso).not.toHaveBeenCalled();
    expect(d.lineas[0]).toContain("resultado=lector_no_disponible");
  });
});
