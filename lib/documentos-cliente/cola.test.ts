// docs-1b-B — Reductor de la cola de subida: serial, tope de 10, estados, reintento con la MISMA subida, quitar solo lo no empezado.
import { describe, expect, it } from "vitest";
import { COLA_INICIAL, estaActivo, hayTrabajoPendiente, lugaresLibres, MAX_ARCHIVOS_POR_TANDA, reducirCola, siguienteEnCola, type EstadoCola, type EventoCola } from "./cola";

const aplicar = (eventos: EventoCola[], s: EstadoCola = COLA_INICIAL) => eventos.reduce(reducirCola, s);
const arch = (n: number, desde = 1) => Array.from({ length: n }, (_, i) => ({ id: `a${desde + i}`, nombre: `Doc ${desde + i}.pdf` }));
const item = (s: EstadoCola, id: string) => s.items.find((i) => i.id === id)!;

describe("tanda y tope", () => {
  it("el tope de la tanda es 10", () => expect(MAX_ARCHIVOS_POR_TANDA).toBe(10));
  it("agrega en orden y todos quedan «en cola»", () => {
    const s = aplicar([{ t: "agregar", archivos: arch(3) }]);
    expect(s.items.map((i) => [i.id, i.estado])).toEqual([["a1", "en_cola"], ["a2", "en_cola"], ["a3", "en_cola"]]);
    expect(s.excedidos).toBe(0);
  });
  it("11 archivos: entran 10 y se cuenta 1 excedido (nunca se descarta en silencio)", () => {
    const s = aplicar([{ t: "agregar", archivos: arch(11) }]);
    expect(s.items).toHaveLength(10);
    expect(s.items[9].id).toBe("a10");
    expect(s.excedidos).toBe(1);
  });
  it("con 4 pendientes solo caben 6 más; los terminados no ocupan lugar", () => {
    let s = aplicar([{ t: "agregar", archivos: arch(4) }]);
    expect(lugaresLibres(s)).toBe(6);
    s = aplicar([{ t: "agregar", archivos: arch(8, 5) }], s);
    expect(s.items).toHaveLength(10);
    expect(s.excedidos).toBe(2);
    let t = aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "solicitada", id: "a1", subidaId: "s", ruta: "r" }, { t: "subida_lista", id: "a1" }, { t: "listo", id: "a1", nota: null }]);
    expect(lugaresLibres(t)).toBe(10);
    t = aplicar([{ t: "agregar", archivos: arch(10, 2) }], t);
    expect(t.items).toHaveLength(11);
  });
  it("la siguiente selección reinicia el conteo de excedidos", () => {
    const s = aplicar([{ t: "agregar", archivos: arch(12) }, { t: "agregar", archivos: [] }]);
    expect(s.excedidos).toBe(0);
  });
});

describe("orden serial", () => {
  it("solo arranca el PRIMERO en cola, y ninguno más mientras haya uno en marcha", () => {
    let s = aplicar([{ t: "agregar", archivos: arch(3) }]);
    expect(siguienteEnCola(s)?.id).toBe("a1");
    s = aplicar([{ t: "iniciar", id: "a2", totalActual: 5 }], s);
    expect(item(s, "a2").estado).toBe("en_cola");
    s = aplicar([{ t: "iniciar", id: "a1", totalActual: 5 }], s);
    expect(item(s, "a1").estado).toBe("solicitando");
    expect(siguienteEnCola(s)).toBeNull();
    s = aplicar([{ t: "iniciar", id: "a2", totalActual: 5 }], s);
    expect(item(s, "a2").estado).toBe("en_cola");
  });
  it("al terminar uno (listo o fallo) toca el siguiente, en el orden en que se eligieron", () => {
    let s = aplicar([{ t: "agregar", archivos: arch(3) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo: "vacio", ambiguo: false, reintentable: false }]);
    expect(siguienteEnCola(s)?.id).toBe("a2");
    s = aplicar([{ t: "iniciar", id: "a2", totalActual: 0 }, { t: "solicitada", id: "a2", subidaId: "s", ruta: "r" }, { t: "subida_lista", id: "a2" }, { t: "listo", id: "a2", nota: null }], s);
    expect(siguienteEnCola(s)?.id).toBe("a3");
  });
});

