// lib/moddulo/territorioIA.test.ts — ronda ABCD: entrada de la sugerencia (el corte es explícito) y qué muestra la
// pantalla tras «Verificar con asistente» y «Sugerir con IA».
import { describe, expect, it } from "vitest";
import {
  LIMITE_DESCRIPCION_SUGERENCIA,
  LIMITE_NOMBRE_SUGERENCIA,
  TEXTO_SIN_SENAL,
  TEXTO_SIN_VERIFICACION,
  prepararEntradaSugerencia,
  resolverAplicacionSugerencia,
  vistaTrasSugerencia,
  vistaTrasVerificacion,
} from "./territorioIA";
import { TEXTO_FALLO_BUSQUEDA, TEXTO_FALLO_MODELO } from "./contextoWebElectoral";
import type { RespuestaGuardado } from "./guardadoHonesto";

const ok: RespuestaGuardado = { tipo: "respuesta", ok: true, status: 200, cuerpoValido: true };
const no = (status: number, codigo?: string): RespuestaGuardado => ({ tipo: "respuesta", ok: false, status, codigo, cuerpoValido: true });
const RED: RespuestaGuardado = { tipo: "error_red" };

describe("prepararEntradaSugerencia", () => {
  it("dentro del límite no recorta ni avisa (recorta espacios de los bordes)", () => {
    const e = prepararEntradaSugerencia("  Campaña ", " Gubernatura ");
    expect(e).toEqual({ nombre: "Campaña", descripcion: "Gubernatura", avisos: [] });
  });
  it("el límite exacto (200 y 1000) pasa completo y sin aviso", () => {
    const e = prepararEntradaSugerencia("n".repeat(LIMITE_NOMBRE_SUGERENCIA), "d".repeat(LIMITE_DESCRIPCION_SUGERENCIA));
    expect(e.nombre).toHaveLength(200);
    expect(e.descripcion).toHaveLength(1000);
    expect(e.avisos).toEqual([]);
  });
  it("una descripción de 1300 caracteres: usa los primeros 1000 y AVISA cuántos eran (nunca en silencio)", () => {
    const e = prepararEntradaSugerencia("N", "d".repeat(1300));
    expect(e.descripcion).toBe("d".repeat(1000));
    expect(e.avisos).toEqual(["La descripción tiene 1300 caracteres: solo se usarán los primeros 1000."]);
  });
  it("un nombre de 250: lo mismo con su aviso; ambos largos dan dos avisos", () => {
    expect(prepararEntradaSugerencia("n".repeat(250), "d").avisos).toEqual(["El nombre tiene 250 caracteres: solo se usarán los primeros 200."]);
    expect(prepararEntradaSugerencia("n".repeat(250), "d".repeat(1001)).avisos).toHaveLength(2);
  });
});

describe("vistaTrasVerificacion", () => {
  const POS = { disponible: true, indicadores: [{ nombre: "n", valor: "v", fuente: "f", url: "https://u", fecha: null }] };
  it("con datos: los muestra; «sin datos» de verdad: el texto de siempre (sin error)", () => {
    expect(vistaTrasVerificacion(ok, POS)).toEqual({ fase: "datos", resultado: POS });
    expect(vistaTrasVerificacion(ok, { disponible: false, indicadores: [] })).toEqual({ fase: "sin_resultados", mensaje: TEXTO_SIN_VERIFICACION });
    expect(vistaTrasVerificacion(ok, { disponible: true, indicadores: [] })).toMatchObject({ fase: "sin_resultados" });
  });
  it("502 por etapa: un texto por etapa; el de modelo dice que la búsqueda ya tuvo costo", () => {
    expect(vistaTrasVerificacion(no(502, "consulta_fallida"), { etapa: "busqueda" })).toEqual({ fase: "error", mensaje: TEXTO_FALLO_BUSQUEDA });
    expect(vistaTrasVerificacion(no(502, "consulta_fallida"), { etapa: "modelo" })).toEqual({ fase: "error", mensaje: TEXTO_FALLO_MODELO });
    expect(TEXTO_FALLO_MODELO).toMatch(/ya tuvo costo/);
  });
  it("503 sin servicio: «no se buscó nada»; 409 no_aplica y 400 larga con su texto; red y 5xx ambiguos («No se pudo CONFIRMAR…»)", () => {
    expect((vistaTrasVerificacion(no(503, "servicio_no_configurado"), {}) as { mensaje: string }).mensaje).toMatch(/No se buscó nada/);
    expect((vistaTrasVerificacion(no(409, "no_aplica"), {}) as { mensaje: string }).mensaje).toMatch(/solo aplica a territorios fuera de México/);
    expect((vistaTrasVerificacion(no(400, "entrada_demasiado_larga"), {}) as { mensaje: string }).mensaje).toMatch(/demasiado largo/);
    for (const r of [RED, no(500), no(504)]) {
      const v = vistaTrasVerificacion(r, {});
      expect(v.fase).toBe("error");
      expect((v as { mensaje: string }).mensaje).toMatch(/^No se pudo CONFIRMAR la verificación del territorio/);
    }
  });
  it("etapa desconocida: el texto genérico (no dice nada de costo que no sepa)", () => {
    const v = vistaTrasVerificacion(no(502, "consulta_fallida"), { etapa: "desconocida" });
    expect((v as { mensaje: string }).mensaje).toBe("No se pudo verificar el territorio. No se confirmó ni se descartó nada; puedes intentarlo de nuevo.");
  });
});

