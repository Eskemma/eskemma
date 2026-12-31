// docs-1b-A — MODELO DE VISTA probado por rol (dueña, co-consultor, analista, cliente) y por estado (carga, error, vacía, con datos, no usar, escaneo, avisos, quitados, cupo, pendientes).
import { describe, expect, it } from "vitest";
import { ANALISTA, COCONSULTOR, DUENA, respuestaDeEjemplo } from "./__tests__/ejemplos";
import { ESTADO_INICIAL_DOCUMENTOS, reducirDocumentos, type EstadoDocumentos } from "./estado";
import { TEXTOS_PANTALLA as T } from "./textos";
import type { RespuestaLista } from "./tipos";
import { vistaDeLista, type VistaPantalla } from "./vista";

const fmt = (iso: string) => iso.slice(0, 10);
const listo = (r: RespuestaLista, extra: Partial<EstadoDocumentos> = {}): EstadoDocumentos => ({ ...ESTADO_INICIAL_DOCUMENTOS, fase: "listo", peticion: 1, datos: r, ...extra });
const lista = (r: RespuestaLista, extra: Partial<EstadoDocumentos> = {}, umbral?: number) => {
  const v = vistaDeLista(listo(r, extra), { formatearFecha: fmt, umbralEliminacionSeg: umbral });
  if (v.tipo !== "lista") throw new Error("no es lista");
  return v;
};
const doc = (n: number, o: Partial<RespuestaLista["documentos"][number]> = {}) => ({
  docId: `d_${String(n).padStart(24, "0")}`, clave: `doc ${n}.pdf`, nombre: `Doc ${n}.pdf`, version: 1, fecha: "2026-12-20T12:00:00.000Z", estado: "listo" as const, usar: true, estadoTexto: "Listo", avisos: [], versiones: [], ...o,
});

describe("carga, error y acceso", () => {
  it("inicial y cargando: mensaje de carga con el encabezado «Archivos del proyecto»", () => {
    for (const fase of ["inicial", "cargando"] as const) {
      expect(vistaDeLista({ ...ESTADO_INICIAL_DOCUMENTOS, fase }), fase).toEqual({ tipo: "cargando", titulo: "Archivos del proyecto", mensaje: T.cargando });
    }
  });
  it("cada error tiene su texto; solo «ya no tienes acceso» no ofrece Reintentar; NUNCA sale una lista vacía sobre un fallo", () => {
    const ver = (error: EstadoDocumentos["error"]) => vistaDeLista({ ...ESTADO_INICIAL_DOCUMENTOS, fase: "error", error });
    expect(ver("sesion")).toMatchObject({ tipo: "error", mensaje: T.errorSesion, reintentar: true });
    expect(ver("sin_acceso")).toMatchObject({ tipo: "error", mensaje: T.errorSinAcceso, reintentar: false });
    expect(ver("no_cargo")).toMatchObject({ tipo: "error", mensaje: T.errorCarga, reintentar: true });
    expect(ver("red")).toMatchObject({ tipo: "error", mensaje: T.errorCarga, reintentar: true });
    expect(ver(null)).toMatchObject({ tipo: "error", mensaje: T.errorCarga });
  });
  it("cliente: «Tu rol en este proyecto no incluye los documentos.», sin lista ni contadores", () => {
    const v = vistaDeLista(reducirDocumentos(ESTADO_INICIAL_DOCUMENTOS, { t: "sin_rol_documentos" }));
    expect(v).toEqual({ tipo: "sin_acceso_rol", titulo: "Archivos del proyecto", mensaje: "Tu rol en este proyecto no incluye los documentos." });
  });
  it("una recarga fallida con datos previos conserva la lista y agrega el aviso", () => {
    const v = lista(respuestaDeEjemplo(), { errorRecarga: "red" });
    expect(v.errorRecarga).toBe(T.errorRecarga);
    expect(v.filas).toHaveLength(1);
  });
});

describe("por rol (los permisos vienen del servidor; la pantalla solo oculta)", () => {
  it("dueña y co-consultor: sin banner de solo ver; analista: «Puedes ver los documentos, pero no modificarlos.»", () => {
    expect(lista(respuestaDeEjemplo({ permisos: DUENA })).soloVer).toBeNull();
    expect(lista(respuestaDeEjemplo({ permisos: COCONSULTOR })).soloVer).toBeNull();
    expect(lista(respuestaDeEjemplo({ permisos: ANALISTA })).soloVer).toBe("Puedes ver los documentos, pero no modificarlos.");
  });
  it("las eliminaciones pendientes solo existen si el servidor las trae (la dueña); la vista de lista no lleva `subir` ni `permisos` (C2 agrega `eliminar` y `poner` a las versiones)", () => {
    const v = lista(respuestaDeEjemplo({ permisos: DUENA, documentos: [doc(1, { versiones: [{ docId: "d_x", version: 1, fecha: "2026-12-01T00:00:00Z", estado: "anterior", estadoTexto: "Versión anterior" }] })] }));
    const claves = (x: unknown): string[] => (x && typeof x === "object" ? Object.entries(x as object).flatMap(([k, val]) => [k, ...claves(val)]) : []);
    expect(claves(v).filter((k) => /subir|permiso/i.test(k))).toEqual([]);
  });
  it("sin permisos en la respuesta (servidor anterior), se trata como analista: solo ver", () => {
    const { permisos: _p, ...sinPermisos } = respuestaDeEjemplo();
    const v = vistaDeLista(listo({ ...sinPermisos, permisos: { subir: false, gestionar: false, eliminar: false } } as RespuestaLista), { formatearFecha: fmt });
    expect(v).toMatchObject({ soloVer: T.soloVer });
  });
});

