// docs-1b-A — reductor de la pantalla de documentos: carga, error (nunca lista vacía sobre un fallo), recarga, respuestas fuera de turno, rol cliente y desplegables.
import { describe, expect, it } from "vitest";
import { clasificarFallo, ESTADO_INICIAL_DOCUMENTOS, reducirDocumentos, type EstadoDocumentos, type EventoDocumentos } from "./estado";
import { respuestaDeEjemplo } from "./__tests__/ejemplos";

const correr = (...eventos: EventoDocumentos[]): EstadoDocumentos => eventos.reduce(reducirDocumentos, ESTADO_INICIAL_DOCUMENTOS);
const ok = (n: number) => ({ t: "respuesta", n, status: 200, cuerpo: respuestaDeEjemplo() }) as const;

describe("carga", () => {
  it("cargar → «cargando»; 200 válido → «listo» con los datos", () => {
    const c = correr({ t: "cargar", n: 1 });
    expect(c).toMatchObject({ fase: "cargando", peticion: 1, datos: null });
    expect(reducirDocumentos(c, ok(1))).toMatchObject({ fase: "listo", error: null, recargando: false, datos: { resumen: { visibles: 1, total: 1 } } });
  });
  it("un 200 con cuerpo inválido, vacío o sin forma NO es una lista vacía: es «no se cargó»", () => {
    for (const cuerpo of [null, {}, [], "x", { documentos: "no" }, { ...respuestaDeEjemplo(), resumen: null }]) {
      const e = correr({ t: "cargar", n: 1 }, { t: "respuesta", n: 1, status: 200, cuerpo });
      expect(e, JSON.stringify(cuerpo)).toMatchObject({ fase: "error", error: "no_cargo", datos: null });
    }
  });
  it("cada fallo se clasifica: 401 sesión, 404 sin acceso, 400/500/503 y cualquier otro «no cargó»; la red también", () => {
    expect([401, 404, 400, 403, 500, 503, 0].map(clasificarFallo)).toEqual(["sesion", "sin_acceso", "no_cargo", "no_cargo", "no_cargo", "no_cargo", "no_cargo"]);
    for (const status of [401, 404, 500]) expect(correr({ t: "cargar", n: 1 }, { t: "respuesta", n: 1, status, cuerpo: { error: "x" } })).toMatchObject({ fase: "error", datos: null });
    expect(correr({ t: "cargar", n: 1 }, { t: "fallo_red", n: 1 })).toMatchObject({ fase: "error", error: "red", datos: null });
  });
  it("Reintentar vuelve a cargar y limpia el error", () => {
    const e = correr({ t: "cargar", n: 1 }, { t: "fallo_red", n: 1 }, { t: "cargar", n: 2 });
    expect(e).toMatchObject({ fase: "cargando", error: null, peticion: 2 });
    expect(reducirDocumentos(e, ok(2)).fase).toBe("listo");
  });
});

describe("recarga con datos previos", () => {
  it("al despachar «cargar» con datos previos se CONSERVAN (estado.ts, caso «cargar»): fase «listo» y recargando; la subida y la lista no desaparecen entre archivos", () => {
    const base = correr({ t: "cargar", n: 1 }, ok(1));
    const r = reducirDocumentos(base, { t: "cargar", n: 2 });
    expect(r.datos).toBe(base.datos);
    expect(r).toMatchObject({ fase: "listo", recargando: true, error: null });
  });
  it("una recarga fallida CONSERVA la lista y avisa (no la reemplaza ni la vacía); una buena la refresca", () => {
    const base = correr({ t: "cargar", n: 1 }, ok(1));
    const r = reducirDocumentos(base, { t: "cargar", n: 2 });
    expect(r).toMatchObject({ fase: "listo", recargando: true });
    expect(r.datos).toBe(base.datos);
    const falla = reducirDocumentos(r, { t: "respuesta", n: 2, status: 500, cuerpo: null });
    expect(falla).toMatchObject({ fase: "listo", errorRecarga: "no_cargo", recargando: false });
    expect(falla.datos).toBe(base.datos);
    expect(reducirDocumentos(falla, { t: "cargar", n: 3 }).errorRecarga).toBeNull();
    expect(reducirDocumentos(reducirDocumentos(falla, { t: "cargar", n: 3 }), ok(3)).errorRecarga).toBeNull();
  });
});

describe("respuestas fuera de turno", () => {
  it("la respuesta de una petición anterior (éxito o fallo) se descarta", () => {
    const e = correr({ t: "cargar", n: 1 }, { t: "cargar", n: 2 });
    expect(reducirDocumentos(e, ok(1))).toBe(e);
    expect(reducirDocumentos(e, { t: "respuesta", n: 1, status: 500, cuerpo: null })).toBe(e);
    expect(reducirDocumentos(e, { t: "fallo_red", n: 1 })).toBe(e);
    expect(reducirDocumentos(e, ok(2)).fase).toBe("listo");
  });
});

describe("rol cliente", () => {
  it("«sin_rol_documentos» deja el estado sin acceso, sin datos, e invalida lo que venga en vuelo; cargar ya no lo cambia", () => {
    const e = correr({ t: "cargar", n: 1 }, { t: "sin_rol_documentos" });
    expect(e).toMatchObject({ fase: "sin_acceso_rol", datos: null });
    expect(reducirDocumentos(e, ok(1))).toBe(e);
    expect(reducirDocumentos(e, { t: "cargar", n: 2 })).toBe(e);
  });
});

describe("desplegables", () => {
  it("alternan versiones por fila, quitados y la explicación del total sin tocar los datos", () => {
    let e = correr({ t: "cargar", n: 1 }, ok(1));
    const datos = e.datos;
    e = reducirDocumentos(e, { t: "alternar_versiones", clave: "a" });
    e = reducirDocumentos(e, { t: "alternar_versiones", clave: "b" });
    expect(e.versionesAbiertas).toEqual(["a", "b"]);
    e = reducirDocumentos(e, { t: "alternar_versiones", clave: "a" });
    expect(e.versionesAbiertas).toEqual(["b"]);
    expect(reducirDocumentos(e, { t: "alternar_quitados" }).quitadosAbiertos).toBe(true);
    expect(reducirDocumentos(e, { t: "alternar_info_total" }).infoTotalAbierta).toBe(true);
    expect(e.datos).toBe(datos);
  });
});

describe("C1: sin sesión o sin acceso, la lista vieja NO se conserva (los botones ya no servirían)", () => {
  const conDatos = () => {
    let e = reducirDocumentos(ESTADO_INICIAL_DOCUMENTOS, { t: "cargar", n: 1 });
    e = reducirDocumentos(e, { t: "respuesta", n: 1, status: 200, cuerpo: respuestaDeEjemplo() });
    return reducirDocumentos(e, { t: "cargar", n: 2 });
  };
  it("un 404 (ya no colaboras) o un 401 en la recarga dejan el estado de error y SIN datos", () => {
    for (const [status, error] of [[404, "sin_acceso"], [401, "sesion"]] as const) {
      const e = reducirDocumentos(conDatos(), { t: "respuesta", n: 2, status, cuerpo: null });
      expect(e, String(status)).toMatchObject({ fase: "error", datos: null, error, errorRecarga: null });
    }
  });
  it("un fallo de red o un 500 SÍ conservan la lista (como antes)", () => {
    expect(reducirDocumentos(conDatos(), { t: "respuesta", n: 2, status: 500, cuerpo: null })).toMatchObject({ fase: "listo", errorRecarga: "no_cargo" });
  });
});
