// lib/moddulo/documentos/__tests__/fixtures/almacenMemoria.ts
// Almacén de objetos EN MEMORIA SOLO PARA PRUEBAS (sintético; sin red). Modela generación, `ifGenerationMatch: 0` (no pisa), rango, listado y borrado; cuenta llamadas y
// permite inyectar fallos y tomar/restaurar una foto del estado (para simular que el proceso se cae en un punto y se reintenta con lo que quedó).
import type { AlmacenDocumentos } from "../../almacen";

export interface ObjetoMemoria {
  bytes: Buffer;
  generation: number;
  creadoMs: number;
}
export function crearAlmacenMemoria(reloj: () => number = () => Date.now()) {
  let objs = new Map<string, ObjetoMemoria>();
  let siguienteGen = 1000;
  /** Tipo de contenido con el que se guardó cada objeto (solo si quien guardó lo indicó). */
  const tiposContenido = new Map<string, string>();
  const llamadas = { descargar: 0, leerInicio: [] as number[], guardar: [] as string[], borrar: [] as string[] };
  const fallos: { guardar?: (ruta: string) => boolean; descargar?: () => boolean; borrar?: (ruta: string) => boolean; metadatos?: () => boolean } = {};
  const almacen: AlmacenDocumentos = {
    async metadatos(ruta) {
      if (fallos.metadatos?.()) throw Object.assign(new Error("fallo con nombre.pdf"), { name: "ErrorDeAlmacen" });
      const o = objs.get(ruta);
      return o ? { generation: String(o.generation), size: o.bytes.length, creadoMs: o.creadoMs } : null;
    },
    async leerInicio(ruta, n, generation) {
      llamadas.leerInicio.push(n);
      const o = objs.get(ruta);
      if (!o || String(o.generation) !== generation) throw Object.assign(new Error("generación distinta"), { name: "GeneracionCambio" });
      return Buffer.from(o.bytes.subarray(0, n));
    },
    async descargar(ruta, generation) {
      llamadas.descargar++;
      if (fallos.descargar?.()) throw Object.assign(new Error("fallo"), { name: "ErrorDeAlmacen" });
      const o = objs.get(ruta);
      if (!o || String(o.generation) !== generation) throw Object.assign(new Error("generación distinta"), { name: "GeneracionCambio" });
      return Buffer.from(o.bytes);
    },
    async guardarSiNoExiste(ruta, bytes, contentType) {
      llamadas.guardar.push(ruta);
      if (contentType !== undefined) tiposContenido.set(ruta, contentType);
      if (fallos.guardar?.(ruta)) throw Object.assign(new Error("fallo al guardar nombre.pdf"), { name: "ErrorDeAlmacen" });
      if (objs.has(ruta)) return "existia";
      objs.set(ruta, { bytes: Buffer.from(bytes), generation: siguienteGen++, creadoMs: reloj() });
      return "creado";
    },
    async borrar(ruta) {
      llamadas.borrar.push(ruta);
      if (fallos.borrar?.(ruta)) throw Object.assign(new Error("fallo"), { name: "ErrorDeAlmacen" });
      objs.delete(ruta);
    },
    async listar(prefijo, max) {
      return [...objs.entries()].filter(([r]) => r.startsWith(prefijo)).slice(0, max).map(([ruta, o]) => ({ ruta, creadoMs: o.creadoMs }));
    },
  };
  return {
    almacen,
    llamadas,
    fallos,
    poner(ruta: string, bytes: Buffer, creadoMs = reloj()) {
      objs.set(ruta, { bytes: Buffer.from(bytes), generation: siguienteGen++, creadoMs });
    },
    tipoContenido: (ruta: string) => tiposContenido.get(ruta),
    existe: (ruta: string) => objs.has(ruta),
    leer: (ruta: string) => objs.get(ruta)?.bytes,
    rutas: () => [...objs.keys()].sort(),
    foto: () => new Map([...objs.entries()].map(([r, o]) => [r, { ...o, bytes: Buffer.from(o.bytes) }])),
    restaurar(f: Map<string, ObjetoMemoria>) {
      objs = new Map([...f.entries()].map(([r, o]) => [r, { ...o, bytes: Buffer.from(o.bytes) }]));
    },
    limpiarLlamadas() {
      llamadas.descargar = 0;
      llamadas.leerInicio.length = 0;
      llamadas.guardar.length = 0;
      llamadas.borrar.length = 0;
    },
  };
}
export type AlmacenMemoria = ReturnType<typeof crearAlmacenMemoria>;
