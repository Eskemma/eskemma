// lib/documentos-cliente/almacenCola.ts
// docs-1b-B1 (revisión) — Almacén SÍNCRONO de la cola: guarda el estado y aplica el MISMO reductor (`reducirCola`) en el acto. Así el ejecutor lee siempre lo más reciente
// (un `useReducer` de React no lo permite: su estado solo se ve en el siguiente render). Sin React: el hook lo conecta con `useSyncExternalStore`.
import { COLA_INICIAL, reducirCola, type EstadoCola, type EventoCola } from "./cola";

export interface AlmacenCola {
  leer: () => EstadoCola;
  despachar: (e: EventoCola) => void;
  suscribir: (oyente: () => void) => () => void;
}

export function crearAlmacenCola(inicial: EstadoCola = COLA_INICIAL): AlmacenCola {
  let estado = inicial;
  const oyentes = new Set<() => void>();
  return {
    leer: () => estado,
    despachar(e) {
      const nuevo = reducirCola(estado, e);
      if (nuevo === estado) return;
      estado = nuevo;
      oyentes.forEach((o) => o());
    },
    suscribir(o) {
      oyentes.add(o);
      return () => {
        oyentes.delete(o);
      };
    },
  };
}
