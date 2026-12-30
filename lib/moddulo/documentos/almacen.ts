// lib/moddulo/documentos/almacen.ts
// El «almacén» de objetos que usa `registrar` y los barridos (1a-1b): una interfaz mínima para poder probar todo con uno en memoria, y la implementación REAL
// sobre Cloud Storage (Admin SDK). SOLO SERVIDOR. La implementación real NO se prueba sin red (bloque R2); sus semánticas (generación, `ifGenerationMatch: 0`)
// son las de la documentación de Storage.
import type { Storage } from "firebase-admin/storage";

export interface ObjetoMeta {
  generation: string;
  size: number;
  creadoMs: number;
}
export interface AlmacenDocumentos {
  /** Metadatos del objeto o `null` si no existe. */
  metadatos(ruta: string): Promise<ObjetoMeta | null>;
  /** Los primeros `n` bytes de ESA generación (por rango; no descarga el objeto entero). */
  leerInicio(ruta: string, n: number, generation: string): Promise<Buffer>;
  /** Descarga ENTERA de esa generación; falla si el objeto cambió. */
  descargar(ruta: string, generation: string): Promise<Buffer>;
  /** Crea el objeto SOLO si no existe (`ifGenerationMatch: 0`): «existia» si ya estaba (la precondición falló), nunca lo pisa. */
  guardarSiNoExiste(ruta: string, bytes: Buffer, contentType?: string): Promise<"creado" | "existia">;
  /** Borra (no falla si ya no existe). */
  borrar(ruta: string): Promise<void>;
  /** Lista objetos bajo un prefijo, a lo más `max` (una sola página). */
  listar(prefijo: string, max: number): Promise<Array<{ ruta: string; creadoMs: number }>>;
}

type Bucket = ReturnType<Storage["bucket"]>;
const codigoDe = (e: unknown) => (e as { code?: number | string } | null)?.code;

export function almacenStorage(bucket: () => Bucket): AlmacenDocumentos {
  return {
    async metadatos(ruta) {
      try {
        const [m] = await bucket().file(ruta).getMetadata();
        return { generation: String(m.generation), size: Number(m.size), creadoMs: Date.parse(String(m.timeCreated)) || 0 };
      } catch (e) {
        if (codigoDe(e) === 404) return null;
        throw e;
      }
    },
    async leerInicio(ruta, n, generation) {
      const [b] = await bucket().file(ruta, { generation: Number(generation) }).download({ start: 0, end: n - 1 });
      return b;
    },
    async descargar(ruta, generation) {
      const [b] = await bucket().file(ruta, { generation: Number(generation) }).download();
      return b;
    },
    async guardarSiNoExiste(ruta, bytes, contentType = "application/octet-stream") {
      try {
        await bucket().file(ruta).save(bytes, { resumable: false, preconditionOpts: { ifGenerationMatch: 0 }, contentType });
        return "creado";
      } catch (e) {
        if (codigoDe(e) === 412) return "existia";
        throw e;
      }
    },
    async borrar(ruta) {
      await bucket().file(ruta).delete({ ignoreNotFound: true });
    },
    async listar(prefijo, max) {
      const [files] = await bucket().getFiles({ prefix: prefijo, maxResults: max, autoPaginate: false });
      return files.map((f) => ({ ruta: f.name, creadoMs: Date.parse(String(f.metadata?.timeCreated)) || 0 }));
    },
  };
}
