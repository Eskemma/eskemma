// docs-1b-B — Modelo de vista de la subida: permisos, cupo, estados por archivo y textos. Más las dos correcciones heredadas de A (rol que espera la sesión; aviso de cupo por permiso).
import { describe, expect, it } from "vitest";
import { textoServidor } from "@/app/moddulo/proyecto/[projectId]/documentos/textoServidor";
import { calcularRolProyecto } from "@/app/moddulo/components/RolProyectoContext";
import { ANALISTA, COCONSULTOR, DUENA, respuestaDeEjemplo } from "./__tests__/ejemplos";
import { COLA_INICIAL, reducirCola, type EventoCola } from "./cola";
import { ESTADO_INICIAL_DOCUMENTOS, reducirDocumentos } from "./estado";
import { TEXTOS_PANTALLA as T } from "./textos";
import { TEXTOS_SUBIDA as S } from "./textosSubida";
import { vistaDeLista } from "./vista";
import { vistaDeSubida } from "./vistaSubida";

const colaCon = (eventos: EventoCola[]) => eventos.reduce(reducirCola, COLA_INICIAL);
const v = (lista: ReturnType<typeof respuestaDeEjemplo> | null, eventos: EventoCola[] = []) => vistaDeSubida(lista, colaCon(eventos), textoServidor, "PDF, Word");
const lleno = (c: Partial<ReturnType<typeof respuestaDeEjemplo>>) => respuestaDeEjemplo({ permisos: DUENA, ...c });

describe("permisos: el control solo aparece con permiso de subir", () => {
  it("dueña y co-consultor lo ven; analista y sin datos no", () => {
    expect(v(respuestaDeEjemplo({ permisos: DUENA })).visible).toBe(true);
    expect(v(respuestaDeEjemplo({ permisos: COCONSULTOR })).visible).toBe(true);
    expect(v(respuestaDeEjemplo({ permisos: ANALISTA })).visible).toBe(false);
    expect(v(null).visible).toBe(false);
  });
  it("un servidor anterior (sin campo de permisos) se trata como «solo ver»: sin control", () => {
    const sinPermisos = { ...respuestaDeEjemplo(), permisos: { subir: false, gestionar: false, eliminar: false } };
    expect(v(sinPermisos).visible).toBe(false);
  });
});

describe("cupo: el servidor acepta una versión NUEVA con la lista llena, y solo rechaza con el TOTAL lleno", () => {
  it("lista llena (40 de 40): el botón SIGUE ACTIVO y se avisa que un documento con otro nombre se rechazará", () => {
    const r = lleno({ resumen: { visibles: 40, total: 60 } });
    expect(v(r)).toMatchObject({ desactivado: false, motivoDesactivado: null, avisoCupo: S.listaLlenaSubida(40) });
    expect(S.listaLlenaSubida(40)).toMatch(/versión nueva/);
  });
  it("total lleno (120): ahí toda subida suma, así que se desactiva con su texto propio (y sin el aviso de lista llena)", () => {
    expect(v(lleno({ resumen: { visibles: 10, total: 120 } }))).toMatchObject({ desactivado: true, motivoDesactivado: S.totalLleno(120), avisoCupo: null });
    expect(v(lleno({ resumen: { visibles: 40, total: 120 } }))).toMatchObject({ desactivado: true, motivoDesactivado: S.totalLleno(120), avisoCupo: null });
  });
  it("con cupo: activo, sin motivo y sin aviso; 39 de 40 y 119 de 120 todavía dejan subir", () => {
    expect(v(lleno({ resumen: { visibles: 39, total: 119 } }))).toMatchObject({ desactivado: false, motivoDesactivado: null, avisoCupo: null });
  });
  it("los textos de cupo no prometen lectura", () => {
    expect(S.listaLlenaSubida(40)).not.toMatch(/an[aá]lisis|chat/i);
  });
});

