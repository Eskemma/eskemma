// C4c-2a — «volver a una versión anterior del análisis de la Fase 2»: acción PROPIA (`volver_a_version_f2`), textos propios
// por código del servidor. Cableado paralelo al de F3: la acción de F3 NO cambia (pruebas de F3 sin editar, salvo el conteo).
import { describe, expect, it } from "vitest";
import {
  ACCIONES_SIMPLES, decidirReemplazoAnalisis, decidirResultadoGuardado, GRUPO_ACCION, TEXTOS_VOLVER, TEXTOS_VOLVER_F2,
  type RespuestaGuardado,
} from "./guardadoHonesto";

const r = (status: number, codigo?: string, extra: Record<string, unknown> = {}): RespuestaGuardado =>
  ({ tipo: "respuesta", ok: status >= 200 && status < 300, status, ...(codigo ? { codigo } : {}), ...extra }) as RespuestaGuardado;
const RED: RespuestaGuardado = { tipo: "error_red" };
const msg = (resp: RespuestaGuardado) => decidirResultadoGuardado("volver_a_version_f2", resp).mensajeError ?? "";

describe("volver_a_version_f2", () => {
  it("es una acción SIMPLE y la de F3 sigue donde estaba", () => {
    expect(GRUPO_ACCION.volver_a_version_f2).toBe("simple");
    expect(ACCIONES_SIMPLES).toContain("volver_a_version_f2");
    expect(GRUPO_ACCION.volver_a_version).toBe("simple");
  });
  it("los tres 409 de la familia (i) se reconocen por CÓDIGO igual que en F3", () => {
    expect(decidirReemplazoAnalisis(r(409, "reemplazo_requiere_confirmacion"), {}, "volver_a_version_f2").tipo).toBe("requiere_confirmacion");
    expect(decidirReemplazoAnalisis(r(409, "reemplazo_huella_vencida"), {}, "volver_a_version_f2").tipo).toBe("huella_vencida");
    expect(decidirReemplazoAnalisis(r(409, "reemplazo_bloqueado"), {}, "volver_a_version_f2").tipo).toBe("bloqueado");
  });
  it("un 200 con cuerpo válido es éxito; con cuerpo inválido es ambiguo", () => {
    expect(decidirResultadoGuardado("volver_a_version_f2", r(200)).exito).toBe(true);
    expect(msg(r(200, undefined, { cuerpoValido: false }))).toBe(TEXTOS_VOLVER_F2.ambiguo);
  });
  const porCodigo: Array<[string, string]> = [
    ["reemplazo_huella_vencida", TEXTOS_VOLVER_F2.huellaVencida],
    ["version_no_restaurable", TEXTOS_VOLVER_F2.versionNoRestaurable],
    ["fase_cerrada", TEXTOS_VOLVER_F2.faseCerrada],
    ["origen_distinto", TEXTOS_VOLVER_F2.origenDistinto],
    ["sin_origen", TEXTOS_VOLVER_F2.sinOrigen],
    ["pestel_vs_express", TEXTOS_VOLVER_F2.pestelVsExpress],
    ["express_vs_pestel", TEXTOS_VOLVER_F2.expressVsPestel],
    ["sin_vinculo", TEXTOS_VOLVER_F2.sinVinculo],
    ["sin_cambios", TEXTOS_VOLVER_F2.sinCambios],
    ["copia_no_disponible", TEXTOS_VOLVER_F2.copiaNoDisponible],
  ];
  for (const [codigo, texto] of porCodigo) it(`409 ${codigo} → su texto exacto`, () => expect(msg(r(409, codigo))).toBe(texto));
  it("los textos que mandó Raúl, EXACTOS", () => {
    expect(TEXTOS_VOLVER_F2.versionNoRestaurable).toBe("Esa versión no se puede recuperar: corresponde a un momento en que el proyecto no tenía análisis, o se guardó incompleta. No se hizo ningún cambio.");
    expect(TEXTOS_VOLVER_F2.origenDistinto).toBe("Esa versión viene de otro análisis de PESTEL (la app del Hub Centinela) distinto al que tiene el proyecto ahora. Para volver a ella, vincula primero ese mismo análisis. No se hizo ningún cambio.");
    expect(TEXTOS_VOLVER_F2.sinOrigen).toBe("Esa versión viene de un análisis de PESTEL guardado antes de que el sistema registrara de dónde provenía, así que no se puede volver a ella con seguridad. Elige otra versión. No se hizo ningún cambio.");
    expect(TEXTOS_VOLVER_F2.sinVinculo).toBe("Esa versión viene de un análisis de PESTEL y el proyecto ya no está vinculado. Para volver a ella, vincula de nuevo ese mismo análisis. No se hizo ningún cambio.");
  });
  it("`version_no_restaurable` de F2 NO dice «demasiado grande» (eso es de F3) y el de F3 no cambia", () => {
    expect(msg(r(409, "version_no_restaurable"))).not.toMatch(/demasiado grande/);
    expect(decidirResultadoGuardado("volver_a_version", r(409, "version_no_restaurable")).mensajeError).toBe(TEXTOS_VOLVER.versionNoRestaurable);
  });
  it("copia_no_disponible solo existe en F2: en F3 cae al genérico", () => {
    expect(decidirResultadoGuardado("volver_a_version", r(409, "copia_no_disponible")).mensajeError).toMatch(/^No se pudo registrar la vuelta a la versión anterior\./);
  });
  it("fallos ambiguos: red, 5xx y escritura incierta → «No se pudo CONFIRMAR», nunca «sigue como estaba»", () => {
    for (const x of [RED, r(500), r(502), r(500, "reemplazo_escritura_incierta")]) {
      expect(msg(x)).toBe(TEXTOS_VOLVER_F2.ambiguo);
      expect(msg(x)).not.toMatch(/sigue como estaba/);
    }
  });
  it("401, 403 y 404; el 404 no afirma que el proyecto sigue ahí", () => {
    expect(msg(r(401))).toBe(TEXTOS_VOLVER_F2.sesion);
    expect(msg(r(403))).toBe(TEXTOS_VOLVER_F2.permiso);
    expect(msg(r(404))).toBe(TEXTOS_VOLVER_F2.noEncontrado);
    expect(TEXTOS_VOLVER_F2.noEncontrado).not.toMatch(/sigue/);
  });
  it("historial_no_confirmado: 409 reintentable, 500 «no insistas»; dice «El análisis sigue como estaba»", () => {
    expect(msg(r(409, "historial_no_confirmado"))).toBe("No se pudo CONFIRMAR el registro del historial. El análisis sigue como estaba; vuelve a intentarlo.");
    expect(msg(r(500, "historial_no_confirmado"))).toBe("No se pudo CONFIRMAR el registro del historial. El análisis sigue como estaba. Si vuelve a pasar, no insistas: hay que revisarlo.");
  });
  it("el 409 genérico sin código conocido usa la consecuencia propia de F2", () => {
    expect(msg(r(409, "otra"))).toMatch(/El análisis sigue como estaba\.$/);
  });
  it("ningún texto usa «análisis rápido» ni «análisis de Centinela»; PESTEL va con «la app del Hub Centinela»", () => {
    for (const t of Object.values(TEXTOS_VOLVER_F2)) {
      expect(t).not.toMatch(/análisis rápido|análisis de Centinela/);
      if (/PESTEL/.test(t)) expect(t).toMatch(/PESTEL( \(la app del Hub Centinela\))?/);
    }
    expect(TEXTOS_VOLVER_F2.origenDistinto).toContain("PESTEL (la app del Hub Centinela)");
    expect(TEXTOS_VOLVER_F2.pestelVsExpress).toContain("PESTEL (la app del Hub Centinela)");
    expect(TEXTOS_VOLVER_F2.expressVsPestel).toContain("PESTEL (la app del Hub Centinela)");
  });
});
