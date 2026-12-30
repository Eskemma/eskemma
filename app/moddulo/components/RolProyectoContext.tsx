"use client";

// docs-1b-A — El rol de la persona EN ESTE proyecto, leído UNA vez en el layout (de `project.collaborators`, que el layout ya recibe) y compartido con las páginas hijas.
// `undefined` = todavía cargando; `null` = no se pudo determinar (el servidor sigue decidiendo); si no, el rol.
import { createContext, useContext } from "react";
import type { CollaboratorRole } from "@/types/moddulo.types";

export type RolProyecto = CollaboratorRole | null | undefined;
const Contexto = createContext<RolProyecto>(undefined);
export const RolProyectoProvider = Contexto.Provider;
export const useRolProyecto = (): RolProyecto => useContext(Contexto);

/** Ruta de la pantalla ANTERIOR dentro del proyecto (la comparte el layout; `null` = se entró directo o no hay). La usa «Volver» de documentos (docs-1b-B2). */
const ContextoRuta = createContext<string | null>(null);
export const RutaAnteriorProvider = ContextoRuta.Provider;
export const useRutaAnterior = (): string | null => useContext(ContextoRuta);

/**
 * Rol que comparte el layout. `undefined` (= ESPERAR) mientras no haya colaboradores O la sesión no haya cargado a la persona: sin uid, `rolEnColaboradores` daría `null`
 * («no se pudo determinar») y la lista se pediría antes de tiempo (parpadeo de «Ya no tienes acceso a este proyecto»; corrección heredada de A).
 */
export function calcularRolProyecto(colaboradores: unknown, uid: string | undefined): RolProyecto {
  if (colaboradores === undefined || !uid) return undefined;
  return rolEnColaboradores(colaboradores, uid);
}

/** Rol de `uid` en una lista de colaboradores (misma lectura que hace el servidor, solo de `collaborators`). */
export function rolEnColaboradores(colaboradores: unknown, uid: string | undefined): CollaboratorRole | null {
  if (!uid || !Array.isArray(colaboradores)) return null;
  const c = (colaboradores as Array<{ uid?: unknown; role?: unknown } | null>).find((x) => x?.uid === uid);
  const rol = c?.role;
  return rol === "owner" || rol === "co-consultant" || rol === "analyst" || rol === "client" ? rol : null;
}
