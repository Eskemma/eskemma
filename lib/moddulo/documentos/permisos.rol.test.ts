// lib/moddulo/documentos/permisos.rol.test.ts — la función ÚNICA de rol (solicitar-subida y registrar) y el dueño; proyecto sin lista de colaboradores.
import { describe, expect, it } from "vitest";
import { duenoDeProyecto, puedeSubirDocumentos, rolDeColaborador } from "./permisos";

const colabs = [{ uid: "o", role: "owner" }, { uid: "c", role: "co-consultant" }, { uid: "a", role: "analyst" }, { uid: "l", role: "client" }];
describe("rolDeColaborador", () => {
  it("lee el rol de la lista de colaboradores", () => {
    expect(["o", "c", "a", "l", "x"].map((u) => rolDeColaborador({ collaborators: colabs }, u))).toEqual(["owner", "co-consultant", "analyst", "client", undefined]);
  });
  it("SIN lista (proyecto antiguo) nadie tiene rol, ni siquiera `userId`: es lo que hace TODA la app (getProject y las demás rutas)", () => {
    for (const p of [{}, { userId: "o" }, { collaborators: undefined, userId: "o" }, { collaborators: null }, { collaborators: "x" }, null, undefined]) {
      expect(rolDeColaborador(p as never, "o")).toBeUndefined();
      expect(puedeSubirDocumentos(rolDeColaborador(p as never, "o"))).toBe(false);
    }
  });
  it("una lista con elementos raros no revienta", () => expect(rolDeColaborador({ collaborators: [null, 5, {}, { uid: "o", role: "owner" }] }, "o")).toBe("owner"));
});
describe("duenoDeProyecto", () => {
  it("el de rol owner; si la lista no lo trae, `userId`; si nada, null", () => {
    expect(duenoDeProyecto({ collaborators: colabs, userId: "otro" })).toBe("o");
    expect(duenoDeProyecto({ collaborators: [{ uid: "c", role: "co-consultant" }], userId: "u" })).toBe("u");
    for (const p of [{}, { userId: "" }, { userId: 5 }, null, undefined]) expect(duenoDeProyecto(p as never)).toBeNull();
  });
});
