// docs-1b-C2 — El ejecutor con «Poner como actual», «Eliminar definitivamente» y «Terminar de eliminar»: textos, caso ambiguo (solo «según la lista», nunca un negativo), códigos del servidor y una recarga por operación.
import { describe, expect, it, vi } from "vitest";
import { respuestaDeEjemplo } from "./__tests__/ejemplos";
import { ejecutarOperacion, type ArgsOperacion } from "./ejecutarOperacion";
import type { AdaptadorOperaciones, PeticionOperacion, RespuestaOperacion } from "./operaciones";
import type { RespuestaLista } from "./tipos";

const NEGATIVO = /no se (aplic|elimin|hizo|guard)|no (quedó|se pudo hacer)|sin cambios|no pasó/i;
const act = (o: Record<string, unknown> = {}) => ({ ...respuestaDeEjemplo().documentos[0], docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf", version: 3, usar: true, versiones: [], ...o });
const L = (c: Partial<RespuestaLista> = {}) => respuestaDeEjemplo({ documentos: [act()], ...c });
const servidor = (codigo: string) => ({ solo_duenio: "Solo la persona dueña del proyecto puede eliminar un documento de forma definitiva.", eliminacion_incompleta: "Empezamos a eliminar el documento, pero no pudimos terminar. Vuelve a intentarlo para completarlo.", se_esta_eliminando: "Este documento se está eliminando." } as Record<string, string>)[codigo] ?? null;
const R = (status: number, cuerpo: unknown): RespuestaOperacion => ({ status, cuerpo });
function correr(resp: RespuestaOperacion | Error, peticion: PeticionOperacion, despues: RespuestaLista | null, extra: Partial<ArgsOperacion> = {}) {
  const recargar = vi.fn(async () => despues);
  const adaptador: AdaptadorOperaciones = { operar: vi.fn(async () => { if (resp instanceof Error) throw resp; return resp; }) };
  return { recargar, adaptador, promesa: ejecutarOperacion({ adaptador, recargar, textoServidor: servidor, docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf", peticion, origen: "fila", ...extra }) };
}

describe("«Poner como actual»", () => {
  const poner: PeticionOperacion = { accion: "poner_vigente" };
  it("éxito: «La versión N de «X» ahora es la actual.»; ya lo era: «…ya era la actual.»; foco al nombre; una recarga", async () => {
    const c = correr(R(200, { ok: true }), poner, L(), { version: 2, origen: "version" });
    expect(await c.promesa).toMatchObject({ nivel: "ok", texto: "La versión 2 de «Informe.pdf» ahora es la actual.", deshacer: null, foco: { tipo: "nombre", clave: "informe.pdf" } });
    expect(c.recargar).toHaveBeenCalledTimes(1);
    expect((await correr(R(200, { ok: true, ya: true }), poner, L(), { version: 2 }).promesa).texto).toBe("La versión 2 de «Informe.pdf» ya era la actual.");
    expect((await correr(R(200, { ok: true }), poner, L()).promesa).texto).toBe("Esta versión de «Informe.pdf» ahora es la actual.");
  });
  it("lista llena (409): el texto del servidor, el foco no se mueve y hay una recarga", async () => {
    const c = correr(R(409, { error: "se_esta_eliminando" }), poner, L(), { version: 2 });
    expect(await c.promesa).toMatchObject({ nivel: "error", texto: "Este documento se está eliminando.", foco: { tipo: "mismo_boton" } });
    expect(c.recargar).toHaveBeenCalledTimes(1);
  });
  it("ambiguo: la lista dice que esa versión es la actual → positivo; si sigue otra → «sigue igual»; nunca un negativo", async () => {
    const actual = L({ documentos: [act({ docId: "d_2", version: 2 })] });
    const otra = L({ documentos: [act({ docId: "d_1", versiones: [{ docId: "d_2", version: 2, fecha: "2026-12-01T00:00:00Z", estado: "anterior", estadoTexto: "Versión anterior" }] })] });
    for (const resp of [R(500, { error: "error_interno" }), R(504, null), R(200, null)]) {
      const ok = await correr(resp, poner, actual, { docId: "d_2", version: 2 }).promesa;
      expect(ok).toMatchObject({ nivel: "ok", texto: "Según la lista, la versión 2 de «Informe.pdf» quedó como la actual." });
      const igual = await correr(resp, poner, otra, { docId: "d_2", version: 2 }).promesa;
      expect(igual).toMatchObject({ nivel: "error", texto: "Según la lista, «Informe.pdf» sigue igual. Si el cambio aún se está guardando, puede aparecer en un momento; revisa la lista." });
      for (const t of [ok.texto, igual.texto]) expect(t).not.toMatch(NEGATIVO);
    }
  });
});

describe("«Eliminar definitivamente» (con diálogo) y «Terminar de eliminar» (sin diálogo)", () => {
  const eliminar: PeticionOperacion = { accion: "eliminar" };
  it("éxito desde la fila: «Eliminamos «X» y todas sus versiones. Solo queda constancia…»; desde una eliminación a medias: «Terminamos de eliminar «X».»; foco al encabezado; una recarga", async () => {
    const c = correr(R(200, { ok: true, versiones: 3 }), eliminar, L({ documentos: [] }));
    expect(await c.promesa).toMatchObject({ nivel: "ok", texto: "Eliminamos «Informe.pdf» y todas sus versiones. Solo queda constancia de que existió: su nombre, sus números de versión y la fecha.", deshacer: null, foco: { tipo: "encabezado" } });
    expect(c.recargar).toHaveBeenCalledTimes(1);
    expect((await correr(R(200, { ok: true, versiones: 1 }), eliminar, L({ documentos: [] }), { origen: "pendiente" }).promesa).texto).toBe("Terminamos de eliminar «Informe.pdf».");
  });
  it("404 «documento no encontrado»: ya no está (no es un fallo: eso era lo que se quería) y se dice sin afirmar quién lo hizo", async () => {
    const c = correr(R(404, { error: "documento_no_encontrado" }), eliminar, L({ documentos: [] }));
    expect(await c.promesa).toMatchObject({ nivel: "ok", texto: "«Informe.pdf» ya no está. Actualizamos la lista.", foco: { tipo: "encabezado" } });
    expect(c.recargar).toHaveBeenCalledTimes(1);
  });
  it("403 `solo_duenio` (la co-consultora NO elimina): el texto propio del servidor, error, una recarga", async () => {
    const c = correr(R(403, { error: "solo_duenio" }), eliminar, L());
    expect(await c.promesa).toMatchObject({ nivel: "error", texto: "Solo la persona dueña del proyecto puede eliminar un documento de forma definitiva.", foco: { tipo: "mismo_boton" } });
    expect(c.recargar).toHaveBeenCalledTimes(1);
  });
  it("500 `eliminacion_incompleta`: el texto del servidor (empezó y no terminó; repetir lo completa), error, una recarga, no es ambiguo", async () => {
    const c = correr(R(500, { error: "eliminacion_incompleta" }), eliminar, L({ documentos: [], eliminacionesPendientes: [{ docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf", segundos: 3 }] }));
    expect(await c.promesa).toMatchObject({ nivel: "error", texto: "Empezamos a eliminar el documento, pero no pudimos terminar. Vuelve a intentarlo para completarlo." });
    expect(c.recargar).toHaveBeenCalledTimes(1);
  });
  it("ambiguo: ya no aparece → «Según la lista, «X» ya no está.»; aparece a medias → «…quedó a medias…»; sigue igual → «sigue igual…»; la recarga falla → «No pudimos confirmar…»", async () => {
    const ausente = L({ documentos: [] });
    const aMedias = L({ documentos: [], eliminacionesPendientes: [{ docId: "d_1", clave: "informe.pdf", nombre: "Informe.pdf", segundos: 4 }] });
    const textos: string[] = [];
    for (const resp of [R(500, { error: "error_interno" }), R(504, null), R(200, null), new TypeError("red")]) {
      const a = await correr(resp, eliminar, ausente).promesa;
      expect(a).toMatchObject({ nivel: "ok", texto: "Según la lista, «Informe.pdf» ya no está.", foco: { tipo: "encabezado" } });
      const m = await correr(resp, eliminar, aMedias).promesa;
      expect(m).toMatchObject({ nivel: "ok", texto: "Según la lista, la eliminación de «Informe.pdf» quedó a medias. En un par de minutos podrás terminarla con «Terminar de eliminar»." });
      const i = await correr(resp, eliminar, L()).promesa;
      expect(i).toMatchObject({ nivel: "error", texto: "Según la lista, «Informe.pdf» sigue igual. Si el cambio aún se está guardando, puede aparecer en un momento; revisa la lista.", foco: { tipo: "mismo_boton" } });
      const n = await correr(resp, eliminar, null).promesa;
      expect(n).toMatchObject({ nivel: "error", texto: "No pudimos confirmar el cambio. Revisa la lista antes de intentarlo de nuevo." });
      textos.push(a.texto, m.texto, i.texto, n.texto);
    }
    for (const t of textos) expect(t, t).not.toMatch(NEGATIVO);
  });
  it("el ambiguo de eliminar decide por el NOMBRE (clave), no por el docId: otra versión del mismo nombre que sigue viva cuenta como «sigue igual»", async () => {
    const otraVersion = L({ documentos: [act({ docId: "d_9" })] });
    expect((await correr(R(500, null), eliminar, otraVersion).promesa).nivel).toBe("error");
  });
});
