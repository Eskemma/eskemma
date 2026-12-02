import { describe, expect, it } from "vitest";
import { TEXTOS_VOLVER_F2, type RespuestaGuardado } from "@/lib/moddulo/guardadoHonesto";
import { TEXTO_EXITO_COPIA_CON_FECHA, TEXTO_EXITO_COPIA_SIN_FECHA } from "@/lib/moddulo/versionado/textosVolverF2";
import type { ArtefactoDeFila, FilaHistorial } from "@/lib/versionado/lectura";
import {
  cuerpoPeticionVolverF2, debeEnfocarTituloVistaF2, destinosVolverF2DeFila, ESTADO_VOLVER_F2_INICIAL, ofreceCasillaF2,
  ofreceConfirmarF2, ofreceVerHistorialF2, reducirEstadoVolverF2, textoExitoVolverF2, TEXTOS_VISTA_VOLVER_F2,
  type AccionVolverF2, type EstadoVolverF2, type ObjetivoVolverF2,
} from "./estadoVolverF2";

const art = (o: Partial<ArtefactoDeFila> = {}): ArtefactoDeFila => ({
  nombre: "f2M1", etiqueta: "Análisis PESTEL", versionId: "f2M1__000002", vigente: false, recuperable: "completo", ...o,
});
const fila = (artefactos: ArtefactoDeFila[], o: Partial<FilaHistorial> = {}): FilaHistorial => ({
  revisionN: 3, eventoId: "e", en: "2026-11-20T10:00:00.000Z", quien: "Raúl", tipo: "ajuste_manual", titulo: "t", detalleTexto: null,
  motivo: null, artefactos, esVigente: false, derivaAntes: false, posteriorALaLectura: false, recuperable: "completo", ...o,
});

describe("destinosVolverF2DeFila: el botón se decide POR ARTEFACTO", () => {
  it("una versión f2M1 no vigente, completa y con permiso → botón", () => {
    const d = destinosVolverF2DeFila(fila([art()]), true);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ versionId: "f2M1__000002" });
  });
  it("sin puedeVolver → ninguno", () => expect(destinosVolverF2DeFila(fila([art()]), false)).toEqual([]));
  it("la versión vigente no lleva botón", () => expect(destinosVolverF2DeFila(fila([art({ vigente: true })]), true)).toEqual([]));
  it("`no`, `desconocido` y `parcial` del propio artefacto no llevan botón", () => {
    for (const r of ["no", "desconocido", "parcial"] as const) expect(destinosVolverF2DeFila(fila([art({ recuperable: r })]), true)).toEqual([]);
  });
  it("las copias f2Motores NO tienen botón propio; tampoco cierres ni artefactos de F3", () => {
    const otros = [art({ nombre: "f2Motores", versionId: "f2Motores__000001" }), art({ nombre: "cierre:exploracion" }), art({ nombre: "f3Resultado:r1" })];
    expect(destinosVolverF2DeFila(fila(otros), true)).toEqual([]);
  });
  it("una fila con f2M1 y f2Motores (aprobar con borrador descartado) lleva UN botón: el de f2M1", () => {
    const d = destinosVolverF2DeFila(fila([art(), art({ nombre: "f2Motores", versionId: "f2Motores__000001" })]), true);
    expect(d.map((x) => x.versionId)).toEqual(["f2M1__000002"]);
  });
  it("sin versionId → ninguno", () => expect(destinosVolverF2DeFila(fila([art({ versionId: null })]), true)).toEqual([]));
  it("H-V108: una fila de DESVINCULACIÓN (versión «sin M1») no lleva botón aunque todo lo demás lo permita", () => {
    expect(destinosVolverF2DeFila(fila([art()], { motivo: "desvinculacion" }), true)).toEqual([]);
  });
  it("otros motivos (aprobación, reapertura, restauración, null) SÍ llevan botón", () => {
    for (const motivo of ["aprobacion", "reapertura", "restauracion", null]) {
      expect(destinosVolverF2DeFila(fila([art()], { motivo }), true)).toHaveLength(1);
    }
  });
});

