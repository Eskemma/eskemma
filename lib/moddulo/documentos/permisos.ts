// lib/moddulo/documentos/permisos.ts
// Quién puede subir documentos al proyecto (1a-1a). Una sola función para solicitar-subida y registrar. Puro.
import type { CollaboratorRole } from "@/types/moddulo.types";

/** Dueño y co-consultor suben; analista, cliente y quien no es colaborador NO (reciben el mismo 404 genérico). */
/**
 * Rol de `uid` en un proyecto, SOLO de `collaborators[]`: es lo que hacen `getProject` y TODAS las demás rutas de Moddulo (ninguna cae a `userId`; un proyecto sin la
 * lista es inaccesible en todas). `solicitar-subida` y `registrar` usan esta misma función.
 */
export function rolDeColaborador(proyecto: { collaborators?: unknown } | null | undefined, uid: string): CollaboratorRole | undefined {
  const lista = Array.isArray(proyecto?.collaborators) ? (proyecto!.collaborators as { uid?: string; role?: CollaboratorRole }[]) : [];
  return lista.find((c) => c?.uid === uid)?.role;
}

/** Uid del dueño (el que lleva `role: "owner"` en la lista; si la lista no lo trae, `userId`). Los archivos DEFINITIVOS cuelgan de este uid. */
export function duenoDeProyecto(proyecto: { collaborators?: unknown; userId?: unknown } | null | undefined): string | null {
  const lista = Array.isArray(proyecto?.collaborators) ? (proyecto!.collaborators as { uid?: string; role?: string }[]) : [];
  const d = lista.find((c) => c?.role === "owner")?.uid ?? (typeof proyecto?.userId === "string" ? proyecto.userId : undefined);
  return typeof d === "string" && d !== "" ? d : null;
}

export const puedeSubirDocumentos = (rol: CollaboratorRole | null | undefined): boolean => rol === "owner" || rol === "co-consultant";

/** Ver la lista de documentos (1a-2a): dueño, co-consultor y analista; el cliente no. */
export const puedeVerDocumentos = (rol: CollaboratorRole | null | undefined): boolean => rol === "owner" || rol === "co-consultant" || rol === "analyst";
/** Usar/no usar, quitar, restaurar y poner como actual (1a-2a): las mismas personas que pueden subir. */
export const puedeGestionarDocumentos = puedeSubirDocumentos;