describe("vistaTrasSugerencia", () => {
  it("solo confianza «alta» con un nivel válido se aplica (como antes)", () => {
    expect(vistaTrasSugerencia(ok, { nivel: "municipal", esPlural: true, confianza: "alta" })).toEqual({ fase: "aplicar", nivel: "municipal", esPlural: true });
    expect(vistaTrasSugerencia(ok, { nivel: "galaxia", esPlural: false, confianza: "alta" })).toEqual({ fase: "sin_senal", mensaje: TEXTO_SIN_SENAL });
  });
  it("confianza baja o ninguna: «sin señal» (el modelo sí respondió; no cambia el formulario)", () => {
    expect(vistaTrasSugerencia(ok, { nivel: "estatal", esPlural: false, confianza: "baja" }).fase).toBe("sin_senal");
    expect(vistaTrasSugerencia(ok, { nivel: null, esPlural: false, confianza: "ninguna" }).fase).toBe("sin_senal");
  });
  it("una falla es un error, nunca «sin señal»: 502 dice que pudo tener costo; 409 y 400 con su texto; red ambigua", () => {
    expect((vistaTrasSugerencia(no(502, "consulta_fallida"), { etapa: "modelo" }) as { mensaje: string }).mensaje).toMatch(/pudo tener costo/);
    expect(vistaTrasSugerencia(no(409, "requiere_autorizacion_ia"), {}).fase).toBe("error");
    expect((vistaTrasSugerencia(no(400, "entrada_demasiado_larga"), {}) as { mensaje: string }).mensaje).toMatch(/demasiado largos/);
    expect((vistaTrasSugerencia(RED, {}) as { mensaje: string }).mensaje).toMatch(/^No se pudo CONFIRMAR la sugerencia del nivel territorial/);
  });
  it("un 200 sin la forma esperada no se toma por «sin señal»: es un error", () => {
    expect(vistaTrasSugerencia(ok, {}).fase).toBe("error");
  });
});

describe("resolverAplicacionSugerencia (la sugerencia nunca pisa un nivel elegido a mano)", () => {
  const aplicar = { fase: "aplicar", nivel: "municipal", esPlural: false } as const;
  it("sin cambios manuales del nivel durante la espera: se aplica tal cual", () => {
    expect(resolverAplicacionSugerencia(aplicar, 0, 0)).toBe(aplicar);
    expect(resolverAplicacionSugerencia(aplicar, 3, 3)).toBe(aplicar);
  });
  it("si el nivel se tocó durante la espera (aunque se haya vuelto al mismo): no se aplica y se dice qué sugería", () => {
    const v = resolverAplicacionSugerencia(aplicar, 0, 1);
    expect(v).toEqual({
      fase: "sin_aplicar",
      mensaje: "La IA sugería el nivel «Municipal», pero ya habías elegido uno mientras esperabas: no se cambió nada.",
    });
    expect(resolverAplicacionSugerencia({ fase: "aplicar", nivel: "distrito_local", esPlural: false }, 2, 4)).toMatchObject({ fase: "sin_aplicar" });
  });
  it("lo que no es «aplicar» (sin señal, error) pasa igual aunque el nivel se haya tocado", () => {
    const sinSenal = { fase: "sin_senal", mensaje: TEXTO_SIN_SENAL } as const;
    const error = { fase: "error", mensaje: "x" } as const;
    expect(resolverAplicacionSugerencia(sinSenal, 0, 5)).toBe(sinSenal);
    expect(resolverAplicacionSugerencia(error, 0, 5)).toBe(error);
  });
});
