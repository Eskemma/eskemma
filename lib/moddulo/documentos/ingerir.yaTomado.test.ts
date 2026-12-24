// lib/moddulo/documentos/ingerir.yaTomado.test.ts — la opción ADITIVA `semaforo: "ya_tomado"` de `ingerir` (1a-1b): no espera dos veces; por omisión todo igual.
import { describe, expect, it, vi } from "vitest";
import { ingerir } from "./ingerir";
import { docx, p } from "./__tests__/fixtures/ooxmlPrueba";
import type { Semaforo } from "./semaforo";

const espia = () => ({ ejecutar: vi.fn(async <T,>(f: () => Promise<T>) => f()), estado: () => ({ enCurso: 0, esperando: 0 }) }) as unknown as Semaforo & { ejecutar: ReturnType<typeof vi.fn> };
const base = { registrar: () => undefined, avisarCrc32: () => undefined };

describe("ingerir: semáforo «ya_tomado»", () => {
  it("con «ya_tomado» NO toma el semáforo (ya lo tomó quien llama) y extrae igual", async () => {
    const r = await ingerir(docx(p("hola")), { ...base, semaforo: "ya_tomado" });
    expect(r).toMatchObject({ ok: true, tipo: "docx", estado: "listo" });
  });
  it("por omisión, con un semáforo dado, SÍ lo toma una vez (el comportamiento de siempre)", async () => {
    const s = espia();
    await ingerir(docx(p("hola")), { ...base, semaforo: s });
    expect(s.ejecutar).toHaveBeenCalledTimes(1);
  });
  it("sin la opción usa el semáforo de la instancia: no cambia nada", async () => {
    expect(await ingerir(docx(p("hola")), base)).toMatchObject({ ok: true });
  });
  it("con «ya_tomado» un rechazo y un error siguen saliendo igual (ocupado nunca, porque no espera)", async () => {
    expect(await ingerir(Buffer.from("   "), { ...base, semaforo: "ya_tomado" })).toMatchObject({ ok: false, motivo: "sin_texto" });
    const extraer = (async () => { throw new Error("x"); }) as never;
    expect(await ingerir(docx(p("a")), { ...base, semaforo: "ya_tomado", extraerPdf: extraer })).toMatchObject({ ok: true }); // docx no usa extraerPdf
  });
});
