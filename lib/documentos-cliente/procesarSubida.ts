// lib/documentos-cliente/procesarSubida.ts
// docs-1b-B — Ejecuta UN archivo de la cola contra un ADAPTADOR (solicitar → subir → confirmar) y narra lo que pasa como eventos de la cola. Genérico: no conoce Firebase, fetch ni rutas;
// el adaptador de cada app (el de Moddulo es el ÚNICO lugar con fetch y Storage) implementa `AdaptadorSubida`. No llama a ningún modelo: solo guarda el archivo.
// Reglas: «listo» solo si el servidor lo confirma; un reintento reutiliza la MISMA subida (solo en el cliente: el servidor no puede liberar una subida pendiente, H-V197).
import type { EventoCola, ItemCola } from "./cola";
import { clasificarFallo, interpretarRegistro, type Respuesta } from "./textosSubida";

export interface AdaptadorSubida<F extends { name: string; size: number }> {
  /** Pide permiso de subida. Lanza (o rechaza) si no hubo respuesta de red. */
  solicitar: (nombre: string, bytes: number) => Promise<Respuesta>;
  /** Sube el archivo a la ruta. Rechaza con `{ code }` (código de Storage) si falla; `signal` cancela. */
  subir: (archivo: F, ruta: string, onProgreso: (pct: number) => void, signal: AbortSignal) => Promise<void>;
  /** Confirma/procesa la subida en el servidor. Lanza si no hubo respuesta de red. */
  registrar: (subidaId: string) => Promise<Respuesta>;
}

const codigoStorage = (e: unknown): string => {
  const c = typeof e === "object" && e !== null ? (e as { code?: unknown }).code : null;
  return typeof c === "string" ? c : "desconocido";
};
const forma = (c: unknown): { subidaId: string; ruta: string } | null => {
  const o = typeof c === "object" && c !== null ? (c as Record<string, unknown>) : null;
  return o && typeof o.subidaId === "string" && typeof o.ruta === "string" && o.subidaId && o.ruta ? { subidaId: o.subidaId, ruta: o.ruta } : null;
};

/** `item` es la foto del archivo al empezar (para saber si ya tiene subida y si ya llegó). Nunca lanza: todo desenlace sale como evento. */
export async function procesarArchivo<F extends { name: string; size: number }>(
  item: Pick<ItemCola, "id" | "subidaId" | "ruta" | "subido">,
  archivo: F,
  adaptador: AdaptadorSubida<F>,
  despachar: (e: EventoCola) => void,
  signal: AbortSignal,
): Promise<void> {
  const id = item.id;
  const fallar = (c: ReturnType<typeof clasificarFallo>) => despachar({ t: "fallo", id, codigo: c.codigo, ambiguo: c.ambiguo, reintentable: c.reintentable, descartarSubida: c.descartarSubida });
  let subidaId = item.subidaId;
  let ruta = item.ruta;
  let subido = item.subido;

  if (!subidaId || !ruta) {
    let r: Respuesta;
    try {
      r = await adaptador.solicitar(archivo.name, archivo.size);
    } catch {
      return fallar(clasificarFallo("solicitar", "red"));
    }
    const dato = r.status === 200 ? forma(r.cuerpo) : null;
    if (!dato) return fallar(clasificarFallo("solicitar", r.status === 200 ? { status: 500, cuerpo: null } : r));
    subidaId = dato.subidaId;
    ruta = dato.ruta;
    despachar({ t: "solicitada", id, subidaId, ruta });
  }
  if (signal.aborted) return;

  if (!subido) {
    try {
      await adaptador.subir(archivo, ruta, (pct) => despachar({ t: "progreso", id, pct }), signal);
    } catch (e) {
      if (signal.aborted) return;
      return fallar(clasificarFallo("subir", { storage: codigoStorage(e) }));
    }
    if (signal.aborted) return;
    despachar({ t: "subida_lista", id });
    subido = true;
  }

  let reg: Respuesta | "red";
  try {
    reg = await adaptador.registrar(subidaId);
  } catch {
    reg = "red";
  }
  if (signal.aborted) return;
  const r = interpretarRegistro(reg);
  if (r.ok) return despachar({ t: "listo", id, nota: r.nota });
  fallar(r);
}
