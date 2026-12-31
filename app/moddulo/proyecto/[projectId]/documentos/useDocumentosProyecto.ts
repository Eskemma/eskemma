"use client";

// docs-1b-A — Hook DELGADO de la pantalla de documentos de Moddulo: el adaptador de solo lectura (GET de la lista) + el reductor puro. Sin lógica propia: todo lo decide `lib/documentos-cliente/`.
// Ningún `console.*` escribe nombres ni ids (solo se registra la CLASE del fallo de red).
import { useCallback, useEffect, useReducer, useRef } from "react";
import { ESTADO_INICIAL_DOCUMENTOS, reducirDocumentos } from "@/lib/documentos-cliente/estado";
import { normalizarRespuestaLista, type RespuestaLista } from "@/lib/documentos-cliente/tipos";
import type { RolProyecto } from "@/app/moddulo/components/RolProyectoContext";

export interface AdaptadorLectura {
  listar: (projectId: string) => Promise<{ status: number; cuerpo: unknown }>;
}

/** Adaptador de Moddulo: la única ruta que usa es la de la lista. */
export const adaptadorModdulo: AdaptadorLectura = {
  async listar(projectId) {
    const r = await fetch(`/api/moddulo/projects/${encodeURIComponent(projectId)}/documentos`, { credentials: "include", cache: "no-store" });
    let cuerpo: unknown = null;
    try {
      cuerpo = await r.json();
    } catch {
      cuerpo = null;
    }
    return { status: r.status, cuerpo };
  },
};

export function useDocumentosProyecto(projectId: string, rol: RolProyecto, adaptador: AdaptadorLectura = adaptadorModdulo) {
  const [estado, despachar] = useReducer(reducirDocumentos, ESTADO_INICIAL_DOCUMENTOS);
  const contador = useRef(0);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  /** Recarga la lista y devuelve lo que contestó el servidor ya normalizado (o `null` si no se pudo cargar): la subida usa su total y las operaciones deciden con ella el caso ambiguo (C1). */
  const cargarLista = useCallback((): Promise<RespuestaLista | null> => {
    const n = ++contador.current;
    despachar({ t: "cargar", n });
    return adaptador
      .listar(projectId)
      .then((r) => {
        if (vivo.current) despachar({ t: "respuesta", n, status: r.status, cuerpo: r.cuerpo });
        return r.status === 200 ? normalizarRespuestaLista(r.cuerpo) : null;
      })
      .catch((e: unknown) => {
        console.warn(`[documentos] listar fallo clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
        if (vivo.current) despachar({ t: "fallo_red", n });
        return null;
      });
  }, [adaptador, projectId]);
  /** Igual que `cargarLista`, pero devuelve solo el total de documentos guardados (lo que usa la subida para hablar con verdad de un resultado ambiguo). */
  const cargar = useCallback((): Promise<number | null> => cargarLista().then((l) => l?.resumen.total ?? null), [cargarLista]);

  useEffect(() => {
    // El rol cliente no incluye los documentos: ni se llama a la lista (responde 404 igual que a un ajeno, así que no se podría distinguir). Con el rol aún sin conocer, se espera.
    if (rol === undefined) return;
    if (rol === "client") {
      despachar({ t: "sin_rol_documentos" });
      return;
    }
    void cargar();
  }, [rol, cargar]);

  return {
    estado,
    recargar: cargar,
    recargarLista: cargarLista,
    alternarVersiones: (clave: string) => despachar({ t: "alternar_versiones", clave }),
    alternarQuitados: () => despachar({ t: "alternar_quitados" }),
    alternarInfo: () => despachar({ t: "alternar_info_total" }),
  };
}
