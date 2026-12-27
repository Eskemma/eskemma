// lib/moddulo/documentos/frenoAdmin.ts
// Lógica PURA del procedimiento MANUAL para levantar el freno de una persona (1a-1c-2; H-V170): qué se muestra (siempre con ids ENMASCARADOS), cuál es la frase de confirmación
// que hay que escribir y cuándo se acepta. El script `scripts/desbloquear-freno-pdf.ts` solo conecta esto con Firestore. Sin red, sin Firestore, sin ids en claro.
import { COLECCION_FRENO, enmascarar, estadoFreno, marcasVigentes } from "./freno";

export { COLECCION_FRENO };

export interface FrenoLeido {
  id: string;
  golpes: unknown;
  desbloqueadoEnMs?: unknown;
}
export interface FilaFreno {
  /** Posición en la lista ordenada por id (1, 2, 3…): es lo que se pasa a `--desbloquear=`. */
  n: number;
  /** Primeros 2 y últimos 2 caracteres del id; nunca el id completo. */
  idEnmascarado: string;
  golpesVigentes: number;
  bloqueado: boolean;
  /** Horas hasta que el bloqueo termine solo (0 si no está bloqueada). */
  liberaEnHoras: number;
  /** Hace cuántas horas fue el golpe más reciente (null si no hay). */
  ultimoGolpeHaceHoras: number | null;
}

/** La lista que se muestra: ordenada por id (estable entre corridas), con ids enmascarados. */
export function resumirFreno(docs: FrenoLeido[], ahoraMs: number): FilaFreno[] {
  return [...docs]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((d, i) => {
      const vig = marcasVigentes(d.golpes, ahoraMs);
      const e = estadoFreno(d.golpes, ahoraMs);
      return {
        n: i + 1,
        idEnmascarado: enmascarar(d.id),
        golpesVigentes: vig.length,
        bloqueado: e.bloqueado,
        liberaEnHoras: e.bloqueado ? Math.round((e.liberaEnMs / 3_600_000) * 10) / 10 : 0,
        ultimoGolpeHaceHoras: vig.length ? Math.round(((ahoraMs - vig[vig.length - 1]) / 3_600_000) * 10) / 10 : null,
      };
    });
}
export function formatearFilaFreno(f: FilaFreno): string {
  return `n=${f.n} id=${f.idEnmascarado} golpesVigentes=${f.golpesVigentes} bloqueada=${f.bloqueado ? "si" : "no"} liberaEnHoras=${f.liberaEnHoras} ultimoGolpeHaceHoras=${f.ultimoGolpeHaceHoras ?? "-"}`;
}

/** La frase EXACTA que hay que escribir para confirmar (lleva el id enmascarado: así la persona que opera ve a quién desbloquea). */
export const fraseDeConfirmacion = (idEnmascarado: string): string => `DESBLOQUEAR ${idEnmascarado}`;

export type PlanDesbloqueo = { ok: true; id: string; idEnmascarado: string; frase: string } | { ok: false; razon: "sin_seleccion" | "fuera_de_rango" | "no_encontrado" | "ambiguo" };
/** Elige a QUIÉN desbloquear: por posición (`n`) o por id completo (`uid`), nunca por una parte del id. */
export function elegirObjetivo(docs: FrenoLeido[], seleccion: { n?: number; uid?: string }): PlanDesbloqueo {
  const ordenados = [...docs].sort((a, b) => a.id.localeCompare(b.id));
  let objetivo: FrenoLeido | undefined;
  if (seleccion.uid !== undefined) {
    const hay = ordenados.filter((d) => d.id === seleccion.uid);
    if (hay.length === 0) return { ok: false, razon: "no_encontrado" };
    if (hay.length > 1) return { ok: false, razon: "ambiguo" };
    objetivo = hay[0];
  } else if (seleccion.n !== undefined) {
    if (!Number.isInteger(seleccion.n) || seleccion.n < 1 || seleccion.n > ordenados.length) return { ok: false, razon: "fuera_de_rango" };
    objetivo = ordenados[seleccion.n - 1];
  } else return { ok: false, razon: "sin_seleccion" };
  const m = enmascarar(objetivo.id);
  return { ok: true, id: objetivo.id, idEnmascarado: m, frase: fraseDeConfirmacion(m) };
}
/** ¿Lo escrito es EXACTAMENTE la frase? (sin recortar espacios, sin ignorar mayúsculas: es una confirmación, no una sugerencia). */
export const confirmacionValida = (escrito: string, frase: string): boolean => typeof escrito === "string" && escrito === frase;

/** Qué se escribe: sin marcas y con la hora del desbloqueo (auditoría). Es lo ÚNICO que cambia; el documento no se borra. */
export const cargaDeDesbloqueo = (ahoraMs: number): { golpes: number[]; desbloqueadoEnMs: number } => ({ golpes: [], desbloqueadoEnMs: ahoraMs });

/** ¿El documento sigue como cuando se listó? (si cambió, se aborta: alguien más lo tocó o hubo otro golpe). */
export const mismaHuella = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Lo mínimo de Firestore que usa el desbloqueo (Admin SDK real o simulado). */
export interface DbTransaccional {
  collection: (n: string) => { doc: (id: string) => unknown };
  runTransaction: <T>(f: (tx: TxMinima) => Promise<T>) => Promise<T>;
}
export interface TxMinima {
  get: (ref: never) => Promise<{ exists: boolean; data: () => unknown }>;
  update: (ref: never, data: object) => unknown;
}
export type ResultadoDesbloqueo = "desbloqueado" | "cambio_o_ausente";

/**
 * 1a-1c-3a (observación D): la relectura, la comparación de la huella y la escritura van en UNA transacción de Firestore, así que un golpe nuevo (o cualquier cambio) entre
 * leer y escribir NO se pisa: si el documento ya no es el que se listó, la transacción no escribe nada («cambio_o_ausente»). ÚNICA escritura del procedimiento.
 */
export async function desbloquearEnTransaccion(db: DbTransaccional, id: string, golpesListados: unknown, ahoraMs: number): Promise<ResultadoDesbloqueo> {
  const ref = db.collection(COLECCION_FRENO).doc(id) as never;
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || !mismaHuella(golpesListados, (s.data() as { golpes?: unknown } | undefined)?.golpes)) return "cambio_o_ausente" as const;
    tx.update(ref, cargaDeDesbloqueo(ahoraMs));
    return "desbloqueado" as const;
  });
}
