// lib/moddulo/documentos/subidas.test.ts
import { describe, expect, it } from "vitest";
import { BARRIDO_MAX_ELEMENTOS, LEASE_REGISTRO_MS, SUBIDAS_PENDIENTES_POR_PERSONA, TOPES_PROYECTO, VIGENCIA_SUBIDA_MS } from "./constantes";
import { decidirSolicitud, esSubidaIdValido, generarSubidaId, nuevaSubida, rutaDefinitiva, rutaSubida, subidaBarrible, subidaVigente, type SubidaPendiente } from "./subidas";
import { puedeSubirDocumentos } from "./permisos";

const AHORA = 1_000_000_000;
const act = (uid: string, expira = AHORA + 60_000, estado: SubidaPendiente["estado"] = "pendiente") => ({ uid, estado, expiraEnMs: expira });
const de = (uid: string, n: number, expira?: number, estado?: SubidaPendiente["estado"]) => Array.from({ length: n }, () => act(uid, expira, estado));

describe("constantes de 1a-1a", () => {
  it("los topes aprobados: 10 por proyecto, 5 por persona, 30 min de vigencia, lease de 3 min mayor que el maxDuration (120 s)", () => {
    expect(TOPES_PROYECTO.subidasPendientes).toBe(10);
    expect(SUBIDAS_PENDIENTES_POR_PERSONA).toBe(5);
    expect(VIGENCIA_SUBIDA_MS).toBe(30 * 60_000);
    expect(LEASE_REGISTRO_MS).toBe(180_000);
    expect(LEASE_REGISTRO_MS).toBeGreaterThan(120_000);
    expect(BARRIDO_MAX_ELEMENTOS).toBe(20);
  });
});

