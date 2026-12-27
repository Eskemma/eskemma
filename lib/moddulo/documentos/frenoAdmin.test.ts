// lib/moddulo/documentos/frenoAdmin.test.ts — el procedimiento manual para levantar el freno: ids enmascarados, frase exacta, nada sin confirmación (lógica pura del script).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { join } from "node:path";
import { cargaDeDesbloqueo, COLECCION_FRENO, confirmacionValida, desbloquearEnTransaccion, elegirObjetivo, formatearFilaFreno, fraseDeConfirmacion, mismaHuella, resumirFreno, type DbTransaccional } from "./frenoAdmin";

const H = 3_600_000;
const T = Date.UTC(2026, 11, 25, 12, 0, 0);
const U1 = "uidsintetico-aaaa-1111";
const U2 = "uidsintetico-bbbb-2222";
const U3 = "uidsintetico-cccc-3333";
const docs = [
  { id: U2, golpes: [T - 3 * H, T - 2 * H, T - H] },
  { id: U1, golpes: [T - 30 * H, T - H] },
  { id: U3, golpes: "dañado" },
];

describe("lista: ordenada por id, con ids ENMASCARADOS y el estado de cada persona", () => {
  const filas = resumirFreno(docs, T);
  it("orden estable por id y posiciones 1..n", () => {
    expect(filas.map((f) => f.n)).toEqual([1, 2, 3]);
    expect(filas.map((f) => f.idEnmascarado)).toEqual(["ui…11", "ui…22", "ui…33"]);
  });
  it("bloqueada solo con 3 golpes vigentes; las marcas de más de 24 h no cuentan; un dato dañado = 0", () => {
    expect(filas.map((f) => [f.golpesVigentes, f.bloqueado])).toEqual([[1, false], [3, true], [0, false]]);
    expect(filas[1].liberaEnHoras).toBe(21);
    expect(filas[0].ultimoGolpeHaceHoras).toBe(1);
    expect(filas[2].ultimoGolpeHaceHoras).toBeNull();
  });
  it("NUNCA aparece un id completo en lo que se imprime", () => {
    const texto = filas.map(formatearFilaFreno).join("\n");
    for (const u of [U1, U2, U3]) expect(texto).not.toContain(u);
    expect(texto).not.toMatch(/uidsintetico/);
    expect(texto).toContain("id=ui…22");
  });
});
describe("a quién se desbloquea", () => {
  it("por posición o por id completo; la frase lleva el id enmascarado", () => {
    expect(elegirObjetivo(docs, { n: 2 })).toEqual({ ok: true, id: U2, idEnmascarado: "ui…22", frase: "DESBLOQUEAR ui…22" });
    expect(elegirObjetivo(docs, { uid: U3 })).toMatchObject({ ok: true, id: U3 });
  });
  it("sin selección, fuera de rango, no entero o id inexistente o parcial → no elige a nadie", () => {
    expect(elegirObjetivo(docs, {})).toEqual({ ok: false, razon: "sin_seleccion" });
    for (const n of [0, 4, -1, 1.5, Number.NaN]) expect(elegirObjetivo(docs, { n }), String(n)).toEqual({ ok: false, razon: "fuera_de_rango" });
    expect(elegirObjetivo(docs, { uid: "uidsintetico" })).toEqual({ ok: false, razon: "no_encontrado" });
    expect(elegirObjetivo(docs, { uid: "ui…22" })).toEqual({ ok: false, razon: "no_encontrado" });
  });
});
describe("confirmación escrita: la frase EXACTA o nada", () => {
  const frase = fraseDeConfirmacion("ui…22");
  it("solo la frase idéntica", () => {
    expect(confirmacionValida(frase, frase)).toBe(true);
    for (const x of ["", "desbloquear ui…22", `${frase} `, ` ${frase}`, "DESBLOQUEAR ui…23", "si", "y", "DESBLOQUEAR"]) expect(confirmacionValida(x, frase), x).toBe(false);
  });
});
describe("qué se escribe", () => {
  it("solo vacía las marcas y deja la hora (el documento no se borra)", () => expect(cargaDeDesbloqueo(T)).toEqual({ golpes: [], desbloqueadoEnMs: T }));
  it("si el documento cambió desde que se listó, la huella no coincide", () => {
    expect(mismaHuella([1, 2], [1, 2])).toBe(true);
    expect(mismaHuella([1, 2], [1, 2, 3])).toBe(false);
    expect(mismaHuella(undefined, null)).toBe(true);
  });
});
describe("el script: solo lista por defecto y no escribe sin confirmación (se vigila leyendo el código)", () => {
  const src = readFileSync(join(__dirname, "../../../scripts/desbloquear-freno-pdf.ts"), "utf8");
  const lib = readFileSync(join(__dirname, "frenoAdmin.ts"), "utf8");
  it("1a-1c-3a: el script NO escribe por su cuenta: la ÚNICA escritura vive en frenoAdmin.ts, dentro de una transacción (`tx.update(`), y el script la llama tras confirmar", () => {
    expect(src).not.toMatch(/\.update\(|\.set\(|\.create\(|\.delete\(|recursiveDelete|batch\(/);
    expect(lib.match(/\.update\(/g)).toHaveLength(1);
    expect(lib).toMatch(/tx\.update\(ref, cargaDeDesbloqueo\(ahoraMs\)\)/);
    expect(lib).toMatch(/db\.runTransaction\(/);
    expect(lib.indexOf("tx.get(ref)")).toBeLessThan(lib.indexOf("tx.update("));
    expect(lib.indexOf("mismaHuella(golpesListados")).toBeLessThan(lib.indexOf("tx.update("));
    const i = src.indexOf("desbloquearEnTransaccion(adminDb");
    for (const antes of ["confirmacionValida(", "isTTY", "simular"]) expect(src.indexOf(antes), antes).toBeGreaterThan(-1);
    expect(src.indexOf("confirmacionValida(")).toBeLessThan(i);
    expect(src.match(/desbloquearEnTransaccion\(/g)).toHaveLength(1);
  });
  it("no borra documentos ni imprime ids completos", () => {
    expect(src).not.toMatch(/\.delete\(|recursiveDelete/);
    expect(src).not.toMatch(/console\.log\([^)]*\b(plan\.id|d\.id|\.id)\b[^)]*\)/);
  });
});

describe("D: el desbloqueo es UNA transacción con la huella dentro (Firestore simulado todo-o-nada)", () => {
  const FRENO = `${COLECCION_FRENO}/u1`;
  const listados = [1000, 2000, 3000];
  it("el documento sigue igual → escribe { golpes: [], desbloqueadoEnMs } y no borra el documento", async () => {
    const db = createMockAdminDb(); db.reset({ [FRENO]: { golpes: listados, otro: "x" } }); db.atomico(true);
    expect(await desbloquearEnTransaccion(db as never, "u1", listados, T)).toBe("desbloqueado");
    expect((db.snapshot() as Record<string, unknown>)[FRENO]).toMatchObject({ golpes: [], desbloqueadoEnMs: T, otro: "x" });
  });
  it("un golpe nuevo llegó ENTRE el listado y la escritura → no escribe nada", async () => {
    const db = createMockAdminDb(); db.reset({ [FRENO]: { golpes: [...listados, 4000] } }); db.atomico(true);
    expect(await desbloquearEnTransaccion(db as never, "u1", listados, T)).toBe("cambio_o_ausente");
    expect((db.snapshot() as Record<string, unknown>)[FRENO]).toEqual({ golpes: [...listados, 4000] });
  });
  it("el documento desapareció → no escribe ni lo crea", async () => {
    const db = createMockAdminDb(); db.reset({}); db.atomico(true);
    expect(await desbloquearEnTransaccion(db as never, "u1", listados, T)).toBe("cambio_o_ausente");
    expect((db.snapshot() as Record<string, unknown>)[FRENO]).toBeUndefined();
  });
  it("lee y compara DENTRO de la transacción: un cambio concurrente hecho antes de que corra el callback se ve", async () => {
    const db = createMockAdminDb(); db.reset({ [FRENO]: { golpes: listados } }); db.atomico(true);
    const orig = db.runTransaction.bind(db) as DbTransaccional["runTransaction"];
    const envuelto = { collection: db.collection.bind(db), runTransaction: (f: never) => { db.seed(FRENO, { golpes: [...listados, 5000] }); return orig(f); } } as never;
    expect(await desbloquearEnTransaccion(envuelto, "u1", listados, T)).toBe("cambio_o_ausente");
  });
  it("una transacción que falla no deja nada a medias", async () => {
    const db = createMockAdminDb(); db.reset({ [FRENO]: { golpes: listados } }); db.atomico(true); db.failUpdateOn(FRENO);
    await expect(desbloquearEnTransaccion(db as never, "u1", listados, T)).rejects.toThrow();
    expect((db.snapshot() as Record<string, unknown>)[FRENO]).toEqual({ golpes: listados });
  });
});
