// C4c-2b — la recarga de la página de F2 tras «Volver»: solo la última puede aplicar; lo tardío y lo posterior al desmontaje se descarta.
import { describe, expect, it } from "vitest";
import { crearControlRecarga, TEXTO_RECARGA_FALLIDA } from "./controlRecarga";

describe("crearControlRecarga", () => {
  it("una sola recarga es vigente hasta que llega otra", () => {
    const c = crearControlRecarga();
    const a = c.iniciar();
    expect(c.esVigente(a)).toBe(true);
  });
  it("dos avisos seguidos: la respuesta de la primera recarga llega tarde y se descarta; solo aplica la segunda", () => {
    const c = crearControlRecarga();
    const aplicadas: number[] = [];
    const a = c.iniciar();
    const b = c.iniciar();
    // la respuesta de B llega primero y la de A después (orden inverso)
    if (c.esVigente(b)) aplicadas.push(b);
    if (c.esVigente(a)) aplicadas.push(a);
    expect(aplicadas).toEqual([b]);
  });
  it("la respuesta de A tampoco aplica si llega ANTES de que B empiece… pero ya no tras iniciar B", () => {
    const c = crearControlRecarga();
    const a = c.iniciar();
    expect(c.esVigente(a)).toBe(true);
    c.iniciar();
    expect(c.esVigente(a)).toBe(false);
  });
  it("tras desmontar, ninguna respuesta pendiente aplica (ni la última)", () => {
    const c = crearControlRecarga();
    const a = c.iniciar();
    c.invalidar();
    expect(c.esVigente(a)).toBe(false);
    expect(c.esVigente(c.iniciar())).toBe(false);
  });
  it("un control nuevo (otra montada) no hereda recargas viejas", () => {
    const viejo = crearControlRecarga();
    const a = viejo.iniciar();
    viejo.invalidar();
    const nuevo = crearControlRecarga();
    expect(viejo.esVigente(a)).toBe(false);
    expect(nuevo.esVigente(nuevo.iniciar())).toBe(true);
  });
  it("simula el efecto completo: el find-linked-pestel de la recarga 1 no pisa el estado de la recarga 2", () => {
    const c = crearControlRecarga();
    let origen: string | null = null;
    const recargar = (nombre: string) => {
      const id = c.iniciar();
      const vigente = () => c.esVigente(id);
      return (cuandoLlega: () => void) => { cuandoLlega(); if (vigente()) origen = nombre; };
    };
    const r1 = recargar("recarga-1");
    const r2 = recargar("recarga-2");
    r2(() => {});
    r1(() => {}); // llega después, ya no es vigente
    expect(origen).toBe("recarga-2");
  });
  it("el aviso de GET fallido es honesto: dice que SÍ se volvió y que la pantalla no se actualizó", () => {
    expect(TEXTO_RECARGA_FALLIDA).toMatch(/Se volvió a la versión anterior/);
    expect(TEXTO_RECARGA_FALLIDA).toMatch(/no se pudo actualizar esta pantalla/);
    expect(TEXTO_RECARGA_FALLIDA).toMatch(/Recarga la página/);
  });
});
