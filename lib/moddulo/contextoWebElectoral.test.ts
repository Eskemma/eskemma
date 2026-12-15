// lib/moddulo/contextoWebElectoral.test.ts
// H-V112 — qué muestra el widget del contexto electoral web y cuándo aplica. «No se encontró» y «No se pudo consultar»
// nunca comparten texto; una respuesta perdida en la búsqueda es ambigua (pudo cobrarse) y no ofrece reintento a ciegas.
import { describe, expect, it } from "vitest";
import {
  TEXTO_NO_SE_PUDO_LEER,
  TEXTO_SIN_CONSULTA,
  TEXTO_SIN_RESULTADOS,
  TEXTO_FALLO_BUSQUEDA,
  TEXTO_FALLO_MODELO,
  aplicaContextoWeb,
  etiquetaTerritorioWeb,
  vistaTrasBusqueda,
  vistaTrasLecturaCache,
} from "./contextoWebElectoral";
import { textosModalAutorizacionIA, MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION } from "./textosAutorizacionIA";
import type { RespuestaGuardado } from "./guardadoHonesto";
import type { Territorio } from "@/types/pestel.types";

const CO = { nivel: "estatal", nombre: "x", pais: "Colombia", estado: "Antioquia", municipio: "Medellín" } as Territorio;
const POS = { disponible: true, indicadores: [{ nombre: "n", valor: "v", fuente: "f", url: "u", fecha: null }] };
const ok = (status = 200): RespuestaGuardado => ({ tipo: "respuesta", ok: true, status });
const no = (status: number, codigo?: string): RespuestaGuardado => ({ tipo: "respuesta", ok: false, status, ...(codigo ? { codigo } : {}) });
const RED: RespuestaGuardado = { tipo: "error_red" };

describe("aplicaContextoWeb (misma condición en la página y en el servidor)", () => {
  it.each(["electoral", "gubernamental", "legislativo"])("aplica a %s fuera de México", (type) => {
    expect(aplicaContextoWeb({ type, territorio: CO })).toBe(true);
  });
  it("no aplica a México (lo que reconoce isMexico: «México» o sin país, por compatibilidad), sin territorio ni a ciudadano", () => {
    for (const pais of ["México", undefined, ""]) expect(aplicaContextoWeb({ type: "electoral", territorio: { ...CO, pais } as Territorio })).toBe(false);
    expect(aplicaContextoWeb({ type: "electoral", territorio: null })).toBe(false);
    expect(aplicaContextoWeb({ type: "ciudadano", territorio: CO })).toBe(false);
    expect(aplicaContextoWeb({ type: null, territorio: CO })).toBe(false);
  });
  it("etiqueta del territorio: las mismas partes que la búsqueda", () => {
    expect(etiquetaTerritorioWeb(CO)).toBe("Medellín, Antioquia, Colombia");
    expect(etiquetaTerritorioWeb(null)).toBe("este territorio");
  });
});

describe("vistaTrasLecturaCache (al abrir F2: gratis)", () => {
  it("con caché: los datos; sin caché: el texto decidido por Raúl", () => {
    expect(vistaTrasLecturaCache(ok(), { estado: "en_cache", resultado: POS })).toEqual({ fase: "datos", resultado: POS });
    expect(vistaTrasLecturaCache(ok(), { estado: "sin_consultar" })).toEqual({ fase: "sin_consulta" });
    expect(TEXTO_SIN_CONSULTA).toBe("No hay una consulta reciente guardada del contexto electoral de la web.");
  });
  it("cualquier fallo (red, 4xx, 5xx, no_se_pudo_leer, cuerpo raro): «no se pudo leer» y el botón disponible", () => {
    for (const [r, d] of [[RED, {}], [no(400, "parametro_invalido"), {}], [no(404), {}], [no(500), {}], [ok(), { estado: "no_se_pudo_leer" }], [ok(), { estado: "en_cache", resultado: "x" }]] as const) {
      expect(vistaTrasLecturaCache(r, d as Record<string, unknown>)).toEqual({ fase: "error", mensaje: TEXTO_NO_SE_PUDO_LEER, buscar: true });
    }
  });
});

