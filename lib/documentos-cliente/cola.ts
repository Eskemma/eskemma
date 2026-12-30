// lib/documentos-cliente/cola.ts
// docs-1b-B — Reductor PURO de la cola de subida (sin React, sin Firebase, sin rutas de Moddulo). Cola SERIAL: un archivo a la vez, hasta 10 por tanda.
// Los archivos (objetos File) NO viven aquí: solo su id, su nombre y el estado. La ruta que devuelve el servidor se guarda solo para reintentar con la MISMA subida (H-V197) y nunca se muestra.
export const MAX_ARCHIVOS_POR_TANDA = 10;

export type EstadoArchivo = "en_cola" | "solicitando" | "subiendo" | "procesando" | "listo" | "fallo";
export type NotaListo = "escaneo" | "duplicado" | "aparece_en_lista" | null;

export interface ItemCola {
  id: string;
  nombre: string;
  estado: EstadoArchivo;
  /** 0–100 (solo importa mientras se sube). */
  progreso: number;
  subidaId: string | null;
  /** Ruta del servidor: SOLO para reintentar la misma subida. No se muestra ni se registra. */
  ruta: string | null;
  /** El archivo ya llegó al lugar provisional (un reintento va directo a confirmar). */
  subido: boolean;
  /** Código del fallo (el texto lo pone `textosSubida`). */
  codigo: string | null;
  /** El servidor no confirmó el resultado (500 o corte tras subir): la pantalla recarga la lista y habla según lo que muestre. */
  ambiguo: boolean;
  reintentable: boolean;
  nota: NotaListo;
  /** Total de documentos guardados al empezar este archivo (para resolver un resultado ambiguo). */
  totalAntes: number | null;
}
export interface EstadoCola {
  items: ItemCola[];
  /** Cuántos archivos de la última selección no entraron por el tope de la tanda. */
  excedidos: number;
}
export const COLA_INICIAL: EstadoCola = { items: [], excedidos: 0 };

export type EventoCola =
  | { t: "agregar"; archivos: Array<{ id: string; nombre: string }> }
  | { t: "iniciar"; id: string; totalActual: number | null }
  | { t: "solicitada"; id: string; subidaId: string; ruta: string }
  | { t: "reanudar_subida"; id: string }
  | { t: "progreso"; id: string; pct: number }
  | { t: "subida_lista"; id: string }
  | { t: "listo"; id: string; nota: NotaListo }
  | { t: "fallo"; id: string; codigo: string; ambiguo: boolean; reintentable: boolean; descartarSubida?: boolean }
  | { t: "resolver_ambiguo"; id: string; aparece: boolean }
  | { t: "reintentar"; id: string }
  | { t: "quitar"; id: string }
  | { t: "descartar"; id: string }
  | { t: "limpiar_terminados" };

const ACTIVOS: EstadoArchivo[] = ["solicitando", "subiendo", "procesando"];
export const estaActivo = (i: ItemCola) => ACTIVOS.includes(i.estado);
/** ¿Algo está en cola o en marcha? (Lo usa el aviso de salida.) */
export const hayTrabajoPendiente = (s: EstadoCola): boolean => s.items.some((i) => i.estado === "en_cola" || estaActivo(i));
/** El archivo que debe empezar ahora (solo si no hay otro en marcha). */
export function siguienteEnCola(s: EstadoCola): ItemCola | null {
  if (s.items.some(estaActivo)) return null;
  return s.items.find((i) => i.estado === "en_cola") ?? null;
}
/** Cuántos más caben en esta tanda. */
export const lugaresLibres = (s: EstadoCola): number => Math.max(0, MAX_ARCHIVOS_POR_TANDA - s.items.filter((i) => i.estado === "en_cola" || estaActivo(i)).length);

/** Un fallo que no se puede reintentar (ni está ambiguo): solo estorba en la cola. */
export const esDescartable = (i: ItemCola): boolean => i.estado === "fallo" && !i.reintentable && !i.ambiguo;

