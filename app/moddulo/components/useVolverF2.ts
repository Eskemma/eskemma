"use client";

// C4c-2b — ejecuta la ÚNICA petición pendiente que decide el reductor `estadoVolverF2` (POST /api/moddulo/f2/m1/volver) y
// dispara el efecto de éxito. Paralelo a `useVolver` (F3, H-V100: no se unifica hasta la tercera fase con «volver»).
// Vive en `HistorialFase` (que sigue montado aunque el panel se cierre), así que una escritura en vuelo termina de procesarse
// y avisa a la página aunque el panel ya no esté a la vista.
//
// Aviso a la pantalla de fondo: `avisarProyectoActualizado` se llama UNA sola vez, solo cuando el reductor llega a «éxito»
// (un 200 tras confirmar) y se consume con `efecto_hecho`; nunca tras la pregunta ni tras un error. A diferencia de F3, el
// reductor conserva el efecto pendiente si la persona pulsa «Cerrar» antes de que este efecto corra (carrera corregida en 2b).

import { useCallback, useEffect, useReducer, useRef } from "react";
import { leerRespuestaGuardado } from "@/lib/moddulo/leerRespuestaGuardado";
import { avisarProyectoActualizado } from "@/lib/moddulo/eventosProyecto";
import {
  cuerpoPeticionVolverF2, ESTADO_VOLVER_F2_INICIAL, reducirEstadoVolverF2, type ObjetivoVolverF2,
} from "@/lib/moddulo/versionado/estadoVolverF2";

export function useVolverF2(projectId: string, alExito: () => void) {
  const [estado, dispatch] = useReducer(reducirEstadoVolverF2, ESTADO_VOLVER_F2_INICIAL);
  const claveRef = useRef<string | null>(null);
  const alExitoRef = useRef(alExito);
  alExitoRef.current = alExito;
  const efectoHecho = useRef(0);

  useEffect(() => {
    const p = estado.pendiente;
    if (!p) return;
    const ac = new AbortController();
    void (async () => {
      const { resp, datos } = await leerRespuestaGuardado(() =>
        fetch("/api/moddulo/f2/m1/volver", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cuerpoPeticionVolverF2(projectId, p)),
          signal: ac.signal,
        })
      );
      if (ac.signal.aborted) return;
      dispatch({ tipo: "respuesta", id: p.id, resp, datos });
    })();
    return () => ac.abort();
  }, [estado.pendiente, projectId]);

  useEffect(() => {
    if (estado.efecto !== "avisar_y_recargar" || efectoHecho.current === estado.contador) return;
    efectoHecho.current = estado.contador;
    avisarProyectoActualizado(projectId);
    alExitoRef.current();
    dispatch({ tipo: "efecto_hecho" });
  }, [estado.efecto, estado.contador, projectId]);

  const abrir = useCallback((objetivo: ObjetivoVolverF2, clave: string) => {
    claveRef.current = clave;
    dispatch({ tipo: "abrir", objetivo });
  }, []);
  const casilla = useCallback((marcada: boolean) => dispatch({ tipo: "casilla", marcada }), []);
  const confirmar = useCallback(() => dispatch({ tipo: "confirmar" }), []);
  const cancelar = useCallback(() => dispatch({ tipo: "cancelar" }), []);
  return { estado, claveRef, abrir, casilla, confirmar, cancelar };
}
