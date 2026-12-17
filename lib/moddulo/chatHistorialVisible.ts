// lib/moddulo/chatHistorialVisible.ts
// H-V140 — PURE (client-safe). Convierte el historial PERSISTIDO de un chat de Moddulo en los mensajes que la pantalla muestra.
//   · Muestra TODO lo persistido (la ventana de 30 mensajes / 30 000 caracteres solo acota lo que ve el modelo, ver `chatContexto`).
//   · Nunca muestra bloques JSON de datos extraídos (misma función que el servidor y el flujo en vivo).
//   · Omite lo que no se puede pintar con seguridad: sin id de texto, rol desconocido, contenido no textual o vacío tras limpiar.
//   · Ids únicos: se conserva el primero de cada id y se omiten los reservados por la pantalla ("welcome", "streaming").
//     Los mensajes nuevos de la sesión usan `crypto.randomUUID()`, que no colisiona con ids persistidos del mismo origen.

import type { ChatMessage } from "@/types/moddulo.types";
import { quitarBloquesJson } from "@/lib/moddulo/chatContexto";

export const IDS_RESERVADOS_CHAT = ["welcome", "streaming"] as const;

export interface OmitidosHistorial {
  noObjeto: number;
  sinId: number;
  /** id repetido o reservado («welcome», «streaming»). */
  idRepetido: number;
  rol: number;
  noTextual: number;
  /** vacío (o solo bloque JSON) tras limpiar. */
  vacio: number;
}

export interface AnalisisHistorial {
  visibles: ChatMessage[];
  omitidos: OmitidosHistorial;
}

/** Una sola lógica para la pantalla y para la medición (`--medir` de la siembra): devuelve lo visible y cuántos se omiten por causa. */
export function analizarHistorialVisible(persistido: unknown): AnalisisHistorial {
  const lista = Array.isArray(persistido) ? persistido : [];
  const vistos = new Set<string>(IDS_RESERVADOS_CHAT);
  const visibles: ChatMessage[] = [];
  const omitidos: OmitidosHistorial = { noObjeto: 0, sinId: 0, idRepetido: 0, rol: 0, noTextual: 0, vacio: 0 };
  for (const m of lista) {
    if (m === null || typeof m !== "object") { omitidos.noObjeto++; continue; }
    const { id, role, content, timestamp, reasoning } = m as Record<string, unknown>;
    if (typeof id !== "string" || id.length === 0) { omitidos.sinId++; continue; }
    if (vistos.has(id)) { omitidos.idRepetido++; continue; }
    if (role !== "user" && role !== "assistant") { omitidos.rol++; continue; }
    if (typeof content !== "string") { omitidos.noTextual++; continue; }
    const texto = role === "assistant" ? quitarBloquesJson(content) : content;
    if (texto.trim().length === 0) { omitidos.vacio++; continue; }
    vistos.add(id);
    visibles.push({
      id,
      role,
      content: texto,
      timestamp: typeof timestamp === "string" ? timestamp : "",
      ...(role === "assistant" && typeof reasoning === "string" && reasoning ? { reasoning } : {}),
    });
  }
  return { visibles, omitidos };
}

export function mensajesVisiblesDelHistorial(persistido: unknown): ChatMessage[] {
  return analizarHistorialVisible(persistido).visibles;
}

/** Limpia los bloques JSON de mensajes ya armados (F1/F3 los pasan crudos): idempotente. Omite los mensajes sin texto (burbujas vacías). */
export function sinBloquesJsonVisibles(mensajes: ChatMessage[]): ChatMessage[] {
  return mensajes
    .map((m) => (m.role === "assistant" ? { ...m, content: quitarBloquesJson(m.content) } : m))
    .filter((m) => m.content.trim().length > 0); // sin texto no hay burbuja (un envío de solo archivos se guarda con texto vacío)
}