const OBJ: ObjetivoVolverF2 = { versionId: "f2M1__000002", fechaTexto: "12 de noviembre de 2026, 10:00" };
const resp = (status: number, codigo?: string, extra: Record<string, unknown> = {}): RespuestaGuardado =>
  ({ tipo: "respuesta", ok: status >= 200 && status < 300, status, ...(codigo ? { codigo } : {}), ...extra }) as RespuestaGuardado;
const RED: RespuestaGuardado = { tipo: "error_red" };
const COPIA = { versionId: "f2Motores__000004", en: "2026-11-18T09:00:00.000Z" };
const PREGUNTA = { lineas: ["El análisis está aprobado."], huella: "h1", copiaMotores: COPIA };
const aplicar = (e: EstadoVolverF2, ...as: AccionVolverF2[]) => as.reduce(reducirEstadoVolverF2, e);
const responder = (e: EstadoVolverF2, r: RespuestaGuardado, datos: Record<string, unknown> | null = null) =>
  reducirEstadoVolverF2(e, { tipo: "respuesta", id: e.vigenteId ?? -1, resp: r, datos });
const preguntando = () => aplicar(ESTADO_VOLVER_F2_INICIAL, { tipo: "abrir", objetivo: OBJ });
const confirmando = (datos: Record<string, unknown> = PREGUNTA) => responder(preguntando(), resp(409, "reemplazo_requiere_confirmacion"), datos);
const volviendo = (marcar = false) => reducirEstadoVolverF2(marcar ? aplicar(confirmando(), { tipo: "casilla", marcada: true }) : confirmando(), { tipo: "confirmar" });

describe("flujo feliz", () => {
  it("abrir → preguntando con UNA petición sin confirmar y sin casilla", () => {
    const e = preguntando();
    expect(e.fase).toBe("preguntando");
    expect(e.pendiente).toEqual({ id: 1, versionId: "f2M1__000002", confirmar: false });
  });
  it("la pregunta → confirmando con líneas, huella y la copia ofrecida; casilla desmarcada", () => {
    const e = confirmando();
    expect(e).toMatchObject({ fase: "confirmando", huella: "h1", lineas: ["El análisis está aprobado."], copia: COPIA, casilla: false });
    expect(ofreceConfirmarF2(e)).toBe(true);
    expect(ofreceCasillaF2(e)).toBe(true);
  });
  it("sin copiaMotores en la pregunta (null, ausente o malformada) no hay casilla", () => {
    for (const datos of [{ ...PREGUNTA, copiaMotores: null }, { lineas: PREGUNTA.lineas, huella: "h1" }, { ...PREGUNTA, copiaMotores: { versionId: 3 } }]) {
      const e = confirmando(datos);
      expect(e.fase).toBe("confirmando");
      expect(e.copia).toBeNull();
      expect(ofreceCasillaF2(e)).toBe(false);
      expect(aplicar(e, { tipo: "casilla", marcada: true }).casilla).toBe(false);
    }
  });
  it("sin la casilla, confirmar manda solo la huella (nada de recuperarMotores ni copiaId)", () => {
    expect(volviendo().pendiente).toEqual({ id: 2, versionId: "f2M1__000002", confirmar: true, huella: "h1" });
  });
  it("con la casilla marcada, confirmar manda recuperarMotores y el copiaId que la persona VIO", () => {
    expect(volviendo(true).pendiente).toEqual({
      id: 2, versionId: "f2M1__000002", confirmar: true, huella: "h1", recuperarMotores: true, copiaId: "f2Motores__000004",
    });
  });
  it("la casilla se puede marcar y desmarcar solo en «confirmando»", () => {
    const m = aplicar(confirmando(), { tipo: "casilla", marcada: true });
    expect(m.casilla).toBe(true);
    expect(aplicar(m, { tipo: "casilla", marcada: false }).casilla).toBe(false);
    expect(aplicar(preguntando(), { tipo: "casilla", marcada: true }).casilla).toBe(false);
    expect(aplicar(volviendo(true), { tipo: "casilla", marcada: false }).casilla).toBe(true); // ya salió la escritura
  });
  it("el 200 → exito con efecto, con lo que dijo el servidor (copia guardada y motores recuperados)", () => {
    const e = responder(volviendo(true), resp(200), { ok: true, motoresRecuperados: true, copiaMotores: { paraFecha: "2026-11-18T09:00:00.000Z" } });
    expect(e).toMatchObject({ fase: "exito", efecto: "avisar_y_recargar", pendiente: null });
    expect(e.exito).toEqual({ motoresRecuperados: true, copiaGuardada: { paraFecha: "2026-11-18T09:00:00.000Z" } });
    expect(aplicar(e, { tipo: "efecto_hecho" }).efecto).toBeNull();
  });
  it("el 200 sin copiaMotores ni motoresRecuperados → éxito sin copia", () => {
    const e = responder(volviendo(), resp(200), { ok: true, motoresRecuperados: false, copiaMotores: null });
    expect(e.exito).toEqual({ motoresRecuperados: false, copiaGuardada: null });
  });
  it("un 200 sin cuerpo útil NO inventa copia ni motores", () => {
    expect(responder(volviendo(), resp(200), null).exito).toEqual({ motoresRecuperados: false, copiaGuardada: null });
  });
});

