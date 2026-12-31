// docs-1b-C2 — Base genérica de «Poner como actual», «Eliminar definitivamente» y «Terminar de eliminar»: reductor del diálogo, clasificación de los códigos nuevos, el nombre según la lista y el foco. Puro (sin DOM).
import { describe, expect, it } from "vitest";
import { respuestaDeEjemplo } from "./__tests__/ejemplos";
import { clasificarRespuesta, dondeVaElFoco, ESTADO_OPERACIONES_INICIAL, hayOperacionesEnCurso, nombreEnLista, reducirOperaciones, type EstadoOperaciones, type EventoOperaciones, type ResultadoOperacion } from "./operaciones";

const aplicar = (s: EstadoOperaciones, ...es: EventoOperaciones[]) => es.reduce(reducirOperaciones, s);
const PEDIR: EventoOperaciones = { t: "pedir_eliminar", docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf", versiones: 3 };
const INICIAR: EventoOperaciones = { t: "iniciar", clave: "informe.pdf", docId: "d_1", accion: "eliminar" };
const res = (nivel: "ok" | "error", texto: string): ResultadoOperacion => ({ nivel, texto, deshacer: null, foco: { tipo: "encabezado" } });

describe("el diálogo «Eliminar definitivamente» en el reductor", () => {
  it("pedir lo abre con el nombre y el número de versiones; cancelar lo cierra", () => {
    const abierto = aplicar(ESTADO_OPERACIONES_INICIAL, PEDIR);
    expect(abierto.confirmando).toEqual({ docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf", versiones: 3, error: null });
    expect(aplicar(abierto, { t: "cancelar_eliminar" }).confirmando).toBeNull();
  });
  it("con la petición en vuelo, cancelar NO lo cierra (ni Escape ni Cancelar): el servidor puede seguir y la persona vería un diálogo cerrado sin resultado", () => {
    const enVuelo = aplicar(ESTADO_OPERACIONES_INICIAL, PEDIR, INICIAR);
    expect(aplicar(enVuelo, { t: "cancelar_eliminar" })).toBe(enVuelo);
  });
  it("un nombre con otra operación en curso no abre el diálogo (segunda capa del bloqueo)", () => {
    const s = aplicar(ESTADO_OPERACIONES_INICIAL, { t: "iniciar", clave: "informe.pdf", docId: "d_1", accion: "quitar" });
    expect(aplicar(s, PEDIR)).toBe(s);
  });
  it("éxito: el diálogo se cierra y el aviso va a la región viva; no queda ninguna operación en curso", () => {
    const f = aplicar(ESTADO_OPERACIONES_INICIAL, PEDIR, INICIAR, { t: "terminar", clave: "informe.pdf", resultado: res("ok", "Eliminamos «Informe.pdf»…") });
    expect(f.confirmando).toBeNull();
    expect(f.aviso?.texto).toBe("Eliminamos «Informe.pdf»…");
    expect(f.enCurso).toEqual({});
    expect(f.errores).toEqual({});
  });
  it("error: el diálogo se QUEDA abierto con el error DENTRO (no en la fila, que puede haber desaparecido) y se puede intentar de nuevo; al reintentar el error se limpia", () => {
    const e = aplicar(ESTADO_OPERACIONES_INICIAL, PEDIR, INICIAR, { t: "terminar", clave: "informe.pdf", resultado: res("error", "Empezamos a eliminar…") });
    expect(e.confirmando?.error).toBe("Empezamos a eliminar…");
    expect(e.errores).toEqual({});
    expect(e.aviso).toBeNull();
    expect(aplicar(e, INICIAR).confirmando?.error).toBeNull();
    expect(aplicar(e, { t: "cancelar_eliminar" }).confirmando).toBeNull(); // sin petición en vuelo sí se puede cancelar
  });
  it("«Terminar de eliminar» (sin diálogo): un error va a la fila, como el de cualquier operación", () => {
    const e = aplicar(ESTADO_OPERACIONES_INICIAL, INICIAR, { t: "terminar", clave: "informe.pdf", resultado: res("error", "x") });
    expect(e.errores).toEqual({ "informe.pdf": "x" });
    expect(e.confirmando).toBeNull();
  });
  it("hay operaciones en curso mientras haya algo en el mapa (lo cuenta el diálogo de salida)", () => {
    expect(hayOperacionesEnCurso(ESTADO_OPERACIONES_INICIAL)).toBe(false);
    expect(hayOperacionesEnCurso(aplicar(ESTADO_OPERACIONES_INICIAL, INICIAR))).toBe(true);
    expect(hayOperacionesEnCurso(aplicar(ESTADO_OPERACIONES_INICIAL, INICIAR, { t: "terminar", clave: "informe.pdf", resultado: res("ok", "x") }))).toBe(false);
  });
});

describe("clasificar los códigos nuevos", () => {
  const c = (status: number, cuerpo: unknown) => clasificarRespuesta({ status, cuerpo });
  it("403 `solo_duenio` (la co-consultora NO elimina) y 500 `eliminacion_incompleta` son «no terminó» declarados, con una recarga", () => {
    expect(c(403, { error: "solo_duenio" })).toEqual({ t: "fallo", codigo: "solo_duenio", recargar: true });
    expect(c(500, { error: "eliminacion_incompleta" })).toEqual({ t: "fallo", codigo: "eliminacion_incompleta", recargar: true });
  });
  it("un 500 sin ese código sigue siendo AMBIGUO (el servidor pudo escribir)", () => {
    expect(c(500, { error: "error_interno" })).toEqual({ t: "ambiguo" });
    expect(c(500, null)).toEqual({ t: "ambiguo" });
  });
  it("el 200 de eliminar (sin `ya`) es éxito", () => {
    expect(c(200, { ok: true, versiones: 2, texto: "Eliminamos…" })).toEqual({ t: "exito", ya: false, estado: null });
  });
});

describe("dónde está un NOMBRE según la lista", () => {
  const base = respuestaDeEjemplo();
  const fila = { ...base.documentos[0], clave: "informe.pdf" };
  it("vivo (fila o quitados), a medias (pendientes) o ausente", () => {
    expect(nombreEnLista(respuestaDeEjemplo({ documentos: [fila] }), "informe.pdf")).toBe("vivo");
    expect(nombreEnLista(respuestaDeEjemplo({ documentos: [], quitados: [{ clave: "informe.pdf", nombre: "Informe.pdf", versiones: [] }] }), "informe.pdf")).toBe("vivo");
    expect(nombreEnLista(respuestaDeEjemplo({ documentos: [], eliminacionesPendientes: [{ docId: "d_p", clave: "informe.pdf", nombre: "Informe.pdf", segundos: 5 }] }), "informe.pdf")).toBe("a_medias");
    expect(nombreEnLista(respuestaDeEjemplo({ documentos: [] }), "informe.pdf")).toBe("ausente");
  });
  it("otro nombre no cuenta", () => {
    expect(nombreEnLista(respuestaDeEjemplo({ documentos: [fila] }), "otro.pdf")).toBe("ausente");
  });
});

describe("foco de las operaciones nuevas", () => {
  it("poner como actual: al nombre de la fila (misma clave estable); si falla se queda en el botón", () => {
    expect(dondeVaElFoco({ accion: "poner_vigente", exito: true, origen: "version", clave: "informe.pdf" })).toEqual({ tipo: "nombre", clave: "informe.pdf" });
    expect(dondeVaElFoco({ accion: "poner_vigente", exito: false, origen: "version", clave: "informe.pdf" })).toEqual({ tipo: "mismo_boton" });
  });
  it("eliminar y «terminar de eliminar»: al encabezado de la lista (el botón que lo abrió ya no existe); si falla, el foco no se mueve (el diálogo sigue abierto)", () => {
    for (const origen of ["fila", "quitados", "pendiente"] as const) {
      expect(dondeVaElFoco({ accion: "eliminar", exito: true, origen, clave: "k" })).toEqual({ tipo: "encabezado" });
      expect(dondeVaElFoco({ accion: "eliminar", exito: false, origen, clave: "k" })).toEqual({ tipo: "mismo_boton" });
    }
  });
});
