// lib/moddulo/documentos/nombres.ts
// Nombres de documentos (1a-0b). Puro: sin E/S. Dos cosas distintas:
//  • el nombre PARA MOSTRAR (limpio y seguro: lo que se guarda y se pinta);
//  • el nombre-CLAVE (lo que se compara para decidir si un archivo es una versión nueva de otro).
import { CLAVE_INCLUYE_EXTENSION, NOMBRE_MAX } from "./constantes";

// Caracteres de control (C0, DEL y C1) y los que cambian la dirección o el orden del texto (se usan para disfrazar extensiones).
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** Separa «nombre» y «.ext» (la extensión es lo que sigue al ÚLTIMO punto, si no es el primer carácter ni el último). */
function partir(n: string): { base: string; ext: string } {
  const i = n.lastIndexOf(".");
  if (i <= 0 || i === n.length - 1) return { base: n, ext: "" };
  return { base: n.slice(0, i), ext: n.slice(i) };
}

/**
 * Nombre para mostrar: sin carpetas (el navegador a veces manda una ruta), sin caracteres de control, con los espacios colapsados,
 * en forma NFC y de a lo más `NOMBRE_MAX` caracteres (si hay que recortar se conserva la extensión). Nunca queda vacío.
 */
export function nombreParaMostrar(crudo: string, max: number = NOMBRE_MAX): string {
  let n = String(crudo ?? "").normalize("NFC").replace(CONTROL, " ");
  // Solo lo que va después del último separador de ruta.
  n = n.slice(Math.max(n.lastIndexOf("/"), n.lastIndexOf("\\")) + 1);
  n = n.replace(/\s+/g, " ").trim();
  if (n === "" || n === "." || n === "..") return "documento";
  const letras = Array.from(n);
  if (letras.length <= max) return n;
  const { base, ext } = partir(n);
  const extL = Array.from(ext).length;
  // Una extensión absurda no se conserva (se recorta todo como texto).
  if (extL > 0 && extL <= 16 && max - extL >= 8) return Array.from(base).slice(0, max - extL).join("").trimEnd() + ext;
  return letras.slice(0, max).join("").trimEnd();
}

/**
 * Nombre-CLAVE para comparar versiones: sin mayúsculas, sin acentos (macOS guarda los acentos descompuestos; la «ñ» NO es una «n» con acento y se conserva) y con los espacios colapsados.
 * Con `CLAVE_INCLUYE_EXTENSION` (PROVISIONAL, ver `constantes.ts`) la extensión forma parte de la clave; sin ella, «Informe.pdf» e «Informe.docx» son lo mismo.
 */
export function nombreClave(crudo: string, incluyeExtension: boolean = CLAVE_INCLUYE_EXTENSION): string {
  const mostrar = nombreParaMostrar(crudo, Number.MAX_SAFE_INTEGER);
  const { base, ext } = partir(mostrar);
  // Se quitan las marcas de los acentos (agudo, grave, diéresis, circunflejo…), pero la tilde de la «ñ» (n + U+0303) se CONSERVA: «ñ» y «n» son letras distintas
  // (si no, «Año.pdf» y «Ano.pdf» tendrían la misma clave). NFC y NFD de la «ñ» dan la misma clave porque se normaliza a NFD antes.
  const limpia = (s: string) => s.normalize("NFD").toLowerCase().replace(/n\u0303/g, "\u0001").replace(/\p{M}/gu, "").replace(/\u0001/g, "n\u0303").replace(/\s+/g, " ").trim();
  return incluyeExtension ? limpia(base) + limpia(ext) : limpia(base);
}
