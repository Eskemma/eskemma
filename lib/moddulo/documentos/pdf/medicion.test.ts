// lib/moddulo/documentos/pdf/medicion.test.ts
import { describe, expect, it } from "vitest";
import { PDF_HIJO_MARGEN_MB, PDF_HIJO_RSS_MAX_MB, PDF_HIJO_RSS_PISO_MB } from "../constantes";
import { leerLimiteCgroupBytes, limiteDeCgroup, medirRssMb, resolverTopeMemoriaMb, rssDePs, rssDeProcStatus } from "./medicion";

const GB = 1024 ** 3;
// Las constantes REALES (antes un piso local de 700 que ya no era el vigente: tras medir el hijo en S, el piso es 400).
const cfg = { maximoMb: PDF_HIJO_RSS_MAX_MB, pisoMb: PDF_HIJO_RSS_PISO_MB, margenMb: PDF_HIJO_MARGEN_MB };

describe("memoria del hijo", () => {
  it("Linux: VmRSS de /proc/<pid>/status", async () => {
    expect(rssDeProcStatus("Name:\tnode\nVmRSS:\t  614400 kB\nThreads:\t4\n")).toBe(600);
    expect(rssDeProcStatus("Name:\tnode\n")).toBeNull();
    const pedidos: string[] = [];
    const v = await medirRssMb(4321, { plataforma: "linux", leerArchivo: async (r) => (pedidos.push(r), "VmRSS: 1024 kB") });
    expect(v).toBe(1);
    expect(pedidos).toEqual(["/proc/4321/status"]);
  });
  it("macOS: ps -o rss= -p <pid>", async () => {
    expect(rssDePs("  204800\n")).toBe(200);
    expect(rssDePs("no es un número")).toBeNull();
    const llamadas: [string, string[]][] = [];
    const v = await medirRssMb(77, { plataforma: "darwin", ejecutar: async (c, a) => (llamadas.push([c, a]), "2048\n") });
    expect(v).toBe(2);
    expect(llamadas).toEqual([["ps", ["-o", "rss=", "-p", "77"]]]);
  });
  it("otra plataforma, pid inválido o cualquier fallo → null (el ejecutor falla CERRADO)", async () => {
    expect(await medirRssMb(1, { plataforma: "win32" })).toBeNull();
    for (const pid of [undefined, 0, -3, 1.5, Number.NaN]) expect(await medirRssMb(pid as number, { plataforma: "linux", leerArchivo: async () => "VmRSS: 1 kB" })).toBeNull();
    expect(await medirRssMb(9, { plataforma: "linux", leerArchivo: async () => Promise.reject(new Error("ESRCH")) })).toBeNull();
    expect(await medirRssMb(9, { plataforma: "darwin", ejecutar: async () => Promise.reject(new Error("x")) })).toBeNull();
  });
});

describe("cgroup", () => {
  it("«max» y los números gigantes significan sin límite", () => {
    expect(limiteDeCgroup("max\n")).toBeUndefined();
    expect(limiteDeCgroup("9223372036854771712\n")).toBeUndefined();
    expect(limiteDeCgroup("")).toBeUndefined();
    expect(limiteDeCgroup("0")).toBeUndefined();
    expect(limiteDeCgroup("2147483648\n")).toBe(2 * GB);
  });
  it("prueba v2 y luego v1; sin ninguno → undefined", async () => {
    const vistos: string[] = [];
    expect(await leerLimiteCgroupBytes(async (r) => (vistos.push(r), "max"))).toBeUndefined();
    expect(vistos).toEqual(["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]);
    expect(await leerLimiteCgroupBytes(async (r) => (r.endsWith("memory.max") ? "max" : String(2 * GB)))).toBe(2 * GB);
    expect(await leerLimiteCgroupBytes(async () => Promise.reject(new Error("ENOENT")))).toBeUndefined();
  });
});

describe("tope de memoria DINÁMICO = min(máximo, límite − padre − margen)", () => {
  const f = (o: { c?: number; g?: number; t?: number; padre: number }) => ({ constrainedBytes: () => o.c, cgroupBytes: () => o.g, totalBytes: () => o.t, rssPadreMb: () => o.padre });
  it("con memoria de sobra manda el MÁXIMO", async () => {
    expect(await resolverTopeMemoriaMb(cfg, f({ c: 8 * GB, padre: 400 }))).toEqual({ topeMb: 900, origen: "maximo", viable: true });
  });
  it("una función de 2 GB con el padre en 400 MB: min(900, 2048−400−150=1498) = 900", async () => {
    expect((await resolverTopeMemoriaMb(cfg, f({ c: 2 * GB, padre: 400 }))).topeMb).toBe(900);
  });
  it("un límite más estricto manda: 1,2 GB con el padre en 300 → 750 (origen constrained)", async () => {
    expect(await resolverTopeMemoriaMb(cfg, f({ c: 1200 * 1024 ** 2, padre: 300 }))).toEqual({ topeMb: 750, origen: "constrained", viable: true });
  });
  it("el padre más grande baja el tope (y NO es fijo)", async () => {
    const a = await resolverTopeMemoriaMb(cfg, f({ c: 1200 * 1024 ** 2, padre: 100 }));
    const b = await resolverTopeMemoriaMb(cfg, f({ c: 1200 * 1024 ** 2, padre: 300 }));
    expect(a.topeMb).toBeGreaterThan(b.topeMb);
  });
  it("por debajo del piso NO es viable (no se lanza el hijo: mataría PDF legítimos)", async () => {
    expect(await resolverTopeMemoriaMb(cfg, f({ c: 1 * GB, padre: 500 }))).toMatchObject({ topeMb: 374, viable: false }); // 1024 − 500 − 150 < piso (400)
  });
  it("elige la fuente MÁS ESTRICTA entre constrained, cgroup y total", async () => {
    expect(await resolverTopeMemoriaMb(cfg, f({ c: 4 * GB, g: 1100 * 1024 ** 2, t: 16 * GB, padre: 200 }))).toMatchObject({ origen: "cgroup", topeMb: 750 });
    expect(await resolverTopeMemoriaMb(cfg, f({ t: 1000 * 1024 ** 2, padre: 100 }))).toMatchObject({ origen: "total", topeMb: 750 });
  });
  it("sin NINGUNA fuente → el máximo conservador, declarado como sin_dato", async () => {
    expect(await resolverTopeMemoriaMb(cfg, f({ padre: 400 }))).toEqual({ topeMb: 900, origen: "sin_dato", viable: true });
  });
  it("valores inválidos o fuentes que lanzan se ignoran", async () => {
    const r = await resolverTopeMemoriaMb(cfg, { constrainedBytes: () => 0, cgroupBytes: () => Promise.reject(new Error("x")), totalBytes: () => Number.NaN, rssPadreMb: () => 400 });
    expect(r.origen).toBe("sin_dato");
  });
  it("sin dato y un máximo por debajo del piso tampoco es viable", async () => {
    expect((await resolverTopeMemoriaMb({ ...cfg, maximoMb: 300 }, f({ padre: 1 }))).viable).toBe(false);
  });
});
