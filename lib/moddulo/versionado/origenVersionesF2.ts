// lib/moddulo/versionado/origenVersionesF2.ts
// H-V121 (0b-4b) — SOLO SERVIDOR. El panel «Historial» de la Fase 2 no debe ofrecer «Volver a esta versión» cuando el
// servidor la rechazaría por su ORIGEN (otro análisis de PESTEL, express contra PESTEL, sin origen, sin vínculo) o por estar
// incompleta. Se decide LEYENDO esas versiones (una sola `getAll` con máscara de campos, sin el mapa) y con la MISMA función
// que usa la ruta (`decidirOrigenF2`), así que no puede desalinearse de ella. La marca guardada en el manifiesto/evento se
// descartó: el manifiesto vigente solo conoce la versión vigente de cada artefacto, hay 7 escritores de `f2M1`, la versión
// previa no tiene evento y las versiones anteriores no la tendrían.

import type { Firestore } from "firebase-admin/firestore";
import type { RechazoOrigenVolver } from "@/lib/versionado/lectura";
import type { ExploracionCruda } from "./artefactosF2";
import { decidirOrigenF2, type ContenidoVersionF2 } from "./restaurarF2";

type Doc = Record<string, unknown>;
const esObjeto = (v: unknown): v is Doc => v !== null && typeof v === "object" && !Array.isArray(v);

/** Campos que se leen de cada versión: nunca `contenido.mapa` (pesa ~28 KB). */
export const CAMPOS_ORIGEN_VERSION = ["contenidoOmitido", "contenido.kind", "contenido.origen.sourceId"] as const;

/**
 * Pura. `doc` = la versión leída con la máscara (o `null` si no existe). Devuelve el motivo por el que el servidor la
 * rechazaría, o `null` si no hay motivo conocido (ante la duda se deja el botón: el servidor siempre decide al pulsar).
 */
export function rechazoDeVersionF2(doc: Doc | null | undefined, actual: ExploracionCruda["linkedSource"]): RechazoOrigenVolver | null {
  if (!doc) return null;
  if (doc.contenidoOmitido === true) return "version_no_restaurable";
  const c = doc.contenido;
  if (!esObjeto(c)) return null;
  if (c.kind !== "express" && c.kind !== "T22") return "version_no_restaurable";
  const origen = esObjeto(c.origen) ? { sourceId: c.origen.sourceId } : undefined;
  return decidirOrigenF2({ kind: c.kind, origen } as unknown as ContenidoVersionF2, actual);
}

/** Una lectura por versión (hasta ~20, solo en la Fase 2 y solo si la persona puede volver). */
export async function leerRechazosOrigenF2(
  db: Firestore,
  refVersiones: (id: string) => ReturnType<Firestore["doc"]>,
  ids: readonly string[],
  actual: ExploracionCruda["linkedSource"],
): Promise<Map<string, RechazoOrigenVolver>> {
  const unicos = [...new Set(ids)];
  const out = new Map<string, RechazoOrigenVolver>();
  if (unicos.length === 0) return out;
  const snaps = await db.getAll(...unicos.map(refVersiones), { fieldMask: [...CAMPOS_ORIGEN_VERSION] });
  snaps.forEach((snap, i) => {
    const r = rechazoDeVersionF2(snap.exists ? (snap.data() as Doc) : null, actual);
    if (r) out.set(unicos[i], r);
  });
  return out;
}
