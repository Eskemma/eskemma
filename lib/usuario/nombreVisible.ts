// h-v120 — nombre de usuario (`userName`) listo para MOSTRAR a su dueño y para cualquier prompt del modelo.
// Es texto que escribe la persona (perfil, registro): se trata como NO confiable. Puro (sin Firebase), importable desde cliente.
// Reglas: solo texto; sin caracteres de control, de formato (ancho cero, bidireccionales) ni marcado (HTML/Markdown); espacios
// colapsados; tope de longitud por puntos de código; si queda vacío → `undefined` (nunca se inventa un nombre). NUNCA se registra.

/** Tope de longitud del nombre mostrado (puntos de código). */
export const NOMBRE_VISIBLE_MAX = 40;

// \p{C}: controles, formato (incluye U+200B..U+200F, U+202A..U+202E, U+2066..U+2069), sin asignar y de uso privado; \p{Z}→ espacio normal.
const CONTROL_Y_FORMATO = /\p{C}/gu;
const ESPACIOS = /[\p{Z}\s]+/gu;
// Marcado: HTML (< >), Markdown (` * [ ] \ ~ | #) y llaves. Se quitan (no se escapan) para que nunca pueda formar marcado ni cerrar un delimitador.
const MARCADO = /[<>`*\[\]\\~|#{}]/g;

export function sanearNombreVisible(crudo: unknown): string | undefined {
  if (typeof crudo !== "string") return undefined;
  // Primero los espacios (un salto de línea o un tabulador separa palabras, no se «come»), luego controles y marcado, y otra vez los espacios.
  const limpio = crudo.normalize("NFC").replace(ESPACIOS, " ").replace(CONTROL_Y_FORMATO, "").replace(MARCADO, "").replace(ESPACIOS, " ").trim();
  if (limpio.length === 0) return undefined;
  const recortado = [...limpio].slice(0, NOMBRE_VISIBLE_MAX).join("").trim();
  return recortado.length > 0 ? recortado : undefined;
}
