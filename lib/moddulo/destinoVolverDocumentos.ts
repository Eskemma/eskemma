// lib/moddulo/destinoVolverDocumentos.ts
// docs-1b-B — A dónde va «Volver» en la pantalla de documentos: atrás SOLO si la ruta anterior fue otra pantalla del MISMO proyecto; si se entró directo o desde fuera, a la primera fase del proyecto.
// Nunca saca a la persona del proyecto sin que lo elija.
import { PHASE_ORDER } from "@/types/moddulo.types";

export type DestinoVolver = { tipo: "atras" } | { tipo: "ir"; href: string };

export function destinoVolver(rutaAnterior: string | null | undefined, projectId: string): DestinoVolver {
  const base = `/moddulo/proyecto/${projectId}/`;
  if (typeof rutaAnterior === "string" && rutaAnterior.startsWith(base) && !rutaAnterior.endsWith("/documentos")) return { tipo: "atras" };
  return { tipo: "ir", href: `${base}${PHASE_ORDER[0]}` };
}
