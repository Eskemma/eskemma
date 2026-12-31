// docs-1b-A — validación y normalización de la respuesta de la lista (forma del servidor; campos aditivos opcionales con valores RESTRICTIVOS).
import { describe, expect, it } from "vitest";
import { respuestaDeEjemplo } from "./__tests__/ejemplos";
import { normalizarRespuestaLista } from "./tipos";

describe("normalizarRespuestaLista", () => {
  it("acepta la forma exacta del servidor y la devuelve igual", () => {
    expect(normalizarRespuestaLista(respuestaDeEjemplo())).toEqual(respuestaDeEjemplo());
  });
  it("servidor anterior (sin los 3 campos aditivos): sin permisos, sin avisos y sin pendientes (lo más restrictivo)", () => {
    const { permisos: _p, eliminacionesPendientes: _e, ...resto } = respuestaDeEjemplo();
    const sinAvisos = { ...resto, documentos: resto.documentos.map(({ avisos: _a, ...d }) => d) };
    expect(normalizarRespuestaLista(sinAvisos)).toMatchObject({ permisos: { subir: false, gestionar: false, eliminar: false }, eliminacionesPendientes: [], documentos: [{ avisos: [] }] });
  });
  it("permisos: solo `true` EXACTO cuenta (nada de «1», «true» ni objetos)", () => {
    const r = normalizarRespuestaLista({ ...respuestaDeEjemplo(), permisos: { subir: 1, gestionar: "true", eliminar: {} } });
    expect(r?.permisos).toEqual({ subir: false, gestionar: false, eliminar: false });
  });
  it("rechaza (null) lo que no tiene la forma esencial: la pantalla lo trata como «no se cargó»", () => {
    const malos = [null, undefined, 3, "x", [], {}, { ...respuestaDeEjemplo(), documentos: null }, { ...respuestaDeEjemplo(), quitados: {} }, { ...respuestaDeEjemplo(), resumen: { visibles: "1", total: 1 } }, { ...respuestaDeEjemplo(), topes: {} },
      { ...respuestaDeEjemplo(), documentos: [{ docId: "x" }] }, { ...respuestaDeEjemplo(), quitados: [{ nombre: 3, versiones: [] }] },
      { ...respuestaDeEjemplo(), documentos: [{ ...respuestaDeEjemplo().documentos[0], estado: "raro" }] },
      { ...respuestaDeEjemplo(), documentos: [{ ...respuestaDeEjemplo().documentos[0], versiones: [{ docId: "a" }] }] }];
    for (const m of malos) expect(normalizarRespuestaLista(m), JSON.stringify(m)?.slice(0, 60)).toBeNull();
  });
  it("avisos y pendientes mal formados se descartan uno a uno (no tumban la lista); los segundos raros pasan a null", () => {
    const r = normalizarRespuestaLista({
      ...respuestaDeEjemplo(),
      documentos: [{ ...respuestaDeEjemplo().documentos[0], avisos: [{ texto: "ok" }, { texto: 3 }, null, "x", { codigo: "c" }] }],
      eliminacionesPendientes: [{ docId: "d", nombre: "N", segundos: "9" }, { docId: 7, nombre: "N" }, { docId: "e", clave: "m", nombre: "M", segundos: 12 }],
    });
    expect(r?.documentos[0].avisos).toEqual([{ texto: "ok" }]);
    expect(r?.eliminacionesPendientes).toEqual([{ docId: "d", clave: "n", nombre: "N", segundos: null }, { docId: "e", clave: "m", nombre: "M", segundos: 12 }]); // un servidor sin `clave` cae al nombre en minúsculas
  });
  it("no copia campos desconocidos (nada de lo que traiga el cuerpo, como huellas, llega a la vista)", () => {
    const r = normalizarRespuestaLista({ ...respuestaDeEjemplo(), huella: "h", documentos: [{ ...respuestaDeEjemplo().documentos[0], huella: "h", ruta: "moddulo/x" }] });
    expect(JSON.stringify(r)).not.toMatch(/huella|moddulo\//);
  });
});
