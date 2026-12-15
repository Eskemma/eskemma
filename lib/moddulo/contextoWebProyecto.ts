// lib/moddulo/contextoWebProyecto.ts
// H-V112 — SERVER ONLY. What the web-context route needs of the project, with its own name: `getProjectParaPrellenado`
// belongs to the contract of Paso 4b (portability of the territory). The route needs exactly:
//   - the person collaborates (the same 404 for missing, foreign or in the trash);
//   - `type` and `territorio`;
//   - NO write (no `lastAccessedAt`: the cache is read on every visit to F2).
// `contextoWebProyecto.test.ts` pins those four points against the real function, so a change in 4b breaks it here.

import { getProjectParaPrellenado } from "./project";
import type { ModduloProject } from "@/types/moddulo.types";

export async function leerProyectoParaContextoWeb(
  projectId: string,
  uid: string
): Promise<{ type: ModduloProject["type"]; territorio: ModduloProject["territorio"] | null } | null> {
  const p = await getProjectParaPrellenado(projectId, uid);
  return p ? { type: p.type, territorio: p.territorio ?? null } : null;
}
