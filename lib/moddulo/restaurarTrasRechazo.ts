// H-V181 — tras un rechazo del servidor (antes del modelo) el chat devuelve lo que la persona había escrito Y sus archivos.
// Solo se restaura si el cuadro/la lista siguen vacíos: nunca se pisa lo que la persona haya empezado a escribir o adjuntar
// mientras esperaba la respuesta. Genérico para poder probarlo sin DOM ni objetos File reales.
export function restaurarSiVacio<T>(actual: readonly T[], enviados: readonly T[]): T[] {
  return actual.length === 0 ? [...enviados] : [...actual];
}
