// lib/moddulo/documentos/frenoAdmin.test.ts — el procedimiento manual para levantar el freno: ids enmascarados, frase exacta, nada sin confirmación (lógica pura del script).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cargaDeDesbloqueo, confirmacionValida, elegirObjetivo, formatearFilaFreno, fraseDeConfirmacion, mismaHuella, resumirFreno } from "./frenoAdmin";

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
  it("la escritura (`.update(`) es la ÚNICA y va después de la confirmación y de la relectura", () => {
    expect(src.match(/\.update\(/g)).toHaveLength(1);
    const i = src.indexOf(".update(");
    for (const antes of ["confirmacionValida(", "mismaHuella(", "isTTY", "simular"]) expect(src.indexOf(antes), antes).toBeGreaterThan(-1);
    expect(src.indexOf("confirmacionValida(")).toBeLessThan(i);
    expect(src.indexOf("mismaHuella(")).toBeLessThan(i);
  });
  it("no borra documentos ni imprime ids completos", () => {
    expect(src).not.toMatch(/\.delete\(|recursiveDelete/);
    expect(src).not.toMatch(/console\.log\([^)]*\b(plan\.id|d\.id|\.id)\b[^)]*\)/);
  });
});
