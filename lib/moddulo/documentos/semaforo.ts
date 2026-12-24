// lib/moddulo/documentos/semaforo.ts
// Semáforo de ingestas simultáneas POR INSTANCIA (1a-0b). Una ingesta de PDF llega a ~450 MB de pico y la instancia de Hobby tiene 2 GB: se
// deja pasar `INGESTAS_SIMULTANEAS`, las demás esperan hasta `ESPERA_SEMAFORO_MS` (en orden de llegada) y luego reciben `Ocupado` (la ruta de 1a-1
// lo convierte en 503 con Retry-After). El temporizador se inyecta (las pruebas no esperan). Puro: no toca E/S.
import { ESPERA_SEMAFORO_MS, INGESTAS_SIMULTANEAS } from "./constantes";

export class Ocupado extends Error {
  readonly motivo = "ocupado";
  constructor() {
    super("ocupado");
    this.name = "Ocupado";
  }
}

/** Programa `cb` dentro de `ms` y devuelve cómo cancelarlo. */
export type Programador = (cb: () => void, ms: number) => () => void;
const programadorReal: Programador = (cb, ms) => {
  const t = setTimeout(cb, ms);
  return () => clearTimeout(t);
};

export interface OpcionesSemaforo {
  capacidad?: number;
  esperaMs?: number;
  programar?: Programador;
}
export interface Semaforo {
  /** Ejecuta `fn` cuando haya lugar; el lugar se libera SIEMPRE (también si `fn` lanza). */
  ejecutar<T>(fn: () => Promise<T>): Promise<T>;
  estado(): { enCurso: number; esperando: number };
}

export function crearSemaforo(op: OpcionesSemaforo = {}): Semaforo {
  const capacidad = Math.max(1, op.capacidad ?? INGESTAS_SIMULTANEAS);
  const esperaMs = op.esperaMs ?? ESPERA_SEMAFORO_MS;
  const programar = op.programar ?? programadorReal;
  let enCurso = 0;
  const cola: { entrar: () => void; cancelar: () => void }[] = [];

  const adquirir = (): Promise<void> => {
    if (enCurso < capacidad) {
      enCurso++;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const espera = {
        // El lugar se TRASPASA al que espera (no se libera y se vuelve a tomar): nadie puede colarse en medio.
        entrar: () => {
          espera.cancelar();
          resolve();
        },
        cancelar: programar(() => {
          const i = cola.indexOf(espera);
          if (i >= 0) cola.splice(i, 1);
          reject(new Ocupado());
        }, esperaMs),
      };
      cola.push(espera);
    });
  };
  const liberar = () => {
    const sig = cola.shift();
    if (sig) sig.entrar();
    else enCurso--;
  };

  return {
    async ejecutar<T>(fn: () => Promise<T>): Promise<T> {
      await adquirir();
      try {
        return await fn();
      } finally {
        liberar();
      }
    },
    estado: () => ({ enCurso, esperando: cola.length }),
  };
}

/** El de la instancia (un proceso = un semáforo). */
export const semaforoDeInstancia: Semaforo = crearSemaforo();