describe("estados de la lista", () => {
  it("vacía: «Todavía no hay documentos en este proyecto.» sin promesas de lectura, con y sin permiso", () => {
    for (const permisos of [DUENA, ANALISTA]) {
      const v = lista(respuestaDeEjemplo({ documentos: [], resumen: { visibles: 0, total: 0 }, permisos }));
      expect(v.vacia).toBe("Todavía no hay documentos en este proyecto.");
      expect(v.filas).toEqual([]);
      expect(v.quitados).toBeNull();
    }
  });
  it("con quitados pero sin documentos NO es «vacía»", () => {
    const v = lista(respuestaDeEjemplo({ documentos: [], quitados: [{ clave: "q.pdf", nombre: "Q.pdf", versiones: [{ docId: "d_q", version: 1, fecha: "2026-12-01T00:00:00Z", estado: "quitado", estadoTexto: "Quitado" }] }], resumen: { visibles: 0, total: 1 } }));
    expect(v.vacia).toBeNull();
    expect(v.quitados).toMatchObject({ titulo: "Quitados (1)", abierto: false, cantidad: 1 });
  });
  it("los 5 estados exactos del servidor: Listo, Solo imagen, No usar, Quitado y Versión anterior; el «No usar» manda sobre el de lectura", () => {
    const v = lista(respuestaDeEjemplo({
      documentos: [
        doc(1),
        doc(2, { estado: "solo_imagen", estadoTexto: "Solo imagen: aún no se puede leer" }),
        doc(3, { usar: false, estadoTexto: "No usar" }),
        doc(4, { versiones: [{ docId: "d_a", version: 1, fecha: "2026-11-01T00:00:00Z", estado: "anterior", estadoTexto: "Versión anterior" }, { docId: "d_b", version: 0, fecha: "2026-10-01T00:00:00Z", estado: "quitado", estadoTexto: "Quitado" }] }),
      ],
      resumen: { visibles: 4, total: 6 },
    }), { versionesAbiertas: ["doc 4.pdf"] });
    expect(v.filas.map((f) => [f.estado, f.estadoTexto])).toEqual([["listo", "Listo"], ["solo_imagen", "Solo imagen: aún no se puede leer"], ["no_usar", "No usar"], ["listo", "Listo"]]);
    expect(v.filas[3].versiones).toMatchObject({ abierto: true, etiqueta: "2 versiones anteriores" });
    expect(v.filas[3].versiones?.items.map((i) => i.estadoTexto)).toEqual(["Versión anterior", "Quitado"]);
  });
  it("escaneo pendiente: nota que dice «todavía no se puede leer» y NO promete nada (ni análisis, ni chat, ni «pronto»)", () => {
    const f = lista(respuestaDeEjemplo({ documentos: [doc(2, { estado: "solo_imagen", estadoTexto: "Solo imagen: aún no se puede leer" })] })).filas[0];
    expect(f.notaEscaneo).toBe("Es un escaneo (imágenes de páginas, sin texto). Se guardó, pero todavía no se puede leer.");
    expect(f.notaEscaneo).not.toMatch(/an[aá]lisis|chat|pronto|próxim|luego|después|podrá/i);
    expect(lista(respuestaDeEjemplo()).filas[0].notaEscaneo).toBeNull();
  });
  it("meta: «Versión N · N páginas · fecha» (páginas solo si el servidor las trae; singular para 1)", () => {
    const v = lista(respuestaDeEjemplo({ documentos: [doc(1, { version: 2, paginas: 24 }), doc(2, { paginas: 1 }), doc(3)] }));
    expect(v.filas.map((f) => f.meta)).toEqual(["Versión 2 · 24 páginas · 2026-12-20", "Versión 1 · 1 página · 2026-12-20", "Versión 1 · 2026-12-20"]);
  });
  it("avisos de lectura: texto tal cual, bajo la fila", () => {
    const f = lista(respuestaDeEjemplo({ documentos: [doc(1, { avisos: [{ texto: "Este documento tiene comentarios que no se leyeron." }] })] })).filas[0];
    expect(f.avisos).toEqual(["Este documento tiene comentarios que no se leyeron."]);
  });
  it("aviso fijo de «no usar»: solo si hay algún documento que no se usa", () => {
    expect(lista(respuestaDeEjemplo()).avisoNoUsar).toBeNull();
    expect(lista(respuestaDeEjemplo({ documentos: [doc(1, { usar: false, estadoTexto: "No usar" })] })).avisoNoUsar).toBe("Los documentos marcados «no usar» se quedan en la lista.");
  });
});