const mapear = (s: EstadoCola, id: string, f: (i: ItemCola) => ItemCola): EstadoCola => ({ ...s, items: s.items.map((i) => (i.id === id ? f(i) : i)) });
const clamp = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0);

export function reducirCola(s: EstadoCola, e: EventoCola): EstadoCola {
  switch (e.t) {
    case "agregar": {
      const libres = lugaresLibres(s);
      const entran = e.archivos.slice(0, libres);
      const nuevos: ItemCola[] = entran.map((a) => ({ id: a.id, nombre: a.nombre, estado: "en_cola", progreso: 0, subidaId: null, ruta: null, subido: false, codigo: null, ambiguo: false, reintentable: false, nota: null, totalAntes: null }));
      return { items: [...s.items, ...nuevos], excedidos: e.archivos.length - entran.length };
    }
    case "iniciar":
      // Solo arranca el que toca (serial) y que está en cola.
      if (siguienteEnCola(s)?.id !== e.id) return s;
      return mapear(s, e.id, (i) => ({
        ...i,
        totalAntes: e.totalActual,
        // Un reintento con la subida ya hecha va directo a confirmar; con subida pedida pero no completada, vuelve a subir; si no, pide una nueva.
        estado: i.subido ? "procesando" : i.subidaId ? "subiendo" : "solicitando",
        progreso: i.subido ? 100 : 0,
        codigo: null,
        ambiguo: false,
        reintentable: false,
      }));
    case "solicitada":
      return mapear(s, e.id, (i) => (i.estado === "solicitando" ? { ...i, estado: "subiendo", subidaId: e.subidaId, ruta: e.ruta, progreso: 0 } : i));
    case "reanudar_subida":
      return mapear(s, e.id, (i) => (i.estado === "subiendo" ? { ...i, progreso: 0 } : i));
    case "progreso":
      return mapear(s, e.id, (i) => (i.estado === "subiendo" ? { ...i, progreso: Math.max(i.progreso, clamp(e.pct)) } : i));
    case "subida_lista":
      return mapear(s, e.id, (i) => (i.estado === "subiendo" ? { ...i, estado: "procesando", subido: true, progreso: 100 } : i));
    case "listo":
      return mapear(s, e.id, (i) => (estaActivo(i) ? { ...i, estado: "listo", nota: e.nota, codigo: null, ambiguo: false, reintentable: false } : i));
    case "fallo":
      return mapear(s, e.id, (i) =>
        estaActivo(i)
          ? { ...i, estado: "fallo", codigo: e.codigo, ambiguo: e.ambiguo, reintentable: e.reintentable, ...(e.descartarSubida ? { subidaId: null, ruta: null, subido: false } : {}) }
          : i,
      );
    case "resolver_ambiguo":
      return mapear(s, e.id, (i) => {
        if (i.estado !== "fallo" || !i.ambiguo) return i;
        return e.aparece ? { ...i, estado: "listo", nota: "aparece_en_lista", codigo: null, ambiguo: false, reintentable: false } : { ...i, ambiguo: false, reintentable: true, codigo: "no_aparece" };
      });
    case "reintentar":
      return mapear(s, e.id, (i) => (i.estado === "fallo" && i.reintentable ? { ...i, estado: "en_cola", codigo: null } : i));
    case "quitar":
      // En B solo se quita lo que NO empezó: una subida en curso no se cancela (H-V197).
      return { ...s, items: s.items.filter((i) => !(i.id === e.id && i.estado === "en_cola")) };
    case "descartar":
      // Un fallo que NO se puede reintentar (rechazo del archivo) ya no sirve de nada en la cola: se descarta a mano. Nunca uno con «Reintentar» ni uno en marcha.
      return { ...s, items: s.items.filter((i) => !(i.id === e.id && esDescartable(i))) };
    case "limpiar_terminados":
      // Quita los «listo» y los fallos SIN reintento; NUNCA los que todavía tienen «Reintentar» (H-V212).
      return { ...s, items: s.items.filter((i) => i.estado !== "listo" && !esDescartable(i)), excedidos: 0 };
  }
}
