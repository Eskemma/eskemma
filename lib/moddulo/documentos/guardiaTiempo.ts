// lib/moddulo/documentos/guardiaTiempo.ts
// Segunda red de la ingesta: una extracción que pasa de `TIEMPO_EXTRACCION_MAX_MS` se aborta. El reloj se inyecta (las pruebas no esperan). Puro.
import { TIEMPO_EXTRACCION_MAX_MS } from "./constantes";

export class TiempoExcedido extends Error {
  constructor() {
    super("tiempo_excedido");
    this.name = "TiempoExcedido";
  }
}
export interface Guardia {
  /** Lanza `TiempoExcedido` si ya pasó el máximo desde que se creó la guardia. */
  revisar(): void;
}
export function crearGuardia(maxMs: number = TIEMPO_EXTRACCION_MAX_MS, ahora: () => number = () => performance.now()): Guardia {
  const inicio = ahora();
  return {
    revisar() {
      if (ahora() - inicio > maxMs) throw new TiempoExcedido();
    },
  };
}