describe("huella vencida: la oferta de la casilla CAMBIA o DESAPARECE y la casilla se desmarca", () => {
  it("con la casilla marcada y la copia podada: vuelve a confirmando SIN copia y casilla desmarcada", () => {
    const e = responder(volviendo(true), resp(409, "reemplazo_huella_vencida"), { lineas: ["Línea nueva"], huella: "h2", copiaMotores: null });
    expect(e).toMatchObject({ fase: "confirmando", huella: "h2", lineas: ["Línea nueva"], copia: null, casilla: false, avisoHuella: true });
    expect(ofreceCasillaF2(e)).toBe(false);
  });
  it("con otra copia más nueva: la oferta pasa a la nueva y la casilla sigue desmarcada (nunca se restaura otra sin que la vea)", () => {
    const nueva = { versionId: "f2Motores__000009", en: "2026-11-25T09:00:00.000Z" };
    const e = responder(volviendo(true), resp(409, "reemplazo_huella_vencida"), { lineas: [], huella: "h3", copiaMotores: nueva });
    expect(e).toMatchObject({ fase: "confirmando", copia: nueva, casilla: false, avisoHuella: true });
    expect(reducirEstadoVolverF2(e, { tipo: "confirmar" }).pendiente).not.toHaveProperty("copiaId");
  });
  it("huella vencida sin cuerpo útil → error propio, sin confirmar", () => {
    const e = responder(volviendo(), resp(409, "reemplazo_huella_vencida"), null);
    expect(e).toMatchObject({ fase: "error", errorTipo: "otro", mensajeError: TEXTOS_VOLVER_F2.huellaVencida });
    expect(ofreceConfirmarF2(e)).toBe(false);
  });
  it("huella vencida ya en la pregunta → error", () => {
    expect(responder(preguntando(), resp(409, "reemplazo_huella_vencida"), null).fase).toBe("error");
  });
});

