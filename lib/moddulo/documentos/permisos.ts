// lib/moddulo/documentos/permisos.ts
// Quién puede subir documentos al proyecto (1a-1a). Una sola función para solicitar-subida y registrar. Puro.
import type { CollaboratorRole } from "@/types/moddulo.types";

/** Dueño y co-consultor suben; analista, cliente y quien no es colaborador NO (reciben el mismo 404 genérico). */
export const puedeSubirDocumentos = (rol: CollaboratorRole | null | undefined): boolean => rol === "owner" || rol === "co-consultant";