describe("estados por archivo", () => {
  const base = () => aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 7 }]);
  it("solicitando → subiendo (con subida y ruta) → procesando → listo", () => {
    let s = base();
    expect(item(s, "a1")).toMatchObject({ estado: "solicitando", totalAntes: 7 });
    s = aplicar([{ t: "solicitada", id: "a1", subidaId: "s1", ruta: "r1" }], s);
    expect(item(s, "a1")).toMatchObject({ estado: "subiendo", subidaId: "s1", ruta: "r1", progreso: 0 });
    s = aplicar([{ t: "progreso", id: "a1", pct: 40 }], s);
    expect(item(s, "a1").progreso).toBe(40);
    s = aplicar([{ t: "subida_lista", id: "a1" }], s);
    expect(item(s, "a1")).toMatchObject({ estado: "procesando", subido: true, progreso: 100 });
    s = aplicar([{ t: "listo", id: "a1", nota: "escaneo" }], s);
    expect(item(s, "a1")).toMatchObject({ estado: "listo", nota: "escaneo" });
  });
  it("el progreso solo avanza, se acota a 0–100 y solo cuenta mientras se sube", () => {
    let s = aplicar([{ t: "solicitada", id: "a1", subidaId: "s", ruta: "r" }], base());
    s = aplicar([{ t: "progreso", id: "a1", pct: 60 }, { t: "progreso", id: "a1", pct: 30 }], s);
    expect(item(s, "a1").progreso).toBe(60);
    s = aplicar([{ t: "progreso", id: "a1", pct: 250 }], s);
    expect(item(s, "a1").progreso).toBe(100);
    s = aplicar([{ t: "progreso", id: "a1", pct: Number.NaN }], base());
    expect(item(s, "a1").progreso).toBe(0);
  });
  it("un evento fuera de turno no cambia nada (listo sin haber empezado, fallo de un archivo en cola)", () => {
    const s = aplicar([{ t: "agregar", archivos: arch(2) }]);
    expect(aplicar([{ t: "listo", id: "a2", nota: null }], s)).toEqual(s);
    expect(aplicar([{ t: "fallo", id: "a2", codigo: "x", ambiguo: false, reintentable: true }], s)).toEqual(s);
    expect(aplicar([{ t: "progreso", id: "a2", pct: 10 }], s)).toEqual(s);
  });
  it("un fallo guarda el CÓDIGO (el texto lo pone otra capa)", () => {
    const s = aplicar([{ t: "fallo", id: "a1", codigo: "tope_bytes", ambiguo: false, reintentable: false }], base());
    expect(item(s, "a1")).toMatchObject({ estado: "fallo", codigo: "tope_bytes", reintentable: false });
  });
});

