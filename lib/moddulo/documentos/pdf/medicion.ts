// lib/moddulo/documentos/pdf/medicion.ts
// Memoria del hijo (la mide el PADRE desde fuera) y límite de memoria disponible para el tope dinámico (1a-1c-1). Todo inyectable; SOLO SERVIDOR.
// Linux (Vercel): `VmRSS` de /proc/<pid>/status. macOS (desarrollo): `ps -o rss= -p <pid>`. Otra plataforma o cualquier fallo → `null` (el ejecutor falla CERRADO).
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { totalmem } from "node:os";
import { MB } from "../constantes";

export interface DepsMedicion {
  plataforma?: NodeJS.Platform;
  leerArchivo?: (ruta: string) => Promise<string>;
  ejecutar?: (cmd: string, args: string[]) => Promise<string>;
}
const ejecutarReal = (cmd: string, args: string[]) =>
  new Promise<string>((resolve, reject) => {
    execFile(cmd, args, { timeout: 2_000, windowsHide: true }, (e, out) => (e ? reject(e) : resolve(String(out))));
  });

/** KB de `VmRSS: 12345 kB` → MB; `null` si no está. */
export function rssDeProcStatus(texto: string): number | null {
  const m = /^VmRSS:\s+(\d+)\s*kB\s*$/m.exec(texto);
  return m ? Number(m[1]) / 1024 : null;
}
export function rssDePs(salida: string): number | null {
  const m = /^\s*(\d+)\s*$/.exec(salida);
  return m ? Number(m[1]) / 1024 : null;
}

/** Memoria residente (MB) del proceso `pid`, o `null` si no se pudo medir. */
export async function medirRssMb(pid: number | undefined, d: DepsMedicion = {}): Promise<number | null> {
  if (pid === undefined || !Number.isSafeInteger(pid) || pid <= 0) return null;
  const plataforma = d.plataforma ?? process.platform;
  try {
    if (plataforma === "linux") return rssDeProcStatus(await (d.leerArchivo ?? ((r) => readFile(r, "utf8")))(`/proc/${pid}/status`));
    if (plataforma === "darwin") return rssDePs(await (d.ejecutar ?? ejecutarReal)("ps", ["-o", "rss=", "-p", String(pid)]));
  } catch {
    return null;
  }
  return null;
}

// ── límite de memoria disponible ─────────────────────────────────────────────────────────────────────────────────────
/** Un cgroup «sin límite» se escribe `max` (v2) o un número gigantesco (v1): ambos significan «sin dato». */
const SIN_LIMITE_BYTES = 2 ** 60;
export function limiteDeCgroup(texto: string): number | undefined {
  const t = texto.trim();
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 && n < SIN_LIMITE_BYTES ? n : undefined;
}
export async function leerLimiteCgroupBytes(leer: (ruta: string) => Promise<string> = (r) => readFile(r, "utf8")): Promise<number | undefined> {
  for (const ruta of ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]) {
    try {
      const l = limiteDeCgroup(await leer(ruta));
      if (l !== undefined) return l;
    } catch {
      /* esa versión de cgroup no existe aquí */
    }
  }
  return undefined;
}

export interface FuentesMemoria {
  constrainedBytes?: () => number | undefined;
  cgroupBytes?: () => Promise<number | undefined> | number | undefined;
  totalBytes?: () => number | undefined;
  rssPadreMb?: () => number;
}
export type OrigenTope = "maximo" | "constrained" | "cgroup" | "total" | "sin_dato";
export const ORIGENES_TOPE: readonly OrigenTope[] = ["maximo", "constrained", "cgroup", "total", "sin_dato"];

export interface TopeMemoria {
  topeMb: number;
  origen: OrigenTope;
  /** `false` = el tope efectivo quedó por debajo del piso: no se debe lanzar el hijo. */
  viable: boolean;
}
/**
 * Tope EFECTIVO de memoria del hijo = min(máximo, límite de la función − memoria actual del padre − margen). El límite sale de la fuente MÁS ESTRICTA entre
 * `process.constrainedMemory()`, el cgroup y la memoria total; sin ninguna, se usa el máximo (conservador) y se declara `sin_dato`.
 */
export async function resolverTopeMemoriaMb(
  cfg: { maximoMb: number; pisoMb: number; margenMb: number },
  f: FuentesMemoria = {},
): Promise<TopeMemoria> {
  const positivo = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
  const fuentes: { origen: Exclude<OrigenTope, "maximo" | "sin_dato">; bytes: number }[] = [];
  const intentar = async (origen: "constrained" | "cgroup" | "total", leer: (() => unknown) | undefined) => {
    try {
      const v = await leer?.();
      if (positivo(v)) fuentes.push({ origen, bytes: v });
    } catch {
      /* fuente no disponible */
    }
  };
  await intentar("constrained", f.constrainedBytes ?? (() => (process as unknown as { constrainedMemory?: () => number }).constrainedMemory?.()));
  await intentar("cgroup", f.cgroupBytes ?? (() => leerLimiteCgroupBytes()));
  await intentar("total", f.totalBytes ?? (() => totalmem()));
  const rssPadre = f.rssPadreMb ? f.rssPadreMb() : process.memoryUsage.rss() / MB;
  if (fuentes.length === 0) return { topeMb: cfg.maximoMb, origen: "sin_dato", viable: cfg.maximoMb >= cfg.pisoMb };
  const estricta = fuentes.reduce((a, b) => (b.bytes < a.bytes ? b : a));
  const disponible = estricta.bytes / MB - rssPadre - cfg.margenMb;
  const topeMb = Math.floor(Math.min(cfg.maximoMb, disponible));
  return { topeMb, origen: disponible >= cfg.maximoMb ? "maximo" : estricta.origen, viable: topeMb >= cfg.pisoMb };
}