describe("vistaTrasBusqueda (después de autorizar)", () => {
  it("encontrado y sin resultados tienen textos distintos", () => {
    expect(vistaTrasBusqueda(ok(), { estado: "encontrado", resultado: POS })).toEqual({ fase: "datos", resultado: POS });
    expect(vistaTrasBusqueda(ok(), { estado: "sin_resultados" })).toEqual({ fase: "sin_resultados" });
    expect(TEXTO_SIN_RESULTADOS).not.toBe(TEXTO_SIN_CONSULTA);
  });
  it("503 sin servicio y 502 fallida: «no se pudo consultar» y se puede volver a intentar", () => {
    const a = vistaTrasBusqueda(no(503, "servicio_no_configurado"), {});
    expect(a).toMatchObject({ fase: "error", buscar: true });
    expect((a as { mensaje: string }).mensaje).toMatch(/^No se pudo consultar el contexto electoral de la web: el servicio de búsqueda no está configurado\. No se buscó nada/);
    const b = vistaTrasBusqueda(no(502, "consulta_fallida"), {});
    expect(b).toMatchObject({ fase: "error", buscar: true });
    expect((b as { mensaje: string }).mensaje).toMatch(/^No se pudo consultar el contexto electoral de la web\. No se encontró ni se descartó/);
  });
  it("502 con etapa: un texto por etapa; el de modelo dice que la búsqueda ya se pagó y el de búsqueda que no se usó el modelo", () => {
    const a = vistaTrasBusqueda(no(502, "consulta_fallida"), { etapa: "busqueda" });
    expect(a).toEqual({ fase: "error", mensaje: TEXTO_FALLO_BUSQUEDA, buscar: true });
    const b = vistaTrasBusqueda(no(502, "consulta_fallida"), { etapa: "modelo" });
    expect(b).toEqual({ fase: "error", mensaje: TEXTO_FALLO_MODELO, buscar: true });
    expect(TEXTO_FALLO_MODELO).toMatch(/ya tuvo costo/);
    expect(TEXTO_FALLO_MODELO).toMatch(/otro costo/);
    expect(TEXTO_FALLO_BUSQUEDA).toMatch(/no se llegó a usar el modelo/);
    expect(TEXTO_FALLO_BUSQUEDA).not.toMatch(/costo/);
    // etapa desconocida o ausente: el texto genérico de siempre
    expect((vistaTrasBusqueda(no(502, "consulta_fallida"), { etapa: "otra" }) as { mensaje: string }).mensaje).toMatch(/^No se pudo consultar el contexto electoral de la web\. No se encontró/);
  });
  it("409 sin autorización: su texto y se puede volver a pulsar", () => {
    const v = vistaTrasBusqueda(no(409, "requiere_autorizacion_ia"), {});
    expect(v).toEqual({ fase: "error", mensaje: MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION.contexto_electoral_web, buscar: true });
  });
  it("respuesta perdida (red, 500 sin código, 200 ilegible): «No se pudo CONFIRMAR…», menciona el cobro y NO ofrece reintentar", () => {
    for (const [r, d] of [[RED, {}], [no(500), {}], [ok(), { estado: "otra cosa" }]] as const) {
      const v = vistaTrasBusqueda(r, d as Record<string, unknown>);
      expect(v).toMatchObject({ fase: "error", buscar: false });
      expect((v as { mensaje: string }).mensaje).toMatch(/^No se pudo CONFIRMAR la búsqueda del contexto electoral en la web: .* Puede que sí se haya hecho \(y cobrado\); recarga la página/);
    }
  });
  it("409 no_aplica y 404: sin reintento", () => {
    expect(vistaTrasBusqueda(no(409, "no_aplica"), {})).toMatchObject({ fase: "error", buscar: false });
    expect(vistaTrasBusqueda(no(404, "Proyecto no encontrado"), {})).toMatchObject({ fase: "error", buscar: false });
  });
});

describe("textos del modal (PROVISIONALES)", () => {
  it("nombran el territorio, el costo y la caché; el botón dice que autoriza", () => {
    const t = textosModalAutorizacionIA("contexto_electoral_web", { territorio: "Medellín, Antioquia, Colombia" });
    expect(t.titulo).toBe("Buscar contexto electoral en la web");
    expect(t.parrafos[0]).toContain("Medellín, Antioquia, Colombia");
    expect(t.parrafos.join(" ")).toMatch(/inteligencia artificial/);
    expect(t.parrafos.join(" ")).toMatch(/costo/);
    expect(t.confirmar).toBe("Autorizar y buscar");
    expect(t.cancelar).toBe("Cancelar");
  });
});
