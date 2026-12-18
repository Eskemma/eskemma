// lib/moddulo/chatContexto.ts
// H-V127 (corte del chat) — PURE (client and server). Lo que acota el costo de CADA envío del chat de Moddulo:
//   · tope de longitud del mensaje (escribir y enviar ES la autorización; el tope evita que un solo envío cueste de más);
//   · el contexto que llega al modelo sale del historial PERSISTIDO, normalizado y con ventana;
//   · una única definición de «quitar el bloque JSON» (antes solo la tenía la pantalla).
// Textos PROVISIONALES.

import { leerMarcasAdjuntos, notaAdjuntoParaModelo } from "@/lib/moddulo/adjuntosChat";

export const LIMITE_MENSAJE_CHAT = 10_000;
/** La pantalla muestra el contador desde aquí. */
export const AVISO_MENSAJE_CHAT = 9_000;
export const VENTANA_MENSAJES = 30;
export const VENTANA_CARACTERES = 30_000;
/** Cuánto se espera el guardado de un mensaje antes de seguir (un guardado colgado no debe colgar la respuesta). */
export const ESPERA_GUARDADO_MS = 8_000;

/** Elimina bloques JSON completos e incompletos (``` json … ```): el modelo y la persona ven solo la prosa. */
export function quitarBloquesJson(text: string): string {
  let filtered = text.replace(/```json[\s\S]*?```/g, "");
  filtered = filtered.replace(/```json[\s\S]*$/, "");
  return filtered.trim();
}

const formato = (n: number) => n.toLocaleString("es-MX");

export type EstadoLongitudMensaje =
  | { nivel: "ok"; texto: null }
  | { nivel: "cerca"; texto: string }
  | { nivel: "excedido"; texto: string; sobran: number };

/** Lo que la pantalla muestra bajo el cuadro de texto. Al pasar el tope Enviar se deshabilita; nunca se recorta. */
export function estadoLongitudMensaje(longitud: number): EstadoLongitudMensaje {
  if (longitud > LIMITE_MENSAJE_CHAT) {
    const sobran = longitud - LIMITE_MENSAJE_CHAT;
    return {
      nivel: "excedido",
      sobran,
      texto: `El mensaje supera ${formato(LIMITE_MENSAJE_CHAT)} caracteres por ${formato(sobran)}; acórtalo o divídelo.`,
    };
  }
  if (longitud >= AVISO_MENSAJE_CHAT) {
    return { nivel: "cerca", texto: `${formato(longitud)} de ${formato(LIMITE_MENSAJE_CHAT)} caracteres.` };
  }
  return { nivel: "ok", texto: null };
}

export interface MensajeContexto {
  role: "user" | "assistant";
  content: string;
}

/**
 * Historial PERSISTIDO → mensajes para el modelo (el mensaje actual NO va aquí: se agrega aparte, después).
 *  1. Solo `user` y `assistant` con texto; el resto se descarta (nunca roles ni formas que no escribió este servidor).
 *  2. El bloque JSON de las respuestas se quita (la persona nunca lo vio; la pantalla manda el texto ya filtrado).
 *  3. Alternancia: dos `user` seguidos = la pregunta anterior quedó sin respuesta (turno interrumpido): se QUITA la huérfana
 *     y se conserva la última; dos `assistant` seguidos (p. ej. el camino de F1 con archivos no guarda la pregunta): se
 *     quita el primero. Si el historial termina en `user`, esa pregunta sin respuesta también se quita (el mensaje actual
 *     la sustituye).
 *  4. Ventana: los últimos VENTANA_MENSAJES mensajes o VENTANA_CARACTERES caracteres, lo que se alcance primero (un mensaje
 *     que solo no cabe, no entra), y siempre empieza en un mensaje de persona (se descarta un `assistant` inicial).
 */
export function prepararHistorialChat(persistido: unknown): MensajeContexto[] {
  const lista = Array.isArray(persistido) ? persistido : [];
  const limpios: MensajeContexto[] = [];
  for (const m of lista) {
    if (m === null || typeof m !== "object") continue;
    const { role, content, adjuntos } = m as { role?: unknown; content?: unknown; adjuntos?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") continue;
    let texto = role === "assistant" ? quitarBloquesJson(content) : content.trim();
    // Corte de adjuntos: el modelo sabe que existieron archivos en ese turno (nombre), NO lo que decían (el texto de los archivos
    // nunca se guarda en el historial). Un envío de solo archivos queda como esa nota y no se descarta.
    if (role === "user") {
      const marcas = leerMarcasAdjuntos(adjuntos);
      if (marcas.length > 0) texto = [texto, notaAdjuntoParaModelo(marcas)].filter(Boolean).join("\n");
    }
    if (texto.length === 0) continue;
    limpios.push({ role, content: texto });
  }
  const alternados: MensajeContexto[] = [];
  for (const m of limpios) {
    const previo = alternados[alternados.length - 1];
    if (previo && previo.role === m.role) alternados.pop();
    alternados.push(m);
  }
  if (alternados.length > 0 && alternados[alternados.length - 1].role === "user") alternados.pop();

  const ventana: MensajeContexto[] = [];
  let caracteres = 0;
  for (let i = alternados.length - 1; i >= 0; i--) {
    const m = alternados[i];
    if (ventana.length >= VENTANA_MENSAJES || caracteres + m.content.length > VENTANA_CARACTERES) break;
    ventana.unshift(m);
    caracteres += m.content.length;
  }
  while (ventana.length > 0 && ventana[0].role !== "user") ventana.shift();
  return ventana;
}

/** Espera un guardado sin colgarse: nunca lanza; devuelve false si falló o tardó más de `ms`. */
export async function esperarGuardado(guardado: Promise<unknown> | undefined, ms: number = ESPERA_GUARDADO_MS): Promise<boolean> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const plazo = new Promise<"plazo">((resolve) => {
    temporizador = setTimeout(() => resolve("plazo"), ms);
  });
  try {
    const r = await Promise.race([Promise.resolve(guardado).then(() => "ok" as const), plazo]);
    return r === "ok";
  } catch {
    return false;
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}