describe("reintento con la MISMA subida (H-V197)", () => {
  it("fallo al subir: el reintento vuelve a subir con la misma subida y ruta, sin pedir otra", () => {
    let s = aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "solicitada", id: "a1", subidaId: "s1", ruta: "r1" }, { t: "fallo", id: "a1", codigo: "red_subida", ambiguo: false, reintentable: true }]);
    s = aplicar([{ t: "reintentar", id: "a1" }, { t: "iniciar", id: "a1", totalActual: 0 }], s);
    expect(item(s, "a1")).toMatchObject({ estado: "subiendo", subidaId: "s1", ruta: "r1", progreso: 0 });
  });
  it("fallo al confirmar (el archivo ya llegó): el reintento va directo a confirmar, sin volver a subir", () => {
    let s = aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "solicitada", id: "a1", subidaId: "s1", ruta: "r1" }, { t: "subida_lista", id: "a1" }, { t: "fallo", id: "a1", codigo: "ocupado", ambiguo: false, reintentable: true }]);
    s = aplicar([{ t: "reintentar", id: "a1" }, { t: "iniciar", id: "a1", totalActual: 0 }], s);
    expect(item(s, "a1")).toMatchObject({ estado: "procesando", subidaId: "s1", subido: true });
  });
  it("sin subida pedida, el reintento la pide de nuevo", () => {
    let s = aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo: "red_solicitar", ambiguo: false, reintentable: true }]);
    s = aplicar([{ t: "reintentar", id: "a1" }, { t: "iniciar", id: "a1", totalActual: 0 }], s);
    expect(item(s, "a1")).toMatchObject({ estado: "solicitando", subidaId: null });
  });
  it("una subida vencida se descarta: el reintento pide otra", () => {
    let s = aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "solicitada", id: "a1", subidaId: "s1", ruta: "r1" }, { t: "subida_lista", id: "a1" }, { t: "fallo", id: "a1", codigo: "subida_expirada", ambiguo: false, reintentable: true, descartarSubida: true }]);
    s = aplicar([{ t: "reintentar", id: "a1" }, { t: "iniciar", id: "a1", totalActual: 0 }], s);
    expect(item(s, "a1")).toMatchObject({ estado: "solicitando", subidaId: null, ruta: null, subido: false });
  });
  it("un rechazo del archivo (no reintentable) NO se puede reintentar", () => {
    const s0 = aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo: "formato_no_admitido", ambiguo: false, reintentable: false }]);
    expect(aplicar([{ t: "reintentar", id: "a1" }], s0)).toEqual(s0);
  });
});

describe("resultado ambiguo", () => {
  const ambiguo = () => aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 3 }, { t: "solicitada", id: "a1", subidaId: "s", ruta: "r" }, { t: "subida_lista", id: "a1" }, { t: "fallo", id: "a1", codigo: "ambiguo", ambiguo: true, reintentable: true }]);
  it("si el documento aparece en la lista pasa a «listo» con su nota", () => {
    expect(item(aplicar([{ t: "resolver_ambiguo", id: "a1", aparece: true }], ambiguo()), "a1")).toMatchObject({ estado: "listo", nota: "aparece_en_lista", ambiguo: false });
  });
  it("si no aparece sigue como fallo, sin ambigüedad y se puede reintentar", () => {
    expect(item(aplicar([{ t: "resolver_ambiguo", id: "a1", aparece: false }], ambiguo()), "a1")).toMatchObject({ estado: "fallo", codigo: "no_aparece", ambiguo: false, reintentable: true });
  });
  it("solo se resuelve un fallo ambiguo", () => {
    const s = aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo: "vacio", ambiguo: false, reintentable: false }]);
    expect(aplicar([{ t: "resolver_ambiguo", id: "a1", aparece: true }], s)).toEqual(s);
  });
});

