// docs-1b-B — Textos y clasificación de la subida: EXHAUSTIVIDAD contra lo que las rutas pueden devolver, texto genérico que no afirma nada, ambigüedad honesta.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { textoServidor } from "@/app/moddulo/proyecto/[projectId]/documentos/textoServidor";
import { TEXTOS_RECHAZO } from "@/lib/moddulo/documentos/textos";
import { CODIGOS_REINTENTABLES, TEXTOS_NOTA_LISTO, TEXTOS_SUBIDA as S, clasificarFallo, interpretarRegistro, textoDeFallo } from "./textosSubida";

const leer = (p: string) => readFileSync(p, "utf8");
/** Códigos literales que las rutas de subida y confirmación pueden devolver (se leen del CÓDIGO, no de una lista escrita a mano). */
function codigosDeLasRutas(): string[] {
  const fuentes = [
    "app/api/moddulo/projects/[projectId]/documentos/solicitar-subida/route.ts",
    "app/api/moddulo/projects/[projectId]/documentos/registrar/route.ts",
    "lib/moddulo/documentos/registrarDocumento.ts",
    "lib/moddulo/documentos/subidas.ts",
  ].map(leer).join("\n");
  const sinComentarios = fuentes.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const hallados = new Set<string>();
  for (const m of sinComentarios.matchAll(/(?:rechazo|cuerpoRechazo|cerrarRechazada|cerrarRechazadaConGolpe|error)\(\s*"([a-z0-9_]+)"/g)) hallados.add(m[1]);
  for (const m of sinComentarios.matchAll(/error:\s*"([a-z0-9_]+)"/g)) hallados.add(m[1]);
  for (const m of sinComentarios.matchAll(/motivo:\s*"([a-z0-9_]+)"/g)) hallados.add(m[1]);
  return [...hallados].filter((c) => c !== "Proyecto" && c !== "No");
}

describe("exhaustividad: todo código que las rutas pueden devolver tiene texto propio", () => {
  const codigos = [...new Set([...codigosDeLasRutas(), ...Object.keys(TEXTOS_RECHAZO), "se_esta_eliminando"])];
  it("se encontraron los códigos esperados en el código (la lectura de las rutas no quedó vacía)", () => {
    expect(codigosDeLasRutas()).toEqual(expect.arrayContaining(["solicitud_invalida", "vacio", "tope_bytes", "pdf_pausado", "error_interno", "subida_expirada", "subida_en_curso", "archivo_no_subido", "archivo_distinto", "ocupado", "pdf_apagado", "pdf_pausa_terminada", "se_esta_eliminando"]));
    // Los topes de la lista salen de `decidirVersion` (dinámicos): se comprueban por las llaves de TEXTOS_RECHAZO.
    expect(Object.keys(TEXTOS_RECHAZO)).toEqual(expect.arrayContaining(["tope_visibles", "tope_versiones", "tope_total"]));
  });
  it("cada código tiene texto, NO cae al genérico y no muestra códigos", () => {
    for (const c of codigos) {
      const t = textoDeFallo(c, textoServidor);
      expect(t, c).not.toBe(S.genericoFallo);
      expect(t.length, c).toBeGreaterThan(10);
      expect(t, c).not.toMatch(/_|undefined|\{|\}/);
    }
  });
  it("los códigos propios de la pantalla también tienen texto", () => {
    for (const c of ["red_solicitar", "sesion", "sin_acceso", "sin_permiso_storage", "red_subida", "subida_fallida", "ambiguo", "no_aparece", "respuesta_invalida"]) expect(textoDeFallo(c, textoServidor), c).not.toBe(S.genericoFallo);
  });
  it("un código DESCONOCIDO (o ausente) cae a un texto genérico que no afirma nada: ni «dañado», ni «guardado», ni «problema de nuestra parte»", () => {
    for (const c of ["codigo_inventado", "__proto__", "constructor", "toString", "", null]) {
      const t = textoDeFallo(c as string | null, textoServidor);
      expect(t, String(c)).toBe(S.genericoFallo);
    }
    expect(S.genericoFallo).not.toMatch(/dañad|guardó|se subió|nuestra parte|rechaz|vencid/i);
  });
  it("los códigos reintentables son un subconjunto con texto y los rechazos del archivo NO lo son", () => {
    for (const c of CODIGOS_REINTENTABLES) expect(textoDeFallo(c, textoServidor), c).not.toBe(S.genericoFallo);
    for (const c of ["vacio", "tope_bytes", "formato_no_admitido", "protegido", "pdf_danado", "pdf_excede_limites", "tope_visibles", "tope_total", "sin_texto", "escaneo_largo"]) expect(CODIGOS_REINTENTABLES.has(c), c).toBe(false);
  });
});

describe("textos de la pantalla: español cotidiano y honestos", () => {
  const todos = (): string[] => [
    ...Object.values(S).flatMap((v) => (typeof v === "string" ? [v] : [(v as (...a: never[]) => string)(...([10, "PDF"] as never[]))])),
    ...Object.values(TEXTOS_NOTA_LISTO),
  ];
  it("ninguno promete lectura ni habla de análisis, chat o asistente (H-V204 sigue pendiente)", () => {
    for (const t of todos()) expect(t).not.toMatch(/an[aá]lisis|chat|asistente|\bIA\b|inteligencia|se usar[aá]|podr[aá]n? (leer|usar)/i);
  });
  it("sin ids, códigos ni rutas", () => {
    for (const t of todos()) expect(t).not.toMatch(/_|\bd_[0-9a-f]|undefined|\{|\}|moddulo\/|http/i);
  });
  it("«listo» no afirma más de lo que el servidor confirma", () => {
    expect(S.listo).toBe("Listo: guardado en el proyecto.");
    expect(TEXTOS_NOTA_LISTO.aparece_en_lista).toMatch(/no confirmó/);
  });
  it("el texto del rechazo de formato lista exactamente los formatos que ofrece el selector", async () => {
    const { EXTENSIONES_ADMITIDAS } = await import("@/lib/moddulo/documentos/constantes");
    const t = TEXTOS_RECHAZO.formato_no_admitido;
    for (const e of EXTENSIONES_ADMITIDAS) {
      const base = e.slice(1);
      expect(t.toLowerCase(), e).toContain(base === "pdf" || base === "csv" ? base : `.${base}`);
    }
  });
});

describe("clasificación de fallos", () => {
  it("sin respuesta al pedir la subida: no se subió nada (reintentable); al confirmar: AMBIGUO", () => {
    expect(clasificarFallo("solicitar", "red")).toMatchObject({ codigo: "red_solicitar", ambiguo: false, reintentable: true });
    expect(clasificarFallo("registrar", "red")).toMatchObject({ codigo: "ambiguo", ambiguo: true, reintentable: true });
    expect(clasificarFallo("subir", "red")).toMatchObject({ codigo: "red_subida", ambiguo: false });
  });
  it("un 5xx al confirmar sin código (o error_interno) es ambiguo; con un código del servidor NO", () => {
    expect(clasificarFallo("registrar", { status: 500, cuerpo: { error: "error_interno" } })).toMatchObject({ ambiguo: true });
    expect(clasificarFallo("registrar", { status: 502, cuerpo: "<html>" })).toMatchObject({ ambiguo: true });
    expect(clasificarFallo("registrar", { status: 503, cuerpo: { error: "ocupado" } })).toMatchObject({ codigo: "ocupado", ambiguo: false, reintentable: true });
  });
  it("rechazos del archivo: con su código y sin reintento; 401 y 404 con texto propio", () => {
    expect(clasificarFallo("registrar", { status: 422, cuerpo: { error: "formato_no_admitido" } })).toMatchObject({ codigo: "formato_no_admitido", reintentable: false, ambiguo: false });
    expect(clasificarFallo("solicitar", { status: 401, cuerpo: { error: "No autorizado" } }).codigo).toBe("sesion");
    expect(clasificarFallo("solicitar", { status: 404, cuerpo: { error: "Proyecto no encontrado" } }).codigo).toBe("sin_acceso");
  });
  it("un código con forma rara en el cuerpo NO se acepta como código", () => {
    expect(clasificarFallo("solicitar", { status: 400, cuerpo: { error: "<script>x</script>" } }).codigo).toBe("respuesta_invalida");
    expect(clasificarFallo("solicitar", { status: 400, cuerpo: { error: 7 } }).codigo).toBe("respuesta_invalida");
  });
  it("subida vencida: reintentable y descarta la subida vieja", () => {
    expect(clasificarFallo("registrar", { status: 410, cuerpo: { error: "subida_expirada" } })).toMatchObject({ reintentable: true, descartarSubida: true });
  });
  it("errores de Storage: sin permiso (detenerse y avisar), red cortada y genérico; ninguno afirma que quedó guardado", () => {
    expect(clasificarFallo("subir", { storage: "storage/unauthorized" }).codigo).toBe("sin_permiso_storage");
    expect(clasificarFallo("subir", { storage: "storage/retry-limit-exceeded" }).codigo).toBe("red_subida");
    expect(clasificarFallo("subir", { storage: "storage/otra" }).codigo).toBe("subida_fallida");
    for (const c of ["sin_permiso_storage", "red_subida", "subida_fallida"]) expect(textoDeFallo(c, textoServidor)).not.toMatch(/(?<!no )(quedó guardado|se guardó)|listo/i);
  });
});

describe("interpretar la confirmación del servidor", () => {
  it("201 con docId → listo; 200 duplicado → listo con nota; escaneo → nota de escaneo", () => {
    expect(interpretarRegistro({ status: 201, cuerpo: { duplicado: false, docId: "d_x", estadoIngesta: "listo" } })).toEqual({ ok: true, nota: null });
    expect(interpretarRegistro({ status: 200, cuerpo: { duplicado: true, docId: "d_x" } })).toEqual({ ok: true, nota: "duplicado" });
    expect(interpretarRegistro({ status: 201, cuerpo: { docId: "d_x", estadoIngesta: "escaneo_pendiente" } })).toEqual({ ok: true, nota: "escaneo" });
  });
  it("un «éxito» sin la forma esperada NO se presenta como listo", () => {
    for (const cuerpo of [null, {}, { docId: 5 }, "ok"]) expect(interpretarRegistro({ status: 201, cuerpo }).ok).toBe(false);
    expect(interpretarRegistro({ status: 200, cuerpo: {} })).toMatchObject({ ok: false, ambiguo: true });
  });
  it("sin respuesta de red → fallo ambiguo", () => expect(interpretarRegistro("red")).toMatchObject({ ok: false, ambiguo: true }));
});
