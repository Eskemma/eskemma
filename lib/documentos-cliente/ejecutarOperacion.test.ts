// docs-1b-C1 — El ejecutor de UNA operación: textos de cada resultado, caso ambiguo (solo «según la lista», nunca un negativo), tiempo máximo de espera, recargas y foco. Adaptador y lista simulados.
import { describe, expect, it, vi } from "vitest";
import { respuestaDeEjemplo } from "./__tests__/ejemplos";
import { ejecutarOperacion, type ArgsOperacion } from "./ejecutarOperacion";
import { TIEMPO_MAX_OPERACION_MS, type AdaptadorOperaciones, type PeticionOperacion, type RespuestaOperacion } from "./operaciones";
import { TEXTOS_OPERACIONES as T } from "./textosOperaciones";
import type { RespuestaLista } from "./tipos";

const NEGATIVO = /no se (aplic|elimin|hizo|guard)|no (quedó|se pudo hacer)|sin cambios|no pasó/i;
const ver = (docId: string, estado: "anterior" | "quitado", version = 1) => ({ docId, version, fecha: "2026-12-01T00:00:00Z", estado, estadoTexto: estado === "quitado" ? "Quitado" : "Versión anterior" });
const act = (o: Record<string, unknown> = {}) => ({ ...respuestaDeEjemplo().documentos[0], docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf", usar: true, versiones: [], ...o });
const L = (c: Partial<RespuestaLista> = {}) => respuestaDeEjemplo({ documentos: [act()], ...c });
const servidor = (codigo: string) => ({ lista_llena: "La lista ya tiene 40 documentos.", solo_vigente: "Solo la versión actual…", se_esta_eliminando: "Este documento se está eliminando.", restaurado_anterior: "Restauramos esta versión…" } as Record<string, string>)[codigo] ?? null;

function correr(resp: RespuestaOperacion | Error, peticion: PeticionOperacion, listaDespues: RespuestaLista | null, extra: Partial<ArgsOperacion> = {}) {
  const recargar = vi.fn(async () => listaDespues);
  const adaptador: AdaptadorOperaciones = { operar: vi.fn(async () => { if (resp instanceof Error) throw resp; return resp; }) };
  const alRevisar = vi.fn();
  return { recargar, adaptador, alRevisar, promesa: ejecutarOperacion({ adaptador, recargar, textoServidor: servidor, docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf", peticion, origen: "fila", alRevisar, ...extra }) };
}
const R = (status: number, cuerpo: unknown): RespuestaOperacion => ({ status, cuerpo });

describe("éxito (el servidor lo confirmó): una recarga y el texto aprobado", () => {
  it("usar sí / usar no / ya", async () => {
    let c = correr(R(200, { ok: true }), { accion: "usar", usar: true }, L());
    expect(await c.promesa).toMatchObject({ nivel: "ok", texto: "Marcamos «Informe.pdf» para usar.", deshacer: null, foco: { tipo: "mismo_boton" } });
    expect(c.recargar).toHaveBeenCalledTimes(1);
    c = correr(R(200, { ok: true }), { accion: "usar", usar: false }, L());
    expect((await c.promesa).texto).toBe("Marcamos «Informe.pdf» como «no usar». Se queda en la lista.");
    c = correr(R(200, { ok: true, ya: true }), { accion: "usar", usar: false }, L());
    expect((await c.promesa).texto).toBe("«Informe.pdf» ya estaba marcado como «no usar».");
  });
  it("quitar: texto, «Deshacer» y foco al «Deshacer»; con el total al 90 % o más se agrega la frase de H-V191; si ya estaba quitado no hay «Deshacer»", async () => {
    const r = await correr(R(200, { ok: true }), { accion: "quitar" }, L()).promesa;
    expect(r).toMatchObject({ nivel: "ok", texto: "Quitamos «Informe.pdf» de la lista. Sigue guardado y puedes restaurarlo desde «Quitados».", deshacer: { docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf" }, foco: { tipo: "deshacer" } });
    const lleno = await correr(R(200, { ok: true }), { accion: "quitar" }, L({ resumen: { visibles: 1, total: 108 } })).promesa;
    expect(lleno.texto).toMatch(/Ojo: quitar no libera espacio en el total de documentos\.$/);
    const ya = await correr(R(200, { ok: true, ya: true }), { accion: "quitar" }, L()).promesa;
    expect(ya).toMatchObject({ texto: "«Informe.pdf» ya estaba quitado.", deshacer: null });
  });
  it("restaurar: como actual; como anterior usa el texto PROPIO con el nombre (A4; nombra «Poner como actual»); ya estaba", async () => {
    expect((await correr(R(200, { ok: true, estado: "vigente" }), { accion: "restaurar" }, L(), { origen: "quitados" }).promesa)).toMatchObject({ texto: "Restauramos «Informe.pdf».", foco: { tipo: "nombre", clave: "informe.pdf" } });
    expect((await correr(R(200, { ok: true, estado: "anterior" }), { accion: "restaurar" }, L()).promesa).texto).toBe("Restauramos esta versión de «Informe.pdf», pero ya hay una más reciente como actual. Si quieres que esta sea la actual, usa «Poner como actual».");
    expect((await correr(R(200, { ok: true, ya: true }), { accion: "restaurar" }, L()).promesa).texto).toBe("«Informe.pdf» ya estaba en la lista.");
  });
});

describe("fallos que el servidor declara (no son ambiguos)", () => {
  it("cada código dice su texto, el foco no se mueve y NO hay «Deshacer»", async () => {
    const casos: Array<[RespuestaOperacion, string, number]> = [
      [R(401, { error: "No autorizado" }), "Tu sesión expiró. Vuelve a iniciar sesión.", 0],
      [R(403, { error: "No autorizado" }), "No tienes permiso para hacer este cambio.", 1],
      [R(404, { error: "Proyecto no encontrado" }), "Ya no tienes acceso a este proyecto.", 1],
      [R(404, { error: "documento_no_encontrado" }), "No pudimos confirmar el cambio. Revisa la lista antes de intentarlo de nuevo. Actualizamos la lista.", 1],
      [R(409, { error: "lista_llena" }), "La lista ya tiene 40 documentos.", 1],
      [R(409, { error: "se_esta_eliminando" }), "Este documento se está eliminando.", 1],
    ];
    for (const [resp, texto, recargas] of casos) {
      const c = correr(resp, { accion: "restaurar" }, L());
      const r = await c.promesa;
      expect(r, texto).toMatchObject({ nivel: "error", deshacer: null, foco: { tipo: "mismo_boton" } });
      expect(c.recargar, texto).toHaveBeenCalledTimes(recargas);
      expect(r.texto, texto).toBe(texto);
    }
  });
});

describe("caso AMBIGUO: solo lo que la lista confirma; ninguna frase afirma un negativo", () => {
  const ambiguas: RespuestaOperacion[] = [R(500, { error: "error_interno" }), R(504, null), R(200, null)];
  const casos: Array<{ nombre: string; peticion: PeticionOperacion; confirma: RespuestaLista; igual: RespuestaLista; textoOk: string }> = [
    { nombre: "usar sí", peticion: { accion: "usar", usar: true }, confirma: L(), igual: L({ documentos: [act({ usar: false })] }), textoOk: "Según la lista, «Informe.pdf» quedó marcado para usar." },
    { nombre: "usar no", peticion: { accion: "usar", usar: false }, confirma: L({ documentos: [act({ usar: false })] }), igual: L(), textoOk: "Según la lista, «Informe.pdf» quedó marcado como «no usar»." },
    { nombre: "quitar", peticion: { accion: "quitar" }, confirma: L({ documentos: [], quitados: [{ clave: "informe.pdf", nombre: "Informe.pdf", versiones: [ver("d_1", "quitado")] }] }), igual: L(), textoOk: "Según la lista, «Informe.pdf» quedó quitado. Sigue guardado y puedes restaurarlo desde «Quitados»." },
    { nombre: "restaurar", peticion: { accion: "restaurar" }, confirma: L(), igual: L({ documentos: [], quitados: [{ clave: "informe.pdf", nombre: "Informe.pdf", versiones: [ver("d_1", "quitado")] }] }), textoOk: "Según la lista, «Informe.pdf» quedó en la lista." },
  ];
  const IGUAL = "Según la lista, «Informe.pdf» sigue igual. Si el cambio aún se está guardando, puede aparecer en un momento; revisa la lista.";
  for (const k of casos) {
    it(`${k.nombre}: la lista confirma → positivo; la lista sigue igual → «sigue igual…»`, async () => {
      for (const resp of ambiguas) {
        const c = correr(resp, k.peticion, k.confirma);
        const r = await c.promesa;
        expect(r, `${resp.status}`).toMatchObject({ nivel: "ok", texto: k.textoOk });
        expect(c.alRevisar).toHaveBeenCalledWith("Revisando cómo quedó «Informe.pdf»…");
        expect(c.recargar).toHaveBeenCalledTimes(1);
        const n = await correr(resp, k.peticion, k.igual).promesa;
        expect(n).toMatchObject({ nivel: "error", texto: IGUAL, deshacer: null, foco: { tipo: "mismo_boton" } });
      }
    });
  }
  it("quitar confirmado por la lista ofrece «Deshacer»; el que «sigue igual» no", async () => {
    expect((await correr(R(500, null), { accion: "quitar" }, casos[2].confirma).promesa).deshacer).toMatchObject({ docId: "d_1" });
    expect((await correr(R(500, null), { accion: "quitar" }, casos[2].igual).promesa).deshacer).toBeNull();
  });
  it("la versión ya no aparece / la recarga también falla: no se afirma nada más", async () => {
    expect(await correr(R(500, null), { accion: "quitar" }, L({ documentos: [] })).promesa).toMatchObject({ nivel: "error", texto: "Según la lista, «Informe.pdf» ya no aparece. Revisa la lista." });
    expect(await correr(R(500, null), { accion: "quitar" }, null).promesa).toMatchObject({ nivel: "error", texto: "No pudimos confirmar el cambio. Revisa la lista antes de intentarlo de nuevo." });
  });
  it("NINGÚN texto de la tabla afirma un negativo («no se aplicó», «no se eliminó»…)", async () => {
    const textos: string[] = [];
    for (const k of casos) for (const lst of [k.confirma, k.igual, null, L({ documentos: [] })]) textos.push((await correr(R(500, null), k.peticion, lst).promesa).texto);
    for (const t of textos) expect(t, t).not.toMatch(NEGATIVO);
    expect(new Set(textos).size).toBeGreaterThan(5);
  });
  it("un fallo de red (el adaptador lanza) también es ambiguo", async () => {
    expect((await correr(new TypeError("red"), { accion: "quitar" }, casos[2].confirma).promesa).nivel).toBe("ok");
  });
});

describe("tiempo máximo de espera (AbortController)", () => {
  it("el tope por omisión es 30 s", () => expect(TIEMPO_MAX_OPERACION_MS).toBe(30_000));
  it("al vencer se ABORTA la espera del cliente (no se llama a nada en el servidor) y la operación se trata como AMBIGUA", async () => {
    let dispara: () => void = () => undefined;
    let abortada = false;
    const control = new AbortController();
    const adaptador: AdaptadorOperaciones = {
      operar: (_d, _p, senal) => new Promise((_ok, no) => senal.addEventListener("abort", () => { abortada = true; no(new DOMException("abortado", "AbortError")); }, { once: true })),
    };
    const recargar = vi.fn(async () => L());
    const p = ejecutarOperacion({ adaptador, recargar, textoServidor: servidor, docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf", peticion: { accion: "usar", usar: true }, origen: "fila", crearControlador: () => control, programar: (f, ms) => { expect(ms).toBe(30_000); dispara = f; return 7; }, cancelar: vi.fn() });
    dispara();
    const r = await p;
    expect(abortada).toBe(true);
    expect(control.signal.aborted).toBe(true);
    expect(r).toMatchObject({ nivel: "ok", texto: "Según la lista, «Informe.pdf» quedó marcado para usar." });
  });
  it("el temporizador se cancela cuando la respuesta llega a tiempo", async () => {
    const cancelar = vi.fn();
    const c = correr(R(200, { ok: true }), { accion: "usar", usar: true }, L(), { programar: () => 9, cancelar });
    await c.promesa;
    expect(cancelar).toHaveBeenCalledWith(9);
  });
});

describe("recargas", () => {
  it("a lo más UNA por operación, también en los fallos; ninguna tras un 401", async () => {
    for (const [resp, n] of [[R(200, { ok: true }), 1], [R(409, { error: "lista_llena" }), 1], [R(500, null), 1], [R(401, null), 0], [R(400, { error: "solicitud_invalida" }), 0]] as Array<[RespuestaOperacion, number]>) {
      const c = correr(resp, { accion: "quitar" }, L());
      await c.promesa;
      expect(c.recargar, `${resp.status}`).toHaveBeenCalledTimes(n);
    }
  });
  it("el nombre que se muestra es el recortado que llega (nunca el completo)", async () => {
    const r = await correr(R(200, { ok: true }), { accion: "usar", usar: true }, L(), { nombre: "Corto.pdf" }).promesa;
    expect(r.texto).toContain("«Corto.pdf»");
    expect(T.usarSi("X")).toBe("Marcamos «X» para usar.");
  });
});
