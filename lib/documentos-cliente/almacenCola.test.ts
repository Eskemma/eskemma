// docs-1b-B1 (revisión) — El almacén síncrono: lo que se despacha se ve en el acto, avisa a quien se suscribe solo si algo cambió y deja de avisar al desuscribirse.
import { describe, expect, it, vi } from "vitest";
import { crearAlmacenCola } from "./almacenCola";

describe("almacén de la cola", () => {
  it("el estado se actualiza SÍNCRONAMENTE con el reductor real", () => {
    const a = crearAlmacenCola();
    a.despachar({ t: "agregar", archivos: [{ id: "x", nombre: "X" }] });
    expect(a.leer().items.map((i) => i.id)).toEqual(["x"]);
  });
  it("avisa a los suscritos con cada cambio y deja de avisar al desuscribirse", () => {
    const a = crearAlmacenCola();
    const o = vi.fn();
    const baja = a.suscribir(o);
    a.despachar({ t: "agregar", archivos: [{ id: "x", nombre: "X" }] });
    expect(o).toHaveBeenCalledTimes(1);
    baja();
    a.despachar({ t: "quitar", id: "x" });
    expect(o).toHaveBeenCalledTimes(1);
  });
});