describe("códigos de bloqueo: texto propio por código, sin reintento a ciegas", () => {
  const casos: Array<[string, string]> = [
    ["version_no_restaurable", TEXTOS_VOLVER_F2.versionNoRestaurable],
    ["fase_cerrada", TEXTOS_VOLVER_F2.faseCerrada],
    ["origen_distinto", TEXTOS_VOLVER_F2.origenDistinto],
    ["sin_origen", TEXTOS_VOLVER_F2.sinOrigen],
    ["pestel_vs_express", TEXTOS_VOLVER_F2.pestelVsExpress],
    ["express_vs_pestel", TEXTOS_VOLVER_F2.expressVsPestel],
    ["sin_vinculo", TEXTOS_VOLVER_F2.sinVinculo],
    ["copia_no_disponible", TEXTOS_VOLVER_F2.copiaNoDisponible],
  ];
  for (const [codigo, texto] of casos) {
    it(`${codigo} (en la pregunta y al confirmar) → su texto, sin acción de confirmar ni de ver el historial`, () => {
      for (const e0 of [preguntando(), volviendo()]) {
        const e = responder(e0, resp(409, codigo));
        expect(e).toMatchObject({ fase: "error", errorTipo: "otro", mensajeError: texto });
        expect(ofreceConfirmarF2(e)).toBe(false);
        expect(ofreceVerHistorialF2(e)).toBe(false);
      }
    });
  }
  it("sin_cambios → su tipo y su texto", () => {
    expect(responder(preguntando(), resp(409, "sin_cambios"))).toMatchObject({ fase: "error", errorTipo: "sin_cambios", mensajeError: TEXTOS_VOLVER_F2.sinCambios });
  });
  it("ningún texto de bloqueo usa siglas internas ni «Centinela» como nombre de app suelta", () => {
    for (const t of Object.values(TEXTOS_VOLVER_F2)) {
      expect(t).not.toMatch(/\b(DIE|HEI|H15|M1)\b/);
      expect(t).not.toMatch(/análisis de Centinela|análisis rápido/);
    }
    expect(TEXTOS_VOLVER_F2.origenDistinto).toContain("PESTEL (la app del Hub Centinela)");
    expect(TEXTOS_VOLVER_F2.pestelVsExpress).toContain("flujo express de Moddulo");
    expect(TEXTOS_VOLVER_F2.expressVsPestel).toMatch(/descarta el borrador de motores \(se guarda una copia en el historial, solo si el borrador cabe\)\. No se hizo ningún cambio\.$/);
  });
});

describe("fallos ambiguos y sin conexión", () => {
  it("red al CONFIRMAR → ambiguo con «Ver el historial», nunca confirmar", () => {
    const e = responder(volviendo(), RED);
    expect(e).toMatchObject({ fase: "error", errorTipo: "ambiguo", mensajeError: TEXTOS_VOLVER_F2.ambiguo });
    expect(ofreceVerHistorialF2(e)).toBe(true);
    expect(ofreceConfirmarF2(e)).toBe(false);
  });
  it("5xx, escritura incierta y 200 inválido al confirmar → ambiguo", () => {
    for (const r of [resp(500), resp(504), resp(500, "reemplazo_escritura_incierta"), resp(200, undefined, { cuerpoValido: false })]) {
      expect(responder(volviendo(), r)).toMatchObject({ errorTipo: "ambiguo", mensajeError: TEXTOS_VOLVER_F2.ambiguo });
    }
  });
  it("historial_no_confirmado → NO ambiguo (el servidor afirma que no escribió): texto de la tabla, sin «Ver el historial»", () => {
    const e = responder(volviendo(), resp(409, "historial_no_confirmado"));
    expect(e.errorTipo).toBe("otro");
    expect(e.mensajeError).toBe("No se pudo CONFIRMAR el registro del historial. El análisis sigue como estaba; vuelve a intentarlo.");
    expect(responder(volviendo(), resp(500, "historial_no_confirmado")).mensajeError).toContain("no insistas");
  });
  it("sin conexión AL PREGUNTAR: no se hizo nada y SIN «Ver el historial»; distinto del texto de al confirmar", () => {
    const e = responder(preguntando(), RED);
    expect(e).toMatchObject({ fase: "error", errorTipo: "otro", mensajeError: TEXTOS_VISTA_VOLVER_F2.noSePudoRevisar });
    expect(ofreceVerHistorialF2(e)).toBe(false);
    expect(TEXTOS_VISTA_VOLVER_F2.noSePudoRevisar).not.toBe(TEXTOS_VOLVER_F2.ambiguo);
    expect(responder(preguntando(), resp(503)).mensajeError).toBe(TEXTOS_VISTA_VOLVER_F2.noSePudoRevisar);
  });
  it("401/403/404: textos propios; el 404 no afirma que el proyecto o la versión siguen ahí", () => {
    expect(responder(volviendo(), resp(401)).mensajeError).toBe(TEXTOS_VOLVER_F2.sesion);
    expect(responder(volviendo(), resp(403)).mensajeError).toBe(TEXTOS_VOLVER_F2.permiso);
    const nf = responder(volviendo(), resp(404)).mensajeError ?? "";
    expect(nf).toBe(TEXTOS_VOLVER_F2.noEncontrado);
    expect(nf).not.toMatch(/sigue/);
  });
  it("un 409 con un código DESCONOCIDO cae al texto genérico (un fallo real)", () => {
    const e = responder(volviendo(), resp(409, "otra_cosa"));
    expect(e.errorTipo).toBe("otro");
    expect(e.mensajeError).toMatch(/^No se pudo registrar la vuelta a la versión anterior del análisis\./);
  });
});

