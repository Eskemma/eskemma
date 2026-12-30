// lib/documentos-cliente/ejecutorCola.ts
// docs-1b-B1 (revisión) — El BUCLE de la cola, fuera de React: «siguiente en cola → procesar → recargar la lista → (resolver resultado ambiguo)» hasta que no queda nada, leyendo siempre el
// estado más reciente del almacén. El hook solo lo ARRANCA (con la guarda `corriendo`) cuando se agregan o reintentan archivos: no depende de cuándo vuelve a ejecutarse ningún efecto.
// Un solo archivo activo a la vez; abortar detiene el bucle sin arrancar el siguiente; un archivo quitado de la cola se salta; no llama a ningún modelo.
import type { AlmacenCola } from "./almacenCola";
import { esDescartable, siguienteEnCola, type EventoCola } from "./cola";
import { procesarArchivo, type AdaptadorSubida } from "./procesarSubida";

export interface DepsEjecutor<F extends { name: string; size: number }> {
  almacen: AlmacenCola;
  /** El archivo (objeto File) de ese id, o `undefined` si ya no está. */
  archivo: (id: string) => F | undefined;
  /** Se llama cuando un archivo quedó «listo»: ya no hace falta conservarlo en memoria. */
  soltar: (id: string) => void;
  adaptador: AdaptadorSubida<F>;
  /** Recarga la lista; devuelve el total de documentos guardados, o `null` si no se pudo. */
  recargar: () => Promise<number | null>;
  /** Total que muestra la lista ahora (para el primer archivo). */
  totalInicial: () => number | null;
  signal: () => AbortSignal;
  /** Solo la CLASE del error (nunca nombres ni rutas). */
  alFallar?: (clase: string) => void;
}

export function crearEjecutor<F extends { name: string; size: number }>(deps: DepsEjecutor<F>) {
  let corriendo = false;
  // `undefined` = todavía no hubo ninguna recarga; `null` = la última recarga FALLÓ (total desconocido: nunca se usa uno viejo como base).
  let ultimoTotal: number | null | undefined;
  let tarea: Promise<void> = Promise.resolve();

  async function bucle(): Promise<void> {
    while (!deps.signal().aborted) {
      const sig = siguienteEnCola(deps.almacen.leer());
      if (!sig) return;
      const archivo = deps.archivo(sig.id);
      if (!archivo) {
        deps.almacen.despachar({ t: "quitar", id: sig.id });
        continue;
      }
      // Lo que la lista mostraba ANTES de este archivo: el total devuelto por la última recarga (no el del último render, que puede ir atrasado).
      const antes = ultimoTotal === undefined ? deps.totalInicial() : ultimoTotal;
      let ultimo: EventoCola | null = null;
      const narrar = (e: EventoCola) => {
        ultimo = e;
        deps.almacen.despachar(e);
      };
      narrar({ t: "iniciar", id: sig.id, totalActual: antes });
      await procesarArchivo(sig, archivo, deps.adaptador, narrar, deps.signal());
      if (deps.signal().aborted) return;
      const total = await deps.recargar();
      ultimoTotal = total;
      if (deps.signal().aborted) return;
      const u = ultimo as EventoCola | null;
      // Resultado ambiguo: se habla según lo que la lista muestre (solo si la recarga funcionó y se conocía el total de antes).
      if (u && u.t === "fallo" && u.ambiguo && total !== null && antes !== null) deps.almacen.despachar({ t: "resolver_ambiguo", id: sig.id, aparece: total > antes });
      // «Listo», o un fallo que no se puede reintentar: el archivo ya no hace falta en memoria.
      const final = deps.almacen.leer().items.find((i) => i.id === sig.id);
      if (final && (final.estado === "listo" || esDescartable(final))) deps.soltar(sig.id);
    }
  }

  function arrancar(): void {
    if (corriendo) return;
    corriendo = true;
    tarea = bucle()
      .catch((e: unknown) => deps.alFallar?.((e as { name?: string } | null)?.name ?? "desconocida"))
      .finally(() => {
        corriendo = false;
        // Algo pudo agregarse justo al terminar: si hay trabajo y no se abortó, sigue.
        if (!deps.signal().aborted && siguienteEnCola(deps.almacen.leer())) arrancar();
      });
  }

  return { arrancar, ocioso: () => !corriendo, terminado: () => tarea };
}
