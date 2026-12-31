// docs-1b-C1 — Base genérica de las operaciones: bloqueo por nombre, reductor, clasificación de respuestas, estado según la lista y foco. Lógica pura (H-V58).
import { describe, expect, it } from "vitest";
import { clasificarRespuesta, crearBloqueo, dondeVaElFoco, ESTADO_OPERACIONES_INICIAL, estadoDeDocId, reducirOperaciones, totalCerca, type ResultadoOperacion } from "./operaciones";
import { respuestaDeEjemplo } from "./__tests__/ejemplos";

const lista = (c: Parameters<typeof respuestaDeEjemplo>[0] = {}) => respuestaDeEjemplo(c);
const ok: ResultadoOperacion = { nivel: "ok", texto: "listo", deshacer: { docId: "d_1", clave: "a", nombre: "A" }, foco: { tipo: "deshacer" } };
const mal: ResultadoOperacion = { nivel: "error", texto: "falló", deshacer: null, foco: { tipo: "mismo_boton" } };

describe("bloqueo por nombre (síncrono)", () => {
  it("tomar un nombre libre da true y ocupado da false, al instante (dos clics seguidos mandan UNA petición)", () => {
    const b = crearBloqueo();
    expect(b.tomar("informe")).toBe(true);
    expect(b.tomar("informe")).toBe(false);
    expect(b.tiene("informe")).toBe(true);
  });
  it("otro nombre sigue libre; al soltar, el nombre vuelve a estar libre", () => {
    const b = crearBloqueo();
    b.tomar("a");
    expect(b.tomar("b")).toBe(true);
    b.soltar("a");
    expect(b.tomar("a")).toBe(true);
  });
});

describe("reductor de operaciones", () => {
  it("iniciar marca el nombre «en curso», limpia su error y el aviso; un nombre ya en curso NO se pisa (segunda capa del bloqueo)", () => {
    let s = reducirOperaciones({ ...ESTADO_OPERACIONES_INICIAL, errores: { a: "x" }, aviso: { texto: "viejo", deshacer: null } }, { t: "iniciar", clave: "a", docId: "d_1", accion: "quitar" });
    expect(s.enCurso).toEqual({ a: { accion: "quitar", docId: "d_1" } });
    expect(s.errores).toEqual({});
    expect(s.aviso).toBeNull();
    const otra = reducirOperaciones(s, { t: "iniciar", clave: "a", docId: "d_2", accion: "usar" });
    expect(otra).toBe(s);
    s = reducirOperaciones(s, { t: "iniciar", clave: "b", docId: "d_3", accion: "usar" });
    expect(Object.keys(s.enCurso)).toEqual(["a", "b"]);
  });
  it("un resultado «ok» va a la ÚNICA región de estado (con su «Deshacer»); un error va a la fila; en ambos se libera el nombre y se numera el foco", () => {
    let s = reducirOperaciones(ESTADO_OPERACIONES_INICIAL, { t: "iniciar", clave: "a", docId: "d_1", accion: "quitar" });
    s = reducirOperaciones(s, { t: "terminar", clave: "a", resultado: ok });
    expect(s).toMatchObject({ enCurso: {}, aviso: { texto: "listo", deshacer: { docId: "d_1" } }, errores: {}, foco: { destino: { tipo: "deshacer" }, n: 1 } });
    s = reducirOperaciones(s, { t: "iniciar", clave: "a", docId: "d_1", accion: "restaurar" });
    s = reducirOperaciones(s, { t: "terminar", clave: "a", resultado: mal });
    expect(s).toMatchObject({ enCurso: {}, aviso: null, errores: { a: "falló" }, foco: { n: 2 } });
  });
  it("el aviso siguiente reemplaza al anterior (una sola región viva); cerrar y limpiar error funcionan", () => {
    let s = reducirOperaciones(ESTADO_OPERACIONES_INICIAL, { t: "revisando", texto: "Revisando…" });
    expect(s.aviso?.texto).toBe("Revisando…");
    s = reducirOperaciones(s, { t: "terminar", clave: "a", resultado: ok });
    s = reducirOperaciones(s, { t: "cerrar_aviso" });
    expect(s.aviso).toBeNull();
    s = reducirOperaciones({ ...s, errores: { a: "x", b: "y" } }, { t: "limpiar_error", clave: "a" });
    expect(s.errores).toEqual({ b: "y" });
  });
});