describe("estados por archivo", () => {
  const e1: EventoCola[] = [{ t: "agregar", archivos: [{ id: "a1", nombre: "Uno.pdf" }, { id: "a2", nombre: "Dos.pdf" }] }];
  it("en cola: se puede quitar; sin barra", () => {
    const i = v(lleno({}), e1).items[0];
    expect(i).toMatchObject({ estado: "en_cola", estadoTexto: S.enCola, puedeQuitar: true, progreso: null, puedeReintentar: false });
  });
  it("subiendo: barra con porcentaje; el texto de estado NO lleva porcentaje (va a la región aria-live) y no se puede quitar", () => {
    const i = v(lleno({}), [...e1, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "solicitada", id: "a1", subidaId: "s", ruta: "r" }, { t: "progreso", id: "a1", pct: 42 }]).items[0];
    expect(i).toMatchObject({ estado: "subiendo", progreso: 42, puedeQuitar: false });
    expect(i.estadoTexto).toBe(S.subiendo);
    expect(i.estadoTexto).not.toMatch(/\d/);
    expect(i.etiquetaProgreso).toContain("Uno.pdf");
  });
  it("procesando y listo con los textos pedidos; listo solo tras la confirmación", () => {
    const base: EventoCola[] = [...e1, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "solicitada", id: "a1", subidaId: "s", ruta: "r" }, { t: "subida_lista", id: "a1" }];
    expect(v(lleno({}), base).items[0]).toMatchObject({ estado: "procesando", estadoTexto: S.procesando });
    expect(v(lleno({}), [...base, { t: "listo", id: "a1", nota: null }]).items[0]).toMatchObject({ estado: "listo", estadoTexto: S.listo });
    expect(v(lleno({}), [...base, { t: "listo", id: "a1", nota: "escaneo" }]).items[0].estadoTexto).toMatch(/escaneo/);
  });
  it("fallo: texto por código, con reintento solo si procede", () => {
    const f = (codigo: string, reintentable: boolean): EventoCola[] => [...e1, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo, ambiguo: false, reintentable }];
    const a = v(lleno({}), f("formato_no_admitido", false)).items[0];
    expect(a).toMatchObject({ esError: true, puedeReintentar: false });
    expect(a.estadoTexto).toMatch(/PDF/);
    expect(v(lleno({}), f("ocupado", true)).items[0]).toMatchObject({ puedeReintentar: true });
    expect(v(lleno({}), f("codigo_raro", false)).items[0].estadoTexto).toBe(S.genericoFallo);
  });
  it("«Descartar» solo en un fallo SIN reintento (nunca en uno con «Reintentar»); «Quitar los terminados» aparece cuando hay «listo» o algo descartable", () => {
    const f = (codigo: string, reintentable: boolean): EventoCola[] => [...e1, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo, ambiguo: false, reintentable }];
    const sin = v(lleno({}), f("tope_bytes", false));
    expect(sin.items[0]).toMatchObject({ puedeDescartar: true, puedeReintentar: false });
    expect(sin.hayTerminados).toBe(true);
    const con = v(lleno({}), f("ocupado", true));
    expect(con.items[0]).toMatchObject({ puedeDescartar: false, puedeReintentar: true });
    expect(con.hayTerminados).toBe(false);
    const enCola = v(lleno({}), e1);
    expect(enCola.items.every((i) => !i.puedeDescartar)).toBe(true);
    expect(enCola.hayTerminados).toBe(false);
  });
  it("un fallo AMBIGUO se dice como tal (no «no se pudo subir»)", () => {
    const i = v(lleno({}), [...e1, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo: "ambiguo", ambiguo: true, reintentable: true }]).items[0];
    expect(i.estadoTexto).toMatch(/no confirmó el resultado/);
    expect(i.estadoTexto).not.toMatch(/no se pudo subir|listo/i);
  });
  it("la vista NUNCA expone rutas, ids de subida ni códigos", () => {
    const vista = v(lleno({}), [...e1, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "solicitada", id: "a1", subidaId: "SUBIDA-SECRETA", ruta: "moddulo/uid/p/documentos/subidas/SUBIDA-SECRETA" }]);
    expect(JSON.stringify(vista)).not.toMatch(/SUBIDA-SECRETA|moddulo\/|documentos\/subidas/);
  });
  it("durante una RECARGA de la lista el recuadro de subida y la lista siguen a la vista (los datos previos se conservan)", () => {
    const listo = reducirDocumentos(reducirDocumentos(ESTADO_INICIAL_DOCUMENTOS, { t: "cargar", n: 1 }), { t: "respuesta", n: 1, status: 200, cuerpo: lleno({ resumen: { visibles: 3, total: 4 } }) });
    const recargando = reducirDocumentos(listo, { t: "cargar", n: 2 });
    expect(recargando.recargando).toBe(true);
    expect(recargando.datos).toBe(listo.datos);
    expect(vistaDeSubida(recargando.datos, COLA_INICIAL, textoServidor, "PDF").visible).toBe(true);
    const lista = vistaDeLista(recargando);
    expect(lista.tipo).toBe("lista");
    expect(lista.tipo === "lista" && lista.recargando).toBe(true);
  });
  it("«hay trabajo» y «hay terminados»; excedidos con su aviso", () => {
    expect(v(lleno({}), e1).trabajando).toBe(true);
    expect(v(lleno({})).trabajando).toBe(false);
    const grande = v(lleno({}), [{ t: "agregar", archivos: Array.from({ length: 11 }, (_, i) => ({ id: `x${i}`, nombre: `n${i}` })) }]);
    expect(grande.avisoExcedidos).toBe(S.excedidos(10, 1));
    expect(grande.items).toHaveLength(10);
  });
});

describe("corrección heredada (b): el aviso de cupo «quita alguno» solo para quien puede quitar", () => {
  const estado = (permisos: typeof DUENA) => ({ ...ESTADO_INICIAL_DOCUMENTOS, fase: "listo" as const, datos: respuestaDeEjemplo({ permisos, resumen: { visibles: 40, total: 50 } }) });
  const aviso = (permisos: typeof DUENA) => {
    const vista = vistaDeLista(estado(permisos));
    return vista.tipo === "lista" ? vista.avisosCupo.find((a) => a.clave === "lista_llena")!.texto : "";
  };
  it("dueña y co-consultor: el texto de siempre", () => {
    expect(aviso(DUENA)).toBe(T.listaLlena(40));
    expect(aviso(COCONSULTOR)).toBe(T.listaLlena(40));
  });
  it("analista: solo dice que está llena (40 de 40), sin pedir que quite nada", () => {
    expect(aviso(ANALISTA)).toBe(T.listaLlenaNeutra(40));
    expect(aviso(ANALISTA)).toMatch(/40 de 40/);
    expect(aviso(ANALISTA)).not.toMatch(/quita/i);
  });
});

describe("corrección heredada (a): el rol espera a la sesión (undefined, no null)", () => {
  const col = [{ uid: "u1", role: "owner" }];
  it("sin colaboradores o sin uid → undefined (esperar); no null", () => {
    expect(calcularRolProyecto(undefined, "u1")).toBeUndefined();
    expect(calcularRolProyecto(col, undefined)).toBeUndefined();
    expect(calcularRolProyecto(col, "")).toBeUndefined();
  });
  it("con ambos: el rol; una persona que no está → null (el servidor sigue decidiendo)", () => {
    expect(calcularRolProyecto(col, "u1")).toBe("owner");
    expect(calcularRolProyecto(col, "otra")).toBeNull();
  });
});
