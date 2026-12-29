// lib/moddulo/documentos/resumen.ts
// Resumen de contadores (`moddulo_projects/{proyecto}/documentosResumen/actual`, documento APARTE del proyecto) y la variante de `decidirVersion` que lo usa (1a-1a).
// Con el resumen, aplicar los topes de 40 visibles y 120 totales cuesta 2 lecturas (el resumen y los documentos del MISMO nombre) en vez de leer toda la
// subcolección. La semántica es IDÉNTICA a `decidirVersion` (una prueba de equivalencia lo fija contra estados aleatorios). Puro.
import { TOPES_PROYECTO } from "./constantes";
import { decidirVersion, type DecisionVersion, type DocumentoExistente, type IngestaNueva } from "./versiones";

export interface ResumenDocumentos {
  /** Documentos `vigente`. */
  visibles: number;
  /** Todos: vigentes, versiones anteriores y quitados. */
  total: number;
}
export const RESUMEN_VACIO: ResumenDocumentos = { visibles: 0, total: 0 };

/** INVARIANTE (H-V165): el resumen siempre debe ser igual a esto, calculado desde la subcolección. Las pruebas lo comparan tras cada operación. */
// 1a-2b: una LÁPIDA (`eliminando`) ya no cuenta: desde que se escribe, el resumen baja y el documento desaparece de la lista.
export const resumenDeDocumentos = (docs: ReadonlyArray<{ estado: string }>): ResumenDocumentos => ({
  visibles: docs.filter((d) => d.estado === "vigente").length,
  total: docs.filter((d) => d.estado !== "eliminando").length,
});

type Topes = { visibles: number; versionesPorNombre: number; total: number };

/**
 * `mismoNombre`: los documentos con el mismo nombre-clave. `igual`: el documento con ese `docId`, si existe (se lee por su id). Devuelve lo mismo que
 * `decidirVersion` sobre la lista completa.
 */
export function decidirVersionConResumen(
  resumen: ResumenDocumentos,
  mismoNombre: ReadonlyArray<DocumentoExistente>,
  igual: DocumentoExistente | null,
  nueva: IngestaNueva,
  topes: Topes = TOPES_PROYECTO
): DecisionVersion {
  if (igual) return { decision: "duplicado", docId: igual.docId, estado: igual.estado };
  if (resumen.total >= topes.total) return { decision: "rechazo", motivo: "tope_total" };
  if (mismoNombre.length > 0) {
    // La lógica de nombre existente ya no necesita el resto: se delega en `decidirVersion` con una lista que reproduce solo lo que mira
    // (los del mismo nombre) y se aplica aparte el tope de visibles con el contador.
    const d = decidirVersion(mismoNombre, nueva, { ...topes, visibles: Number.MAX_SAFE_INTEGER, total: Number.MAX_SAFE_INTEGER });
    if (d.decision === "version_nueva" && !mismoNombre.some((x) => x.estado === "vigente") && resumen.visibles >= topes.visibles) {
      return { decision: "rechazo", motivo: "tope_visibles" };
    }
    return d;
  }
  if (resumen.visibles >= topes.visibles) return { decision: "rechazo", motivo: "tope_visibles" };
  return { decision: "nuevo" };
}