describe("clasificar lo que contesta el servidor", () => {
  const c = (status: number, cuerpo: unknown) => clasificarRespuesta({ status, cuerpo });
  it("200 con ok → éxito (con `ya` y el estado); 200 que no se entiende → AMBIGUO", () => {
    expect(c(200, { ok: true, estado: "vigente" })).toEqual({ t: "exito", ya: false, estado: "vigente" });
    expect(c(200, { ok: true, ya: true })).toEqual({ t: "exito", ya: true, estado: null });
    for (const cuerpo of [null, {}, { ok: false }, "texto", []]) expect(c(200, cuerpo), JSON.stringify(cuerpo)).toEqual({ t: "ambiguo" });
  });
  it("los «no se hizo» que el servidor declara con código conocido NO son ambiguos", () => {
    expect(c(401, { error: "No autorizado" })).toEqual({ t: "fallo", codigo: "sesion", recargar: false });
    expect(c(403, { error: "No autorizado" })).toEqual({ t: "fallo", codigo: "permiso", recargar: true });
    // C2: el 403 de «eliminar» para la persona co-consultora trae su código y su texto propio (H-V221: la co-consultora NO elimina).
    expect(c(403, { error: "solo_duenio" })).toEqual({ t: "fallo", codigo: "solo_duenio", recargar: true });
    expect(c(500, { error: "eliminacion_incompleta" })).toEqual({ t: "fallo", codigo: "eliminacion_incompleta", recargar: true });
    expect(c(404, { error: "Proyecto no encontrado" })).toEqual({ t: "fallo", codigo: "acceso", recargar: true });
    expect(c(404, { error: "documento_no_encontrado" })).toEqual({ t: "fallo", codigo: "documento_no_encontrado", recargar: true });
    expect(c(400, { error: "solicitud_invalida" })).toEqual({ t: "fallo", codigo: "solicitud_invalida", recargar: false });
    for (const e of ["solo_vigente", "lista_llena", "se_esta_eliminando"]) expect(c(409, { error: e })).toEqual({ t: "fallo", codigo: e, recargar: true });
  });
  it("500, 502/503/504, un 404 o 409 que no se entiende y cualquier otra cosa son AMBIGUOS (el servidor pudo escribir)", () => {
    for (const [st, cu] of [[500, { error: "error_interno" }], [500, null], [502, null], [503, null], [504, null], [404, null], [409, { error: "otro" }], [400, { error: "otro" }], [418, {}]] as const) expect(c(st, cu), `${st}`).toEqual({ t: "ambiguo" });
  });
});

describe("el estado de una versión según la lista", () => {
  const l = lista({
    documentos: [{ ...lista().documentos[0], docId: "d_act", usar: false, versiones: [{ docId: "d_ant", version: 1, fecha: "2026-12-01T00:00:00Z", estado: "anterior", estadoTexto: "Versión anterior" }, { docId: "d_qui", version: 0, fecha: "2026-11-01T00:00:00Z", estado: "quitado", estadoTexto: "Quitado" }] }],
    quitados: [{ clave: "q", nombre: "Q", versiones: [{ docId: "d_q1", version: 1, fecha: "2026-12-01T00:00:00Z", estado: "quitado", estadoTexto: "Quitado" }] }],
  });
  it("encuentra la actual (con su «usar»), las versiones y los quitados; un id que ya no está da null", () => {
    expect(estadoDeDocId(l, "d_act")).toEqual({ estado: "vigente", usar: false });
    expect(estadoDeDocId(l, "d_ant")?.estado).toBe("anterior");
    expect(estadoDeDocId(l, "d_qui")?.estado).toBe("quitado");
    expect(estadoDeDocId(l, "d_q1")?.estado).toBe("quitado");
    expect(estadoDeDocId(l, "d_nada")).toBeNull();
  });
  it("totalCerca: desde el 90 % del tope", () => {
    expect(totalCerca(lista({ resumen: { visibles: 1, total: 107 } }), 0.9)).toBe(false);
    expect(totalCerca(lista({ resumen: { visibles: 1, total: 108 } }), 0.9)).toBe(true);
  });
});

describe("a dónde va el foco", () => {
  const f = (accion: "usar" | "quitar" | "restaurar", exito: boolean, origen: "fila" | "version" | "quitados" | "aviso") => dondeVaElFoco({ accion, exito, origen, clave: "k" });
  it("usar: se queda en el interruptor; un error deja el foco donde estaba", () => {
    expect(f("usar", true, "fila")).toEqual({ tipo: "mismo_boton" });
    for (const a of ["usar", "quitar", "restaurar"] as const) expect(f(a, false, "fila")).toEqual({ tipo: "mismo_boton" });
  });
  it("quitar la fila actual (desaparece): al «Deshacer»; quitar una versión (sigue ahí): se queda", () => {
    expect(f("quitar", true, "fila")).toEqual({ tipo: "deshacer" });
    expect(f("quitar", true, "version")).toEqual({ tipo: "mismo_boton" });
  });
  it("restaurar (desde «Quitados» o con «Deshacer»): al nombre de la fila restaurada", () => {
    for (const o of ["quitados", "aviso", "version"] as const) expect(f("restaurar", true, o)).toEqual({ tipo: "nombre", clave: "k" });
  });
});
