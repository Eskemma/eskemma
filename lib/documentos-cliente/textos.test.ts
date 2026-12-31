// docs-1b-A — Textos PROPIOS de la pantalla: español, sin ids ni códigos y HONESTOS sobre el consumo (el chat todavía NO lee estos documentos).
import { describe, expect, it } from "vitest";
import { FRACCION_AVISO_TOTAL, TEXTOS_PANTALLA as T, UMBRAL_ELIMINACION_A_MEDIAS_SEG } from "./textos";

const todos = (): Array<[string, string]> =>
  Object.entries(T).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [[k, (v as (...a: never[]) => string)(...([3, 120] as never[]))]])) as Array<[string, string]>;

describe("textos propios de la pantalla", () => {
  it("encabezado «Archivos del proyecto» y subtítulo-encabezado del listado", () => {
    expect(T.titulo).toBe("Archivos del proyecto");
    expect(T.subtitulo).toBe("Abajo se enlistan los archivos guardados para este proyecto.");
  });
  it("NINGÚN texto propio promete lectura: ni «análisis», ni chat, ni asistente, ni futuros (el consumo aún no existe)", () => {
    for (const [k, t] of todos()) {
      expect(t, k).not.toMatch(/an[aá]lisis|chat|asistente|\bIA\b|inteligencia|podr[aá]n? (leer|usar)|se usar[aá]|pronto|próxim|luego/i);
    }
  });
  it("sin ids ni códigos ni jerga; empiezan en mayúscula y terminan en punto, signo o puntos suspensivos (salvo etiquetas cortas)", () => {
    for (const [k, t] of todos()) {
      expect(t, k).not.toMatch(/_|\bd_[0-9a-f]|undefined|null|\{|\}|\bapi\b|\bjson\b|http/i);
      expect(t[0], k).toBe(t[0].toUpperCase());
    }
    for (const k of ["subtitulo", "cargando", "errorCarga", "errorSesion", "errorSinAcceso", "errorRecarga", "soloVer", "vacia", "infoTotal", "notaEscaneo", "sinAccesoRol"] as const) expect(T[k], k).toMatch(/[.…]$/);
  });
  it("«aún» y «todavía» se CONSERVAN en el escaneo (decisión 6); el texto de «quedó a medias» (C2) dice qué pasó y que ya no aparece en la lista; el botón «Terminar de eliminar» lo pone la fila", () => {
    expect(T.notaEscaneo).toMatch(/todavía/);
    expect(T.quedoAMedias("X")).toBe("Quedó a medias la eliminación de «X». Ya no aparece en la lista, pero no se terminó de borrar.");
    expect(T.quedoAMedias("X")).not.toMatch(/Todavía no se puede terminar/);
    expect(T.terminarNota).toBe("Terminar de eliminar no se puede deshacer.");
  });
  it("singular y plural", () => {
    expect(T.pagina(1)).toBe("1 página");
    expect(T.pagina(2)).toBe("2 páginas");
    expect(T.versionesUna).toBe("1 versión anterior");
    expect(T.versionesVarias(3)).toBe("3 versiones anteriores");
    expect(T.quitadosVersiones(1)).toBe("1 versión");
    expect(T.quitadosVersiones(4)).toBe("4 versiones");
  });
  it("constantes provisionales: 120 s y 90 %", () => {
    expect(UMBRAL_ELIMINACION_A_MEDIAS_SEG).toBe(120);
    expect(FRACCION_AVISO_TOTAL).toBe(0.9);
  });
});
