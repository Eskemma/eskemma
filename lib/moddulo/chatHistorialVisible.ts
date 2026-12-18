// lib/moddulo/chatHistorialVisible.ts
// H-V140 — PURE (client-safe). Convierte el historial PERSISTIDO de un chat de Moddulo en los mensajes que la pantalla muestra.
//   · Muestra TODO lo persistido (la ventana de 30 mensajes / 30 000 caracteres solo acota lo que ve el modelo, ver `chatContexto`).
//   · Nunca muestra bloques JSON de datos extraídos (misma función que el servidor y el flujo en vivo).
//   · Omite lo que no se puede pintar con seguridad: sin id de texto, rol desconocido, contenido no textual o vacío tras limpiar.
//   · Ids únicos: se conserva el primero de cada id y se omiten los reservados por la pantalla ("welcome", "streaming").
//     Los mensajes nuevos de la sesión usan `crypto.randomUUID()`, que no colisiona con ids persistidos del mismo origen.

import type { ChatMessage } from "@/types/moddulo.types";
import { quitarBloquesJson } from "@/lib/moddulo/chatContexto";
import { leerMarcasAdjuntos, lineasAdjuntos } from "@/lib/moddulo/adjuntosChat";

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
    const { id, role, content, timestamp, reasoning, adjuntos } = m as Record<string, unknown>;
    if (typeof id !== "string" || id.length === 0) { omitidos.sinId++; continue; }
    if (vistos.has(id)) { omitidos.idRepetido++; continue; }
    if (role !== "user" && role !== "assistant") { omitidos.rol++; continue; }
    if (typeof content !== "string") { omitidos.noTextual++; continue; }
    // Corte de adjuntos: la marca del archivo se ve como en vivo («📎 nombre» bajo el texto) y un envío de solo archivos no se omite.
    const marcas = role === "user" ? leerMarcasAdjuntos(adjuntos) : [];
    const base = role === "assistant" ? quitarBloquesJson(content) : content;
    const texto = [base.trim().length > 0 ? base : "", ...lineasAdjuntos(marcas)].filter((x) => x.length > 0).join("\n");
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

/** Limpia los bloques JSON y pinta las marcas de adjunto de mensajes ya armados (F1/F3 los pasan crudos): idempotente. Omite los mensajes que siguen sin texto (burbujas vacías). */
export function sinBloquesJsonVisibles(mensajes: ChatMessage[]): ChatMessage[] {
  return mensajes
    .map((m) => {
      if (m.role === "assistant") return { ...m, content: quitarBloquesJson(m.content) };
      // F1 y F3 cargan el historial crudo: el mensaje con `adjuntos` pinta «📎 nombre» (y se quita el campo para no repetirlo
      // si el chat se vuelve a montar con estos mismos mensajes).
      const marcas = leerMarcasAdjuntos(m.adjuntos);
      if (marcas.length === 0) return m;
      const { adjuntos: _adjuntos, ...resto } = m;
      void _adjuntos;
      return { ...resto, content: [m.content, ...lineasAdjuntos(marcas)].filter((x) => x.length > 0).join("\n") };
    })
    .filter((m) => m.content.trim().length > 0); // sin texto y sin marcas no hay burbuja (un envio de solo archivos con marcas ya trae «📎 …»)
}
