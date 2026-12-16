// lib/moddulo/textosAutorizacionIA.rondaABCD.test.ts — textos del modal de las dos acciones nuevas (PROVISIONALES).
import { describe, expect, it } from "vitest";
import { MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION, textosModalAutorizacionIA, type AccionAutorizacionIA } from "./textosAutorizacionIA";

const ACCIONES: AccionAutorizacionIA[] = ["contexto_electoral_web", "verificar_territorio_libre", "sugerir_territorio"];

describe("textosModalAutorizacionIA — ronda ABCD", () => {
  it("verificar: nombra el territorio, dice para qué sirve (sin prometer lo que a veces no ocurre), qué se guarda (nada) y el costo", () => {
    const t = textosModalAutorizacionIA("verificar_territorio_libre", { territorio: "Providencia, Chile" });
    expect(t.titulo).toBe("Verificar el territorio con fuentes de la web");
    expect(t.parrafos[0]).toContain("Providencia, Chile");
    const todo = t.parrafos.join(" ");
    expect(t.parrafos).toHaveLength(3);
    expect(todo).toMatch(/si el territorio que escribiste existe y cómo se llama oficialmente/);
    expect(todo).toMatch(/Si lo encuentra, te muestra el nombre con un enlace a la fuente/);
    expect(todo).toMatch(/tú decides si corriges lo que escribiste/);
    expect(todo).not.toMatch(/confirmar su división administrativa/);
    expect(todo).toMatch(/si encuentra una fuente/);
    expect(todo).toMatch(/puedes corregirlo antes de continuar/);
    expect(todo).toMatch(/el nombre exacto/);
    expect(todo).toMatch(/no cambia lo que escribiste ni se guarda en tu proyecto/);
    expect(todo).not.toMatch(/no se reutiliza/);
    expect(todo).not.toMatch(/créditos/);
    expect(todo).toMatch(/Cada verificación tiene un costo/);
    expect(t.confirmar).toBe("Autorizar y verificar");
    expect(t.cancelar).toBe("Cancelar");
  });
  it("sugerir: no busca en la web, usa solo lo escrito, costo pequeño; los avisos del recorte se agregan al final", () => {
    const t = textosModalAutorizacionIA("sugerir_territorio", { avisos: ["La descripción tiene 1300 caracteres: solo se usarán los primeros 1000."] });
    expect(t.titulo).toBe("Sugerir el nivel territorial con IA");
    expect(t.parrafos[0]).toMatch(/No busca en la web y solo usa lo que ya escribiste/);
    expect(t.parrafos[1]).toMatch(/costo pequeño/);
    expect(t.parrafos.at(-1)).toBe("La descripción tiene 1300 caracteres: solo se usarán los primeros 1000.");
    expect(t.confirmar).toBe("Autorizar y sugerir");
    expect(textosModalAutorizacionIA("sugerir_territorio").parrafos).toHaveLength(2);
  });
  it("el contexto electoral conserva sus textos (HV112 sin cambio)", () => {
    const t = textosModalAutorizacionIA("contexto_electoral_web", { territorio: "C4C Prueba Antioquia, Colombia" });
    expect(t.titulo).toBe("Buscar contexto electoral en la web");
    expect(t.parrafos[0]).toContain("C4C Prueba Antioquia, Colombia");
  });
  it("cada acción tiene su mensaje del 409 y nombra el botón que hay que volver a pulsar", () => {
    expect(Object.keys(MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION).sort()).toEqual([...ACCIONES].sort());
    expect(MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION.verificar_territorio_libre).toContain("«Verificar con asistente»");
    expect(MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION.sugerir_territorio).toContain("«Sugerir con IA»");
    for (const a of ACCIONES) expect(MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION[a]).toMatch(/necesita tu autorización/);
  });
});