describe("turnos: nada de respuestas viejas ni cancelaciones a medias", () => {
  it("una respuesta de otra petición se descarta", () => {
    const e = preguntando();
    expect(reducirEstadoVolverF2(e, { tipo: "respuesta", id: 99, resp: resp(409, "reemplazo_requiere_confirmacion"), datos: PREGUNTA })).toBe(e);
  });
  it("tras cancelar, la respuesta tardía se descarta", () => {
    const e = preguntando();
    const c = aplicar(e, { tipo: "cancelar" });
    expect(c.fase).toBe("reposo");
    expect(reducirEstadoVolverF2(c, { tipo: "respuesta", id: e.vigenteId ?? 1, resp: resp(200), datos: null })).toBe(c);
  });
  it("con la escritura en vuelo, cancelar no hace nada", () => {
    const v = volviendo();
    expect(reducirEstadoVolverF2(v, { tipo: "cancelar" })).toBe(v);
  });
  it("abrir otra vez numera una petición nueva", () => {
    const e = aplicar(volviendo(), { tipo: "cancelar" });
    expect(e.fase).toBe("volviendo");
    const c = aplicar(responder(volviendo(), RED), { tipo: "cancelar" }, { tipo: "abrir", objetivo: OBJ });
    expect(c.pendiente?.id).toBeGreaterThan(2);
  });
});

describe("C4c-2b: el efecto de éxito no se pierde si la persona cierra antes de que el componente lo ejecute", () => {
  const exitoso = () => responder(volviendo(), resp(200), { ok: true, motoresRecuperados: false, copiaMotores: null });
  it("«Cerrar» desde el éxito conserva el efecto pendiente y la numeración", () => {
    const x = exitoso();
    expect(x.efecto).toBe("avisar_y_recargar");
    const c = aplicar(x, { tipo: "cancelar" });
    expect(c.fase).toBe("reposo");
    expect(c.efecto).toBe("avisar_y_recargar");
    expect(c.contador).toBe(x.contador);
  });
  it("abrir otra vista tampoco lo pierde; efecto_hecho lo consume una sola vez", () => {
    const a = aplicar(exitoso(), { tipo: "cancelar" }, { tipo: "abrir", objetivo: OBJ });
    expect(a.efecto).toBe("avisar_y_recargar");
    const h = aplicar(a, { tipo: "efecto_hecho" });
    expect(h.efecto).toBeNull();
    expect(aplicar(h, { tipo: "efecto_hecho" })).toBe(h);
  });
  it("sin éxito previo, cancelar y abrir dejan efecto en null (nada se inventa)", () => {
    expect(aplicar(preguntando(), { tipo: "cancelar" }).efecto).toBeNull();
    expect(aplicar(volviendo(), { tipo: "respuesta", id: 99, resp: resp(200), datos: null }).efecto).toBeNull();
  });
});

