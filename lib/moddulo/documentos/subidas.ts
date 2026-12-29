// lib/moddulo/documentos/subidas.ts
// Modelo de datos de las SUBIDAS PENDIENTES (`moddulo_projects/{proyecto}/documentosSubidas/{subidaId}`) y reglas puras para pedir una (1a-1a).
// Una subida es el permiso de 30 minutos para dejar UN objeto provisional en Storage; la ruta se arma SIEMPRE en el servidor con el uid de la sesión.
import { randomBytes } from "node:crypto";
import { SUBIDAS_PENDIENTES_POR_PERSONA, TOPES_PROYECTO, VIGENCIA_SUBIDA_MS } from "./constantes";

export const COLECCION_SUBIDAS = "documentosSubidas";
export const COLECCION_DOCUMENTOS = "documentos";
export const COLECCION_RESUMEN = "documentosResumen";
export const DOC_RESUMEN = "actual";
/** 1a-2b: constancia de lo eliminado (`documentosEliminados/{docId}`: nombre, versión y fecha; sin contenido ni autor) y estado de la LÁPIDA de una eliminación en curso. */
export const COLECCION_ELIMINADOS = "documentosEliminados";
export const ESTADO_ELIMINANDO = "eliminando";

/** `pendiente` → `registrando` (lease) → `consumida` | `rechazada`. Los tiempos son milisegundos desde 1970 (comparables en una consulta). */
export type EstadoSubida = "pendiente" | "registrando" | "consumida" | "rechazada";
export interface SubidaPendiente {
  uid: string;
  nombre: string;
  bytesDeclarados: number;
  estado: EstadoSubida;
  creadaEnMs: number;
  expiraEnMs: number;
  /** Mientras `registrando`: hasta cuándo es válido el lease. */
  leaseHastaMs: number | null;
  /** El `docId` que calculó `registrar` en cuanto tuvo el hash (lo usa el barrido de 1b para no tocar una carpeta en uso). */
  docId: string | null;
  /** Solo en `rechazada`: el motivo definitivo (código de `textos.ts`), para contestar igual a un reintento. */
  motivo?: string | null;
}

/** 128 bits aleatorios en hexadecimal (32 caracteres). */
export const generarSubidaId = (): string => randomBytes(16).toString("hex");
export const esSubidaIdValido = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{32}$/.test(x);

/** Ruta del objeto PROVISIONAL (la exigen las reglas de Storage ya desplegadas: lleva el uid de quien sube). */
export function rutaSubida(uid: string, proyectoId: string, subidaId: string): string {
  return `moddulo/${uid}/${proyectoId}/documentos/subidas/${subidaId}`;
}
/**
 * Ruta de lo DEFINITIVO: una sola por proyecto, bajo el uid del DUEÑO (`project.userId`), no del que sube. Así una purga (que borra por colaborador) y un
 * cambio de colaboradores no dejan archivos repartidos por uid. Es solo servidor: ninguna regla de Storage la alcanza desde un navegador.
 */
export function rutaDefinitiva(duenoUid: string, proyectoId: string, docId: string, archivo: "original" | "texto.txt"): string {
  return `moddulo/${duenoUid}/${proyectoId}/documentos/${docId}/${archivo}`;
}

export const subidaVigente = (s: Pick<SubidaPendiente, "expiraEnMs">, ahoraMs: number): boolean => s.expiraEnMs > ahoraMs;

export type DecisionSolicitud =
  | { ok: true }
  | { ok: false; motivo: "subidas_pendientes" | "subidas_pendientes_persona"; liberaEnMs: number };

/**
 * ¿Se puede pedir otra subida? Cuentan las `pendiente` y `registrando` que NO han expirado (una abandonada no decrementa nada: simplemente deja de contar al
 * expirar). Tope por proyecto y, aparte, por persona. `liberaEnMs` = en cuánto se libera el lugar más próximo (para `Retry-After`).
 */
export function decidirSolicitud(
  activas: ReadonlyArray<Pick<SubidaPendiente, "uid" | "estado" | "expiraEnMs">>,
  uid: string,
  ahoraMs: number,
  topes: { proyecto: number; persona: number } = { proyecto: TOPES_PROYECTO.subidasPendientes, persona: SUBIDAS_PENDIENTES_POR_PERSONA }
): DecisionSolicitud {
  const vivas = activas.filter((s) => (s.estado === "pendiente" || s.estado === "registrando") && subidaVigente(s, ahoraMs));
  const libera = (lista: typeof vivas) => Math.max(0, Math.min(...lista.map((s) => s.expiraEnMs)) - ahoraMs);
  const mias = vivas.filter((s) => s.uid === uid);
  if (vivas.length >= topes.proyecto) return { ok: false, motivo: "subidas_pendientes", liberaEnMs: libera(vivas) };
  if (mias.length >= topes.persona) return { ok: false, motivo: "subidas_pendientes_persona", liberaEnMs: libera(mias) };
  return { ok: true };
}

export const nuevaSubida = (uid: string, nombre: string, bytesDeclarados: number, ahoraMs: number): SubidaPendiente => ({
  uid,
  nombre,
  bytesDeclarados,
  estado: "pendiente",
  creadaEnMs: ahoraMs,
  expiraEnMs: ahoraMs + VIGENCIA_SUBIDA_MS,
  leaseHastaMs: null,
  docId: null,
});

/** ¿El barrido puede borrarla? Solo si EXPIRÓ y no hay un `registrar` con lease vigente trabajando en ella. */
export function subidaBarrible(s: Pick<SubidaPendiente, "estado" | "expiraEnMs" | "leaseHastaMs">, ahoraMs: number): boolean {
  if (subidaVigente(s, ahoraMs)) return false;
  if (s.estado === "registrando" && (s.leaseHastaMs ?? 0) > ahoraMs) return false;
  return true;
}
