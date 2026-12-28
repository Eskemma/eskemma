// lib/moddulo/documentos/freno.ts
// FRENO por persona a los PDF que agotan los límites de la lectura aislada (1a-1c-2; H-V170). Reglas PURAS + una lectura de Firestore inyectable. SOLO SERVIDOR.
//
// Documento `documentosFreno/{uid}` = `{ golpes: number[] }`: las ÚLTIMAS `FRENO_PDF_GOLPES` marcas de tiempo (ms desde 1970) de rechazos `pdf_excede_limites` causados por NUESTRO
// vigilante (tiempo, memoria, salida). Con `FRENO_PDF_GOLPES` marcas dentro de `FRENO_PDF_VENTANA_MS` la persona queda bloqueada hasta que la MÁS VIEJA de esas salga de la ventana.
// Solo Admin SDK: `firestore.rules` no lo expone (prueba estática). El uid es el id del documento; nunca se imprime ni se guarda en otro lado.
import { FRENO_PDF_GOLPES, FRENO_PDF_VENTANA_MS } from "./constantes";

export const COLECCION_FRENO = "documentosFreno";

export interface DocFreno {
  golpes: number[];
  /** Marca de la última vez que alguien levantó el bloqueo a mano (script de desbloqueo). Solo auditoría. */
  desbloqueadoEnMs?: number;
}

/** Marcas válidas (números finitos) dentro de la ventana, de la más vieja a la más nueva, y solo las últimas `FRENO_PDF_GOLPES`. */
export function marcasVigentes(marcas: unknown, ahoraMs: number, ventanaMs: number = FRENO_PDF_VENTANA_MS, max: number = FRENO_PDF_GOLPES): number[] {
  if (!Array.isArray(marcas)) return [];
  return marcas
    .filter((m): m is number => typeof m === "number" && Number.isFinite(m) && m > ahoraMs - ventanaMs)
    .sort((a, b) => a - b)
    .slice(-max);
}

export type EstadoFreno = { bloqueado: false } | { bloqueado: true; liberaEnMs: number };
export function estadoFreno(marcas: unknown, ahoraMs: number, cfg: { golpes?: number; ventanaMs?: number } = {}): EstadoFreno {
  const golpes = cfg.golpes ?? FRENO_PDF_GOLPES;
  const ventana = cfg.ventanaMs ?? FRENO_PDF_VENTANA_MS;
  const v = marcasVigentes(marcas, ahoraMs, ventana, golpes);
  if (v.length < golpes) return { bloqueado: false };
  return { bloqueado: true, liberaEnMs: Math.max(1, v[0] + ventana - ahoraMs) };
}

/** Las marcas que quedan tras añadir un golpe ahora (las vencidas se descartan; solo las últimas `FRENO_PDF_GOLPES`). */
export const conGolpe = (marcas: unknown, ahoraMs: number): number[] => [...marcasVigentes(marcas, ahoraMs), ahoraMs].slice(-FRENO_PDF_GOLPES);

/** Segundos para `Retry-After` (al menos 1). */
export const segundosParaReintentar = (liberaEnMs: number): number => Math.max(1, Math.ceil(liberaEnMs / 1000));

/** ¿Este rechazo cuenta para el freno? SOLO las causas de nuestro vigilante; `otro` y todo lo demás no. */
export const causaCuentaParaFreno = (causa: string): boolean => causa === "tiempo" || causa === "memoria" || causa === "salida";

/** Identificador ENMASCARADO para mostrar a una persona (guía o script): los 2 primeros y los 2 últimos caracteres; nunca el id completo. */
export function enmascarar(id: string): string {
  if (typeof id !== "string" || id.length < 6) return "…";
  return `${id.slice(0, 2)}…${id.slice(-2)}`;
}

/** Lectura del documento de freno con la forma mínima de Firestore (`collection(...).doc(...).get()`); un documento ausente o dañado = sin marcas. */
export async function leerMarcasFreno(db: { collection: (n: string) => { doc: (id: string) => { get: () => Promise<{ exists: boolean; data: () => unknown }> } } }, uid: string): Promise<number[]> {
  const s = await db.collection(COLECCION_FRENO).doc(uid).get();
  const g = s.exists ? (s.data() as { golpes?: unknown } | undefined)?.golpes : undefined;
  return Array.isArray(g) ? g.filter((m): m is number => typeof m === "number" && Number.isFinite(m)) : [];
}

/** Lo mínimo de Firestore para anotar golpes (transacción con lectura y escritura del documento de la persona). */
export interface DbParaGolpe {
  collection: (n: string) => { doc: (id: string) => unknown };
  runTransaction: <T>(f: (tx: { get: (r: never) => Promise<{ exists: boolean; data: () => unknown }>; set: (r: never, d: object) => unknown }) => Promise<T>) => Promise<T>;
}
/**
 * 1a-1c-3b: anota `n` golpes del chat en `documentosFreno/{uid}` con la MISMA regla de `registrar` (`conGolpe`: se conservan las últimas `FRENO_PDF_GOLPES`, el campo de auditoría del
 * desbloqueo manual no se toca), en UNA transacción (una lectura y una escritura). Devuelve las marcas que quedaron.
 */
export async function anotarGolpesFreno(db: DbParaGolpe, uid: string, ahoraMs: number, n = 1): Promise<number[]> {
  const ref = db.collection(COLECCION_FRENO).doc(uid) as never;
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const previo = (s.exists ? (s.data() as Partial<DocFreno>) : {}) ?? {};
    let marcas: number[] = Array.isArray(previo.golpes) ? (previo.golpes as number[]) : [];
    for (let i = 0; i < n; i++) marcas = conGolpe(marcas, ahoraMs);
    tx.set(ref, { ...previo, golpes: marcas });
    return marcas;
  });
}
