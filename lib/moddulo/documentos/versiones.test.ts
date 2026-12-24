// lib/moddulo/documentos/versiones.test.ts
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { TOPES_PROYECTO } from "./constantes";
import { decidirVersion, docIdDeHuella, huellaDeBytes, type DocumentoExistente } from "./versiones";

const doc = (i: number, nombreClave = `n${i}`, estado: DocumentoExistente["estado"] = "vigente", version = 1): DocumentoExistente => ({ docId: `d_${i}`, nombreClave, estado, version });
const lista = (n: number, estado: DocumentoExistente["estado"] = "vigente") => Array.from({ length: n }, (_, i) => doc(i, `n${i}`, estado));

describe("docId y huella", () => {
  it("la huella es el sha-256 completo de los bytes y el docId «d_» + 24 hexadecimales", () => {
    const b = Buffer.from("hola");
    expect(huellaDeBytes(b)).toBe(createHash("sha256").update(b).digest("hex"));
    expect(docIdDeHuella(huellaDeBytes(b))).toMatch(/^d_[0-9a-f]{24}$/);
    expect(docIdDeHuella(huellaDeBytes(b))).toBe("d_" + huellaDeBytes(b).slice(0, 24));
  });
  it("el mismo contenido da el mismo docId y otro contenido da otro", () => {
    expect(docIdDeHuella(huellaDeBytes(Buffer.from("a")))).toBe(docIdDeHuella(huellaDeBytes(Buffer.from("a"))));
    expect(docIdDeHuella(huellaDeBytes(Buffer.from("a")))).not.toBe(docIdDeHuella(huellaDeBytes(Buffer.from("b"))));
  });
});

describe("decidirVersion", () => {
  it("proyecto vacío → nuevo", () => expect(decidirVersion([], { docId: "d_x", nombreClave: "a" })).toEqual({ decision: "nuevo" }));
  it("misma huella → duplicado, con el docId y el estado que ya tiene (también si estaba quitado o era una versión anterior)", () => {
    for (const estado of ["vigente", "anterior", "quitado"] as const) {
      expect(decidirVersion([doc(1, "a", estado)], { docId: "d_1", nombreClave: "otro nombre" })).toEqual({ decision: "duplicado", docId: "d_1", estado });
    }
  });
  it("el duplicado gana aunque el proyecto esté en los topes (no se agrega nada)", () => {
    const lleno = lista(TOPES_PROYECTO.total);
    expect(decidirVersion(lleno, { docId: "d_3", nombreClave: "x" })).toMatchObject({ decision: "duplicado", docId: "d_3" });
  });
  it("mismo nombre-clave y otro contenido → versión nueva = la mayor + 1", () => {
    const ex = [doc(1, "informe", "anterior", 1), doc(2, "informe", "vigente", 2)];
    expect(decidirVersion(ex, { docId: "d_9", nombreClave: "informe" })).toEqual({ decision: "version_nueva", version: 3 });
  });
  it("una versión nueva NO suma a las visibles: con 40 visibles, subir otra versión de uno existente se permite", () => {
    expect(decidirVersion(lista(TOPES_PROYECTO.visibles), { docId: "d_999", nombreClave: "n7" })).toEqual({ decision: "version_nueva", version: 2 });
  });
  it("el número de versión es la mayor + 1 aunque falten números (una versión se eliminó): [2, 3] → 4, no 3", () => {
    const ex = [doc(1, "informe", "anterior", 2), doc(2, "informe", "vigente", 3)];
    expect(decidirVersion(ex, { docId: "d_9", nombreClave: "informe" })).toEqual({ decision: "version_nueva", version: 4 });
  });
  it("las versiones ANTERIORES no cuentan como visibles (solo las vigentes)", () => {
    const ex = [...lista(TOPES_PROYECTO.visibles - 1), ...Array.from({ length: 6 }, (_, i) => doc(500 + i, `viejo${i}`, "anterior"))];
    expect(decidirVersion(ex, { docId: "d_x", nombreClave: "nuevo" })).toEqual({ decision: "nuevo" });
  });
  it("tope de visibles: 39 pasa y 40 rechaza (borde exacto)", () => {
    expect(decidirVersion(lista(TOPES_PROYECTO.visibles - 1), { docId: "d_x", nombreClave: "nuevo" })).toEqual({ decision: "nuevo" });
    expect(decidirVersion(lista(TOPES_PROYECTO.visibles), { docId: "d_x", nombreClave: "nuevo" })).toEqual({ decision: "rechazo", motivo: "tope_visibles" });
  });
  it("los quitados y las versiones anteriores NO cuentan como visibles", () => {
    const ex = [...lista(TOPES_PROYECTO.visibles - 1), ...lista(30, "quitado").map((d, i) => ({ ...d, docId: `q${i}`, nombreClave: `q${i}` }))];
    expect(decidirVersion(ex, { docId: "d_x", nombreClave: "nuevo" })).toEqual({ decision: "nuevo" });
  });
  it("tope de versiones por nombre: 9 pasa y 10 rechaza (borde exacto)", () => {
    const con = (n: number) => Array.from({ length: n }, (_, i) => doc(i, "informe", i === n - 1 ? "vigente" : "anterior", i + 1));
    expect(decidirVersion(con(TOPES_PROYECTO.versionesPorNombre - 1), { docId: "d_x", nombreClave: "informe" })).toMatchObject({ decision: "version_nueva", version: 10 });
    expect(decidirVersion(con(TOPES_PROYECTO.versionesPorNombre), { docId: "d_x", nombreClave: "informe" })).toEqual({ decision: "rechazo", motivo: "tope_versiones" });
  });
  it("tope total: 119 pasa y 120 rechaza, aunque casi todos estén quitados (cuenta TODO)", () => {
    const ex = (n: number) => Array.from({ length: n }, (_, i) => doc(i, `q${i}`, "quitado"));
    expect(decidirVersion(ex(TOPES_PROYECTO.total - 1), { docId: "d_x", nombreClave: "nuevo" })).toEqual({ decision: "nuevo" });
    expect(decidirVersion(ex(TOPES_PROYECTO.total), { docId: "d_x", nombreClave: "nuevo" })).toEqual({ decision: "rechazo", motivo: "tope_total" });
  });
  it("tope total gana sobre el de versiones y sobre el de visibles", () => {
    expect(decidirVersion(lista(TOPES_PROYECTO.total), { docId: "d_x", nombreClave: "n1" })).toEqual({ decision: "rechazo", motivo: "tope_total" });
  });
  it("si todas las versiones de un nombre están quitadas, la nueva vuelve a ser visible y respeta el tope de visibles", () => {
    const quitada = doc(900, "viejo", "quitado", 1);
    expect(decidirVersion([...lista(TOPES_PROYECTO.visibles), quitada], { docId: "d_x", nombreClave: "viejo" })).toEqual({ decision: "rechazo", motivo: "tope_visibles" });
    expect(decidirVersion([...lista(TOPES_PROYECTO.visibles - 1), quitada], { docId: "d_x", nombreClave: "viejo" })).toEqual({ decision: "version_nueva", version: 2 });
  });
  it("acepta otros topes", () => {
    expect(decidirVersion(lista(2), { docId: "d_x", nombreClave: "z" }, { ...TOPES_PROYECTO, visibles: 2 })).toEqual({ decision: "rechazo", motivo: "tope_visibles" });
  });
});
