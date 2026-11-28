import { describe, expect, it } from "vitest";
import { copiaMotoresRestaurable, estadoF2Motores } from "@/lib/moddulo/versionado/artefactosF2";
import { decidirContenido, estimarBytes } from "@/lib/versionado/tamano";
import { LIMITE_CONTENIDO_BYTES } from "@/lib/versionado/tipos";
import { borradorCabeEnCopia, bytesJsonUtf8, contenidoCabeEnCopia } from "./borradorCopia";

const relleno = (n: number) => "a".repeat(n);

describe("bytesJsonUtf8 mide igual que `estimarBytes` del servidor (sin Buffer)", () => {
  const muestras: unknown[] = [null, undefined, 0, "", "hola", "ñandú — «x»", { a: "ñ".repeat(100), b: ["🙂", 1, null] }, [], { x: { y: { z: "é" } } }];
  for (const m of muestras) it(`igual para ${JSON.stringify(m)?.slice(0, 40)}`, () => expect(bytesJsonUtf8(m)).toBe(estimarBytes(m)));
  it("igual con texto multibyte grande", () => {
    const v = { draftDVS: { pip: "ó".repeat(5000), emoji: "🙂".repeat(1000) } };
    expect(bytesJsonUtf8(v)).toBe(estimarBytes(v));
    expect(bytesJsonUtf8(v)).toBeGreaterThan(JSON.stringify(v).length); // hay multibyte de verdad
  });
});

describe("contenidoCabeEnCopia: el borde exacto de LIMITE_CONTENIDO_BYTES", () => {
  const hastaBytes = (total: number) => {
    const base = bytesJsonUtf8({ d: "" }); // {"d":""}
    return { d: relleno(total - base) };
  };
  it("justo en el límite SÍ cabe; un byte más NO", () => {
    expect(bytesJsonUtf8(hastaBytes(LIMITE_CONTENIDO_BYTES))).toBe(LIMITE_CONTENIDO_BYTES);
    expect(contenidoCabeEnCopia(hastaBytes(LIMITE_CONTENIDO_BYTES))).toBe(true);
    expect(contenidoCabeEnCopia(hastaBytes(LIMITE_CONTENIDO_BYTES + 1))).toBe(false);
  });
  it("coincide con la decisión del núcleo (`decidirContenido(estimarBytes)`) en el borde y fuera", () => {
    for (const total of [10, LIMITE_CONTENIDO_BYTES - 1, LIMITE_CONTENIDO_BYTES, LIMITE_CONTENIDO_BYTES + 1, 950_000]) {
      const c = hastaBytes(total);
      expect(contenidoCabeEnCopia(c)).toBe(decidirContenido(estimarBytes(c)).guardarContenido);
    }
  });
});

describe("borradorCabeEnCopia: la copia de un borrador", () => {
  it("un borrador de ≈28 KB cabe", () => {
    expect(borradorCabeEnCopia({ draftDVS: { m5: relleno(28_000) }, motorAprobaciones: {}, m1Huella: null })).toBe(true);
  });
  it("un borrador de más de 900 000 bytes NO cabe (la frase «se guardará una copia» sería falsa)", () => {
    expect(borradorCabeEnCopia({ draftDVS: { m5: relleno(950_000) }, motorAprobaciones: {}, m1Huella: null })).toBe(false);
  });
  it("sin borrador (null, arreglo, texto) no hay copia", () => {
    for (const d of [null, undefined, [], "x", 3]) expect(borradorCabeEnCopia({ draftDVS: d })).toBe(false);
  });
  it("es la MISMA decisión que usa el servidor (`copiaMotoresRestaurable(estadoF2Motores(...))`)", () => {
    for (const n of [28_000, 899_000, 950_000]) {
      const exp = { draftDVS: { m5: relleno(n) }, motorAprobaciones: { M2: true } } as never;
      const estado = estadoF2Motores(exp)!;
      expect(copiaMotoresRestaurable(estado)).toBe(borradorCabeEnCopia(estado.contenido as never));
    }
  });
});
