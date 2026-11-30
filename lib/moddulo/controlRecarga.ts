// lib/moddulo/controlRecarga.ts
// C4c-2b — PURO. Numera las recargas de la página de la Fase 2 tras «Volver a esta versión»: cada aviso inicia una recarga
// nueva y SOLO la última (mientras la página siga montada) puede aplicar su respuesta. Una respuesta que llega tarde —el GET
// del proyecto o el `find-linked-pestel` verificar=1 de una recarga anterior— o después de desmontar se descarta. Mismo
// principio que el número de petición vigente del reductor de «Volver».

export interface ControlRecarga {
  /** Empieza una recarga nueva y devuelve su número (invalida las anteriores). */
  iniciar(): number;
  /** ¿Esta recarga sigue siendo la última y la página sigue montada? */
  esVigente(id: number): boolean;
  /** La página se desmontó: ninguna respuesta pendiente puede aplicarse. */
  invalidar(): void;
}

export function crearControlRecarga(): ControlRecarga {
  let ultima = 0;
  let montada = true;
  return {
    iniciar: () => {
      ultima += 1;
      return ultima;
    },
    esVigente: (id) => montada && id === ultima,
    invalidar: () => {
      montada = false;
    },
  };
}

/** Aviso cuando el «Volver» salió bien pero la pantalla no pudo actualizarse (el análisis del servidor SÍ cambió). */
export const TEXTO_RECARGA_FALLIDA =
  "Se volvió a la versión anterior del análisis, pero no se pudo actualizar esta pantalla. Recarga la página para ver el análisis actual.";