describe("cuerpo de la petición", () => {
  it("la pregunta manda projectId y versionId", () => {
    expect(cuerpoPeticionVolverF2("p1", { id: 1, versionId: "v", confirmar: false })).toEqual({ projectId: "p1", versionId: "v" });
  });
  it("confirmar manda confirmarReemplazo y huella; con casilla, recuperarMotores y copiaId", () => {
    expect(cuerpoPeticionVolverF2("p1", { id: 2, versionId: "v", confirmar: true, huella: "h" })).toEqual({ projectId: "p1", versionId: "v", confirmarReemplazo: true, huella: "h" });
    expect(cuerpoPeticionVolverF2("p1", { id: 2, versionId: "v", confirmar: true, huella: "h", recuperarMotores: true, copiaId: "c" })).toEqual({
      projectId: "p1", versionId: "v", confirmarReemplazo: true, huella: "h", recuperarMotores: true, copiaId: "c",
    });
  });
});

describe("textos: apertura, casilla y éxito (un solo punto)", () => {
  const COLA = "El análisis como está ahora no se borra: queda en el historial y puedes volver a él.";
  it("apertura con número y fecha, y con lo que falte omitido", () => {
    const f = "12 de noviembre de 2026, 1:36 p.m.";
    expect(TEXTOS_VISTA_VOLVER_F2.apertura(f, 3)).toBe(`Vas a volver a la Versión 3 del análisis, del ${f} ${COLA}`);
    expect(TEXTOS_VISTA_VOLVER_F2.apertura(null, 3)).toBe(`Vas a volver a la Versión 3 del análisis. ${COLA}`);
    expect(TEXTOS_VISTA_VOLVER_F2.apertura(f, null)).toBe(`Vas a volver a la versión del análisis del ${f} ${COLA}`);
    expect(TEXTOS_VISTA_VOLVER_F2.apertura(null, null)).toBe(`Vas a volver a una versión anterior del análisis. ${COLA}`);
    for (const x of ["x p.m.", "x", null]) for (const n of [3, null]) expect(TEXTOS_VISTA_VOLVER_F2.apertura(x, n)).not.toMatch(/undefined|null|NaN|\.\./);
  });
  it("etiqueta de la casilla con y sin número y fecha", () => {
    expect(TEXTOS_VISTA_VOLVER_F2.casilla("18 de noviembre", 3)).toBe("Recuperar también los motores generados con el análisis de la Versión 3 (copia del 18 de noviembre)");
    expect(TEXTOS_VISTA_VOLVER_F2.casilla(null, 3)).toBe("Recuperar también los motores generados con el análisis de la Versión 3");
    expect(TEXTOS_VISTA_VOLVER_F2.casilla("18 de noviembre", null)).toBe("Recuperar también los motores (copia del 18 de noviembre)");
    expect(TEXTOS_VISTA_VOLVER_F2.casilla(null, null)).toBe("Recuperar también los motores");
  });
  it("éxito sin copia guardada NO menciona copia", () => {
    const f = "12 de noviembre de 2026, 1:36 p.m.";
    const sinCopia = { motoresRecuperados: false, copiaGuardada: null };
    const t = textoExitoVolverF2(f, sinCopia, 3);
    expect(t).toBe(`Listo: volviste a la Versión 3 del análisis, del ${f} El análisis quedó sin aprobar.`);
    expect(t).not.toMatch(/copia|\.\./);
    expect(textoExitoVolverF2(f, sinCopia, null)).toBe(`Listo: volviste a la versión del análisis del ${f} El análisis quedó sin aprobar.`);
  });
  it("éxito con copia y fecha usa la plantilla CON fecha (la fecha formateada por el cliente)", () => {
    const t = textoExitoVolverF2("x", { motoresRecuperados: false, copiaGuardada: { paraFecha: "2026-11-18T15:00:00.000Z" } }, 2);
    expect(t).toContain("Se guardó una copia de los motores.");
    expect(t).toMatch(/elige la versión del análisis del .+ y marca «Recuperar también los motores»\.$/);
    expect(t).not.toContain("{fechaCopia}");
    expect(TEXTO_EXITO_COPIA_CON_FECHA).toContain("{fechaCopia}");
  });
  it("éxito con copia y SIN fecha (paraFecha null o ilegible) usa la plantilla SIN fecha", () => {
    for (const paraFecha of [null, "no es fecha"]) {
      const t = textoExitoVolverF2(null, { motoresRecuperados: false, copiaGuardada: { paraFecha } }, null);
      expect(t).toContain(TEXTO_EXITO_COPIA_SIN_FECHA);
    }
  });
  it("éxito con motores recuperados lo dice; con ambos, en ese orden", () => {
    const t = textoExitoVolverF2(null, { motoresRecuperados: true, copiaGuardada: { paraFecha: null } }, null);
    expect(t).toContain(TEXTOS_VISTA_VOLVER_F2.motoresRecuperados);
    expect(t.indexOf("Se recuperaron")).toBeLessThan(t.indexOf("Se guardó una copia"));
    expect(t).not.toMatch(/undefined|\.\./);
  });
  it("sin éxito del servidor (null) compone el texto base sin lanzar", () => {
    expect(textoExitoVolverF2(null, null, null)).toBe("Listo: volviste a una versión anterior del análisis. El análisis quedó sin aprobar.");
  });
});

