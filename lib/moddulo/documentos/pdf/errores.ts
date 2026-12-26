// lib/moddulo/documentos/pdf/errores.ts
// Errores compartidos de la lectura de PDF. Puro (sin cargar el lector ni lanzar procesos): lo importan la ingesta y la lectura aislada sin arrastrar el lector en proceso.

/** El lector de PDF no está disponible (no cargó, el hijo aislado no arrancó, no se puede medir…): es un problema NUESTRO, no del archivo. `infra` dice cuál (vocabulario cerrado). */
export class LectorPdfNoDisponible extends Error {
  constructor(readonly infra?: string) {
    super("lector_pdf_no_disponible");
    this.name = "LectorPdfNoDisponible";
  }
}