describe("quitar y limpiar", () => {
  it("solo se quita lo que NO empezó; una subida en curso no se cancela (H-V197)", () => {
    let s = aplicar([{ t: "agregar", archivos: arch(3) }, { t: "iniciar", id: "a1", totalActual: 0 }]);
    s = aplicar([{ t: "quitar", id: "a1" }], s);
    expect(item(s, "a1").estado).toBe("solicitando");
    s = aplicar([{ t: "solicitada", id: "a1", subidaId: "s", ruta: "r" }, { t: "quitar", id: "a1" }], s);
    expect(item(s, "a1").estado).toBe("subiendo");
    s = aplicar([{ t: "subida_lista", id: "a1" }, { t: "quitar", id: "a1" }], s);
    expect(item(s, "a1").estado).toBe("procesando");
    s = aplicar([{ t: "quitar", id: "a2" }], s);
    expect(s.items.map((i) => i.id)).toEqual(["a1", "a3"]);
  });
  it("«quitar los terminados» quita los «listo» y los fallos SIN reintento, y NUNCA los que tienen «Reintentar» ni los ambiguos (H-V212)", () => {
    const s = aplicar([
      { t: "agregar", archivos: arch(4) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "solicitada", id: "a1", subidaId: "s", ruta: "r" }, { t: "subida_lista", id: "a1" }, { t: "listo", id: "a1", nota: null },
      { t: "iniciar", id: "a2", totalActual: 0 }, { t: "fallo", id: "a2", codigo: "vacio", ambiguo: false, reintentable: false },
      { t: "iniciar", id: "a3", totalActual: 0 }, { t: "fallo", id: "a3", codigo: "ocupado", ambiguo: false, reintentable: true },
      { t: "iniciar", id: "a4", totalActual: 0 }, { t: "fallo", id: "a4", codigo: "ambiguo", ambiguo: true, reintentable: true },
      { t: "limpiar_terminados" },
    ]);
    expect(s.items.map((i) => i.id)).toEqual(["a3", "a4"]);
  });
  it("«descartar»: solo un fallo SIN reintento; nunca uno con «Reintentar», ambiguo, en cola o en marcha, ni un «listo»", () => {
    let s = aplicar([
      { t: "agregar", archivos: arch(5) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo: "tope_bytes", ambiguo: false, reintentable: false },
      { t: "iniciar", id: "a2", totalActual: 0 }, { t: "fallo", id: "a2", codigo: "ocupado", ambiguo: false, reintentable: true },
      { t: "iniciar", id: "a3", totalActual: 0 }, { t: "fallo", id: "a3", codigo: "ambiguo", ambiguo: true, reintentable: true },
      { t: "iniciar", id: "a4", totalActual: 0 },
    ]);
    for (const id of ["a2", "a3", "a4", "a5"]) expect(aplicar([{ t: "descartar", id }], s), id).toEqual(s);
    // Un ambiguo NUNCA se descarta, aunque (caso defensivo) no estuviera marcado como reintentable.
    const raro = aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo: "ambiguo", ambiguo: true, reintentable: false }]);
    expect(aplicar([{ t: "descartar", id: "a1" }], raro)).toEqual(raro);
    expect(aplicar([{ t: "limpiar_terminados" }], raro)).toEqual({ ...raro, excedidos: 0 });
    s = aplicar([{ t: "descartar", id: "a1" }], s);
    expect(s.items.map((i) => i.id)).toEqual(["a2", "a3", "a4", "a5"]);
    expect(aplicar([{ t: "descartar", id: "inexistente" }], s)).toEqual(s);
  });
});

describe("hay trabajo pendiente (aviso de salida)", () => {
  it("true con algo en cola o en marcha; false con la cola vacía, solo terminados o solo fallos", () => {
    expect(hayTrabajoPendiente(COLA_INICIAL)).toBe(false);
    let s = aplicar([{ t: "agregar", archivos: arch(1) }]);
    expect(hayTrabajoPendiente(s)).toBe(true);
    s = aplicar([{ t: "iniciar", id: "a1", totalActual: 0 }], s);
    expect(hayTrabajoPendiente(s)).toBe(true);
    expect(s.items.every(estaActivo)).toBe(true);
    s = aplicar([{ t: "fallo", id: "a1", codigo: "vacio", ambiguo: false, reintentable: false }], s);
    expect(hayTrabajoPendiente(s)).toBe(false);
  });
  it("un fallo reintentable que vuelve a la cola vuelve a contar como trabajo", () => {
    let s = aplicar([{ t: "agregar", archivos: arch(1) }, { t: "iniciar", id: "a1", totalActual: 0 }, { t: "fallo", id: "a1", codigo: "ocupado", ambiguo: false, reintentable: true }]);
    expect(hayTrabajoPendiente(s)).toBe(false);
    s = aplicar([{ t: "reintentar", id: "a1" }], s);
    expect(hayTrabajoPendiente(s)).toBe(true);
  });
});