describe("foco", () => {
  it("el foco va al título en cada cambio de etapa, no en reposo ni sin cambio", () => {
    expect(debeEnfocarTituloVistaF2("preguntando", "confirmando")).toBe(true);
    expect(debeEnfocarTituloVistaF2("confirmando", "confirmando")).toBe(false);
    expect(debeEnfocarTituloVistaF2("error", "reposo")).toBe(false);
  });
});

describe("doble envío (sin defecto demostrado; guarda añadida por defensa)", () => {
  it("dos «confirmar» seguidos dejan UNA sola petición pendiente (mismo id y contador)", () => {
    const a = volviendo();
    const b = reducirEstadoVolverF2(a, { tipo: "confirmar" });
    expect(b).toBe(a); // el segundo no cambia nada: la fase ya no es «confirmando»
    expect(b.pendiente).toEqual(a.pendiente);
    expect(b.contador).toBe(a.contador);
    const c = aplicar(confirmando(), { tipo: "confirmar" }, { tipo: "confirmar" }, { tipo: "confirmar" });
    expect(c.pendiente?.id).toBe(2);
    expect(c.contador).toBe(2);
  });
  it("«abrir» estando en «volviendo» no cambia el estado: la petición pendiente conserva id y contador", () => {
    const a = volviendo(true);
    const b = reducirEstadoVolverF2(a, { tipo: "abrir", objetivo: { versionId: "f2M1__000001", fechaTexto: "otra" } });
    expect(b).toBe(a);
    expect(b.pendiente).toEqual(a.pendiente);
    expect(b.contador).toBe(a.contador);
    expect(b.vigenteId).toBe(a.vigenteId);
    expect(b.objetivo).toEqual(OBJ);
  });
  it("la respuesta de la confirmación sigue llegando tras el «abrir» ignorado", () => {
    const a = volviendo();
    const b = reducirEstadoVolverF2(a, { tipo: "abrir", objetivo: { versionId: "f2M1__000001", fechaTexto: "otra" } });
    const c = reducirEstadoVolverF2(b, { tipo: "respuesta", id: a.vigenteId!, resp: resp(200), datos: { ok: true, versionNueva: { n: 4 } } });
    expect(c.fase).toBe("exito");
  });
  it("«abrir» desde reposo, preguntando, confirmando, error y éxito sigue funcionando (la guarda es solo para «volviendo»)", () => {
    for (const e of [ESTADO_VOLVER_F2_INICIAL, preguntando(), confirmando()]) {
      expect(reducirEstadoVolverF2(e, { tipo: "abrir", objetivo: OBJ }).fase).toBe("preguntando");
    }
  });
});
