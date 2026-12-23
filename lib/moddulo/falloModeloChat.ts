// lib/moddulo/falloModeloChat.ts
// H-V150: qué se le dice a la persona y qué se registra cuando el MODELO falla dentro del chat de Moddulo (F1, F2 y F3).
// Puro y sin dependencias de servidor (importable desde el cliente): nunca recibe ni devuelve el mensaje del error, su
// cuerpo, el `request_id` ni la clave. Los textos son PROVISIONALES hasta que Raúl los apruebe.
import { causaDeFalloModelo, descripcionError, type CausaFallo } from "@/lib/moddulo/registroModelo";

/** Texto para saldo, otro y 401/403: nunca un detalle de cuenta, de saldo ni de configuración. */
const TEXTO_GENERICO =
  "No pude completar la respuesta por un problema temporal con el servicio de inteligencia artificial. Tu texto sigue en el cuadro; inténtalo de nuevo en unos minutos.";
const TEXTO_LIMITE =
  "El servicio de inteligencia artificial está recibiendo demasiadas solicitudes. Espera unos minutos y reintenta. Tu texto sigue en el cuadro.";
const TEXTO_SOBRECARGA =
  "El servicio de inteligencia artificial está saturado en este momento. Espera unos minutos y reintenta. Tu texto sigue en el cuadro.";
/** Con archivos el modelo ya recibió su contenido y pudo haber costo de visión: no se dice «no se envió nada». */
export const TEXTO_FALLO_CON_ARCHIVOS =
  "Los archivos sí se leyeron; si vuelves a adjuntarlos se leerán de nuevo y puede haber costo.";

/** Texto para la persona. Aparte de `textoPorCausa` (lo usan otras pantallas y su «saldo» habla de la cuenta del proveedor). */
export function textoFalloChat(causa: CausaFallo, conArchivos: boolean): string {
  const base = causa === "limite" ? TEXTO_LIMITE : causa === "sobrecarga" ? TEXTO_SOBRECARGA : TEXTO_GENERICO;
  return conArchivos ? `${base} ${TEXTO_FALLO_CON_ARCHIVOS}` : base;
}

/** 401 y 403 (clave o permisos): a la persona le salen como «otro»; operación los distingue en el registro. */
export function esFalloDeCredencial(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  return status === 401 || status === 403;
}

export type MomentoFalloChat = "antes_del_primer_chunk" | "tras_texto";

/** Una sola línea de registro: clase, status y causa. Nunca el mensaje, el cuerpo, el `request_id` ni la clave. */
export function lineaFalloModeloChat(err: unknown, fase: string, momento: MomentoFalloChat, etiqueta: "fallo_modelo" | "fallo_extraccion_xpcto" = "fallo_modelo"): string {
  const f = /^[a-z]{1,20}$/.test(fase) ? fase : "desconocida";
  return `[chat/route] ${etiqueta} causa=${causaDeFalloModelo(err)} credencial=${esFalloDeCredencial(err) ? 1 : 0} ${descripcionError(err)} fase=${f} momento=${momento}`;
}

/** Evento SSE de error que recibe el cliente. `parcial` = ya se había emitido texto. */
export interface EventoErrorChat {
  type: "error";
  causa: CausaFallo;
  mensaje: string;
  parcial: boolean;
}

export function eventoErrorChat(err: unknown, conArchivos: boolean, parcial: boolean): EventoErrorChat {
  const causa = causaDeFalloModelo(err);
  return { type: "error", causa, mensaje: textoFalloChat(causa, conArchivos), parcial };
}

/** Lo que la pantalla pinta tras el fallo: el texto parcial (si lo hubo) y el aviso. No se guarda como respuesta del asistente. */
export function contenidoFalloVisible(textoParcial: string, mensaje: string): string {
  const parcial = textoParcial.trim();
  return parcial ? `${parcial}\n\n⚠️ ${mensaje}` : mensaje;
}
