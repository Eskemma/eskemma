// docs-1b-B — Texto de los rechazos que conoce el servidor de documentos (se INYECTA a la capa genérica). Sin Firebase ni React: se puede probar sin red.
import { TEXTOS_RECHAZO } from "@/lib/moddulo/documentos/textos";
import { TEXTO_REGISTRAR_ELIMINANDO } from "@/lib/moddulo/documentos/textosGestion";

/** Texto del rechazo por su código, o `null` (el texto genérico de la pantalla NO afirma nada). */
export function textoServidor(codigo: string): string | null {
  if (codigo === "se_esta_eliminando") return TEXTO_REGISTRAR_ELIMINANDO;
  return Object.prototype.hasOwnProperty.call(TEXTOS_RECHAZO, codigo) ? TEXTOS_RECHAZO[codigo as keyof typeof TEXTOS_RECHAZO] : null;
}