describe("ids y rutas", () => {
  it("el subidaId son 128 bits aleatorios en hexadecimal y no se repite", () => {
    const ids = new Set(Array.from({ length: 200 }, generarSubidaId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(esSubidaIdValido(id)).toBe(true);
  });
  it("esSubidaIdValido rechaza todo lo que no sea 32 hexadecimales en minúscula", () => {
    for (const x of ["", "abc", "A".repeat(32), "g".repeat(32), "a".repeat(31), "a".repeat(33), "../" + "a".repeat(29), 5, null, undefined, {}]) expect(esSubidaIdValido(x)).toBe(false);
    expect(esSubidaIdValido("0123456789abcdef0123456789abcdef")).toBe(true);
  });
  it("la ruta PROVISIONAL es la de las reglas de Storage: moddulo/{uid}/{proyecto}/documentos/subidas/{subidaId}", () => {
    expect(rutaSubida("u1", "p1", "s1")).toBe("moddulo/u1/p1/documentos/subidas/s1");
  });
  it("la ruta DEFINITIVA es única por proyecto: bajo el uid del DUEÑO, nunca el de quien sube", () => {
    expect(rutaDefinitiva("dueno", "p1", "d_abc", "original")).toBe("moddulo/dueno/p1/documentos/d_abc/original");
    expect(rutaDefinitiva("dueno", "p1", "d_abc", "texto.txt")).toBe("moddulo/dueno/p1/documentos/d_abc/texto.txt");
    // No cae en `documentos/subidas/` (la única carpeta con regla de escritura desde el navegador).
    expect(rutaDefinitiva("dueno", "p1", "d_abc", "original").startsWith(rutaSubida("dueno", "p1", "").replace(/\/$/, ""))).toBe(false);
  });
});

describe("nuevaSubida", () => {
  it("nace pendiente, sin lease ni docId, y expira a los 30 minutos", () => {
    expect(nuevaSubida("u", "a.pdf", 10, AHORA)).toEqual({ uid: "u", nombre: "a.pdf", bytesDeclarados: 10, estado: "pendiente", creadaEnMs: AHORA, expiraEnMs: AHORA + VIGENCIA_SUBIDA_MS, leaseHastaMs: null, docId: null });
  });
});

describe("decidirSolicitud", () => {
  it("vacío → ok", () => expect(decidirSolicitud([], "u", AHORA)).toEqual({ ok: true }));
  it("tope por PROYECTO: 9 pasa y 10 rechaza (borde exacto)", () => {
    const nueve = [...de("a", 4), ...de("b", 4), ...de("c", 1)];
    expect(decidirSolicitud(nueve, "d", AHORA)).toEqual({ ok: true });
    expect(decidirSolicitud([...nueve, act("d")], "e", AHORA)).toMatchObject({ ok: false, motivo: "subidas_pendientes" });
  });
  it("tope por PERSONA: 4 pasa y 5 rechaza (borde exacto), sin afectar a otra persona", () => {
    expect(decidirSolicitud(de("a", 4), "a", AHORA)).toEqual({ ok: true });
    expect(decidirSolicitud(de("a", 5), "a", AHORA)).toMatchObject({ ok: false, motivo: "subidas_pendientes_persona" });
    expect(decidirSolicitud(de("a", 5), "b", AHORA)).toEqual({ ok: true });
  });
  it("si se cumplen ambos, manda el del proyecto", () => {
    expect(decidirSolicitud(de("a", 10), "a", AHORA)).toMatchObject({ motivo: "subidas_pendientes" });
  });
  it("las EXPIRADAS no cuentan (ni por proyecto ni por persona), incluso con expiración exactamente ahora", () => {
    expect(decidirSolicitud(de("a", 10, AHORA - 1), "a", AHORA)).toEqual({ ok: true });
    expect(decidirSolicitud(de("a", 10, AHORA), "a", AHORA)).toEqual({ ok: true });
    expect(decidirSolicitud(de("a", 10, AHORA + 1), "a", AHORA)).toMatchObject({ ok: false });
  });
  it("cuentan pendiente y registrando; consumida y rechazada NO", () => {
    expect(decidirSolicitud(de("a", 5, undefined, "registrando"), "a", AHORA)).toMatchObject({ ok: false });
    expect(decidirSolicitud(de("a", 5, undefined, "consumida"), "a", AHORA)).toEqual({ ok: true });
    expect(decidirSolicitud(de("a", 5, undefined, "rechazada"), "a", AHORA)).toEqual({ ok: true });
  });
  it("liberaEnMs es lo que falta para que se libere el lugar más próximo (para Retry-After)", () => {
    const r = decidirSolicitud([...de("a", 4, AHORA + 90_000), act("a", AHORA + 30_000)], "a", AHORA);
    expect(r).toEqual({ ok: false, motivo: "subidas_pendientes_persona", liberaEnMs: 30_000 });
  });
  it("acepta otros topes", () => expect(decidirSolicitud(de("a", 2), "b", AHORA, { proyecto: 2, persona: 9 })).toMatchObject({ motivo: "subidas_pendientes" }));
});

describe("subidaBarrible", () => {
  const s = (estado: SubidaPendiente["estado"], expiraEnMs: number, leaseHastaMs: number | null = null) => ({ estado, expiraEnMs, leaseHastaMs });
  it("una vigente NUNCA se barre", () => {
    for (const e of ["pendiente", "registrando", "consumida", "rechazada"] as const) expect(subidaBarrible(s(e, AHORA + 1), AHORA)).toBe(false);
    expect(subidaVigente({ expiraEnMs: AHORA + 1 }, AHORA)).toBe(true);
  });
  it("una expirada sí, salvo que un registrar tenga lease vigente", () => {
    expect(subidaBarrible(s("pendiente", AHORA - 1), AHORA)).toBe(true);
    expect(subidaBarrible(s("consumida", AHORA - 1), AHORA)).toBe(true);
    expect(subidaBarrible(s("registrando", AHORA - 1, AHORA + 1), AHORA)).toBe(false);
    expect(subidaBarrible(s("registrando", AHORA - 1, AHORA), AHORA)).toBe(true);
    expect(subidaBarrible(s("registrando", AHORA - 1, null), AHORA)).toBe(true);
  });
});

describe("permisos", () => {
  it("dueño y co-consultor suben; analista, cliente y nadie, no", () => {
    expect(puedeSubirDocumentos("owner")).toBe(true);
    expect(puedeSubirDocumentos("co-consultant")).toBe(true);
    for (const r of ["analyst", "client", null, undefined] as const) expect(puedeSubirDocumentos(r as never)).toBe(false);
  });
});