describe("contadores, ⓘ de H-V191 y cupo", () => {
  it("contadores con los topes del servidor; la explicación del total empieza cerrada y dice que quitar NO libera espacio", () => {
    const v = lista(respuestaDeEjemplo({ resumen: { visibles: 12, total: 37 } }));
    expect(v.contadores).toMatchObject({ lista: "Documentos en la lista: 12 de 40", total: "Guardados en total: 37 de 120", infoAbierta: false });
    expect(v.contadores.infoTexto).toMatch(/Quitar no libera espacio: solo eliminar definitivamente lo libera/);
    expect(lista(respuestaDeEjemplo(), { infoTotalAbierta: true }).contadores.infoAbierta).toBe(true);
  });
  it("lista llena (40 de 40) y tope total cercano (108 o más): avisos con sus textos; por debajo no hay avisos", () => {
    expect(lista(respuestaDeEjemplo({ resumen: { visibles: 39, total: 107 } })).avisosCupo).toEqual([]);
    expect(lista(respuestaDeEjemplo({ resumen: { visibles: 40, total: 50 } })).avisosCupo).toEqual([{ clave: "lista_llena", texto: "Ya tienes 40 documentos en la lista. Para subir otro, quita alguno que ya no necesites." }]);
    const t = lista(respuestaDeEjemplo({ resumen: { visibles: 10, total: 108 } })).avisosCupo;
    expect(t).toHaveLength(1);
    expect(t[0].texto).toBe("Este proyecto guarda 108 de 120 documentos (cuentan también las versiones anteriores y los quitados). Quitar no libera espacio. Para liberarlo, la persona dueña debe eliminar definitivamente alguno de los documentos quitados.");
    expect(lista(respuestaDeEjemplo({ resumen: { visibles: 40, total: 120 } })).avisosCupo.map((a) => a.clave)).toEqual(["lista_llena", "total_cerca"]);
  });
  it("el umbral sale del tope que manda el servidor (no de un 120 escrito en la pantalla)", () => {
    expect(lista(respuestaDeEjemplo({ topes: { visibles: 40, total: 50, versionesPorNombre: 10 }, resumen: { visibles: 1, total: 45 } })).avisosCupo.map((a) => a.clave)).toEqual(["total_cerca"]);
  });
});

describe("eliminaciones pendientes (C2: «Terminar de eliminar» solo la dueña y solo pasado el umbral)", () => {
  const pend = (segundos: number | null) => respuestaDeEjemplo({ eliminacionesPendientes: [{ docId: "d_p", clave: "plan.pdf", nombre: "Plan.pdf", segundos }] });
  it("antes del umbral (120 s) dice «Se está eliminando…» (puede ser otra pestaña o persona); pasado el umbral, «Quedó a medias…»; sin fecha cuenta como vieja", () => {
    expect(lista(pend(5)).pendientes).toEqual([{ clave: "plan.pdf", docId: "d_p", nombreCorto: "Plan.pdf", texto: "Se está eliminando «Plan.pdf»…", enMarcha: true, terminar: null }]);
    expect(lista(pend(119)).pendientes[0].enMarcha).toBe(true);
    expect(lista(pend(120)).pendientes[0]).toMatchObject({ enMarcha: false, texto: "Quedó a medias la eliminación de «Plan.pdf». Ya no aparece en la lista, pero no se terminó de borrar.", terminar: { nota: "Terminar de eliminar no se puede deshacer." } });
    expect(lista(pend(null)).pendientes[0].enMarcha).toBe(false);
    expect(lista(pend(30), {}, 10).pendientes[0].enMarcha).toBe(false);
  });
});

describe("nombres de archivo: siempre texto", () => {
  it("un nombre con marcado o comillas se entrega tal cual como texto (el componente lo pinta escapado); la vista nunca construye HTML", () => {
    const peligroso = '<img src=x onerror=alert(1)> «a» "b" & </li>';
    const v: VistaPantalla = vistaDeLista(listo(respuestaDeEjemplo({ documentos: [doc(1, { nombre: peligroso })] })), { formatearFecha: fmt });
    if (v.tipo !== "lista") throw new Error("x");
    expect(v.filas[0].nombre).toBe(peligroso);
    expect(typeof v.filas[0].nombre).toBe("string");
  });
});
