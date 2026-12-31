// Respuestas de ejemplo de la lista (forma EXACTA del servidor) para las pruebas de la pantalla de documentos. Sin datos reales.
import type { RespuestaLista } from "../tipos";

export const respuestaDeEjemplo = (cambios: Partial<RespuestaLista> = {}): RespuestaLista => ({
  documentos: [
    { docId: "d_000000000000000000000001", clave: "informe de prueba.pdf", nombre: "Informe de prueba.pdf", version: 2, fecha: "2026-12-20T12:00:00.000Z", paginas: 24, estado: "listo", usar: true, estadoTexto: "Listo", avisos: [], versiones: [] },
  ],
  quitados: [],
  resumen: { visibles: 1, total: 1 },
  topes: { visibles: 40, total: 120, versionesPorNombre: 10 },
  aviso: "Los documentos marcados «no usar» se quedan en la lista.",
  permisos: { subir: true, gestionar: true, eliminar: true },
  eliminacionesPendientes: [],
  ...cambios,
});
export const DUENA = { subir: true, gestionar: true, eliminar: true };
export const COCONSULTOR = { subir: true, gestionar: true, eliminar: false };
export const ANALISTA = { subir: false, gestionar: false, eliminar: false };
