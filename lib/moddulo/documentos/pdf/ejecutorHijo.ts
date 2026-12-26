// lib/moddulo/documentos/pdf/ejecutorHijo.ts
// El PADRE: lanza UN hijo, le manda el PDF, lo VIGILA desde fuera cada `sondeoMs` y lo MATA si pasa del tiempo o de la memoria (1a-1c-1; H-V161). SOLO SERVIDOR.
// Por qué desde fuera: pdf.js bloquea el hilo mientras descomprime, así que ningún reloj DENTRO de ese proceso corta una bomba; el reloj y el `SIGKILL` viven aquí.
// El padre nunca abre el PDF ni ejecuta nada que venga de él: solo valida y copia lo que el hijo devuelve (`protocolo.ts`). Todo lo externo es inyectable.
import { spawn } from "node:child_process";
import { PDF_HIJO_ESPERA_CIERRE_MS } from "../constantes";
import { SALTO_DE_LINEA, type ConfigNucleoPdf } from "./protocoloPdf.mjs";
import { medirRssMb } from "./medicion";
import type { CausaMuerte, MotivoInfra } from "./tipos";
import type { ResultadoNucleo } from "./nucleoPdf.mjs";
import { parsearLineaHijo } from "./protocolo";

export interface HijoLike {
  pid?: number;
  stdin: { write(d: Buffer | string, cb?: (e?: Error | null) => void): unknown; end(): unknown; on(ev: "error", f: (e: Error) => void): unknown };
  stdout: { on(ev: "data", f: (c: Buffer) => void): unknown };
  stderr: { on(ev: "data", f: (c: Buffer) => void): unknown };
  on(ev: "close", f: (codigo: number | null, senal: string | null) => void): unknown;
  on(ev: "error", f: (e: Error) => void): unknown;
  kill(senal?: NodeJS.Signals): boolean;
}
export interface DepsEjecutor {
  lanzar: (ejecutable: string, args: string[], entorno: Record<string, string>) => HijoLike;
  medirRssMb: (pid: number | undefined) => Promise<number | null>;
  ahora: () => number;
  /** Programa `f` cada `ms`; devuelve cómo cancelarlo. */
  programar: (f: () => void, ms: number) => () => void;
}
export interface OpcionesEjecutor {
  ejecutable: string;
  args: string[];
  entorno: Record<string, string>;
  config: ConfigNucleoPdf;
  topeMb: number;
  tiempoMaxMs: number;
  arranqueMaxMs: number;
  sondeoMs: number;
  salidaMaxBytes: number;
  stderrMaxBytes: number;
  fallosMedicionMax: number;
  /** Espera máxima a que el proceso muera tras matarlo o tras su respuesta (por omisión `PDF_HIJO_ESPERA_CIERRE_MS`). */
  esperaCierreMs?: number;
}
export type SalidaUnaVez =
  | { tipo: "resultado"; resultado: ResultadoNucleo; picoMb: number; ms: number }
  /** `senal` = CLASE de la señal con la que terminó el proceso (`SIGABRT`, `SIGKILL`…; cualquier otra cosa se reduce a `otra`): nunca contenido. */
  | { tipo: "muerte"; causa: CausaMuerte; picoMb: number; ms: number; senal?: string }
  | { tipo: "infra"; motivo: MotivoInfra; picoMb: number; ms: number };

export const depsReales: DepsEjecutor = {
  lanzar: (ejecutable, args, entorno) => spawn(ejecutable, args, { env: entorno as NodeJS.ProcessEnv, stdio: ["pipe", "pipe", "pipe"], windowsHide: true }) as unknown as HijoLike,
  medirRssMb: (pid) => medirRssMb(pid),
  ahora: () => performance.now(),
  programar: (f, ms) => {
    const t = setInterval(f, ms);
    return () => clearInterval(t);
  },
};

/** V8 imprime estas frases en stderr cuando se queda sin heap: es NUESTRO tope (`--max-old-space-size`) el que se alcanzó, o sea memoria, no una causa ajena. */
const SIN_MEMORIA_V8 = /heap out of memory|allocation failed|invalid (?:typed )?array length|array buffer allocation failed/i;

/** Solo la CLASE de una señal (`SIGABRT`…), nunca texto libre: va al registro. */
export const senalParaLog = (s: string | null | undefined): string | undefined => (typeof s === "string" && s !== "" ? (/^SIG[A-Z0-9]{1,12}$/.test(s) ? s : "otra") : undefined);

/** Una lectura con un hijo. Nunca lanza: lo que pasa se devuelve como resultado, muerte (con su causa) o infraestructura. */
export function ejecutarHijoUnaVez(bytes: Buffer, o: OpcionesEjecutor, d: DepsEjecutor): Promise<SalidaUnaVez> {
  return new Promise<SalidaUnaVez>((resolve) => {
    const inicio = d.ahora();
    let picoMb = 0;
    let listo = false;
    let tListo = 0;
    let resultado: ResultadoNucleo | null = null;
    let decidida: ({ tipo: "muerte"; causa: CausaMuerte } | { tipo: "infra"; motivo: MotivoInfra }) | null = null;
    let finalizado = false;
    let cancelarSondeo: () => void = () => undefined;
    let guardaCierre: ReturnType<typeof setTimeout> | null = null;
    let fallosMedicion = 0;
    let enSondeo = false;
    let bytesSalida = 0;
    let pendiente: Buffer = Buffer.alloc(0);
    // stderr: SOLO se guardan los primeros y los últimos `stderrMaxBytes / 2` bytes (nunca todo ni se registra su contenido). V8 imprime la frase de «sin heap» y DESPUÉS un
    // rastro nativo que puede ser largo: con solo la cola la frase podía quedar fuera (O1); con cabeza y cola cae en una de las dos.
    const mitadStderr = Math.max(1, Math.floor(o.stderrMaxBytes / 2));
    let cabezaStderr: Buffer = Buffer.alloc(0);
    let colaStderr: Buffer = Buffer.alloc(0);
    let senalSalida: string | undefined;
    let hijo: HijoLike;

    const fin = (): void => {
      if (finalizado) return;
      finalizado = true;
      cancelarSondeo();
      if (guardaCierre) clearTimeout(guardaCierre);
      const ms = d.ahora() - inicio;
      if (decidida) resolve({ ...decidida, picoMb, ms, ...(decidida.tipo === "muerte" && senalSalida ? { senal: senalSalida } : {}) });
      else if (resultado) resolve({ tipo: "resultado", resultado, picoMb, ms });
      else resolve({ tipo: "infra", motivo: "antes_de_listo", picoMb, ms });
    };
    /** Decide el desenlace, mata al hijo y espera (con tope) a que muera antes de devolver, para que su memoria ya no esté en uso. */
    const matar = (dec: NonNullable<typeof decidida>): void => {
      if (decidida || finalizado) return;
      decidida = dec;
      cancelarSondeo();
      try {
        hijo.kill("SIGKILL");
      } catch {
        /* ya había muerto */
      }
      if (guardaCierre) clearTimeout(guardaCierre);
      guardaCierre = setTimeout(fin, o.esperaCierreMs ?? PDF_HIJO_ESPERA_CIERRE_MS);
    };

    try {
      hijo = d.lanzar(o.ejecutable, o.args, o.entorno);
    } catch {
      resolve({ tipo: "infra", motivo: "no_lanzado", picoMb: 0, ms: d.ahora() - inicio });
      return;
    }

    hijo.on("error", () => {
      if (finalizado) return;
      // Ya hay respuesta: el cierre normal la entrega; solo se asegura de que el hijo no quede vivo sin dueño.
      if (resultado) {
        try {
          hijo.kill("SIGKILL");
        } catch {
          /* ya había salido */
        }
        return;
      }
      if (!listo) {
        // No se pudo lanzar (ENOENT, EACCES…) o falló la comunicación antes de empezar: infraestructura. Si por casualidad hay un proceso, se mata igual.
        if (!decidida) decidida = { tipo: "infra", motivo: "no_lanzado" };
        try {
          hijo.kill("SIGKILL");
        } catch {
          /* no había proceso */
        }
        fin();
        return;
      }
      // Error DESPUÉS de «listo» (p. ej. un `kill` fallido o un fallo del canal): un hijo vivo sin dueño es peor que un error mal etiquetado. Se mata (SIGKILL), se espera su
      // cierre y se clasifica con la fase real: ya había empezado a trabajar, así que es una muerte «otro» (con su reintento), no infraestructura.
      matar({ tipo: "muerte", causa: "otro" });
    });
    hijo.stdin.on("error", () => undefined); // EPIPE si el hijo ya murió: lo explica el cierre.
    hijo.stderr.on("data", (c: Buffer) => {
      if (cabezaStderr.length < mitadStderr) cabezaStderr = Buffer.concat([cabezaStderr, c]).subarray(0, mitadStderr);
      colaStderr = Buffer.concat([colaStderr, c]).subarray(-mitadStderr);
    });
    hijo.stdout.on("data", (c: Buffer) => {
      if (decidida || finalizado) return;
      bytesSalida += c.length;
      if (bytesSalida > o.salidaMaxBytes) {
        matar({ tipo: "muerte", causa: "salida" });
        return;
      }
      pendiente = Buffer.concat([pendiente, c]);
      let i: number;
      while ((i = pendiente.indexOf(SALTO_DE_LINEA)) >= 0 && !decidida) {
        const linea = pendiente.subarray(0, i).toString("utf8");
        pendiente = pendiente.subarray(i + 1);
        const m = parsearLineaHijo(linea, o.config);
        const fueraDeOrden = m === null || (m.tipo === "listo" && listo) || (!listo && (m.tipo === "resultado" || m.tipo === "fallo_memoria")) || (listo && m.tipo === "no_disponible") || resultado !== null;
        if (m === null || fueraDeOrden) {
          // Línea inválida o fuera de orden: dato no confiable. Antes de «listo» es infraestructura; después, causa «otro».
          matar(listo ? { tipo: "muerte", causa: "otro" } : { tipo: "infra", motivo: "antes_de_listo" });
          return;
        }
        if (m.tipo === "no_disponible") {
          matar({ tipo: "infra", motivo: "lector_no_disponible" });
          return;
        }
        if (m.tipo === "listo") {
          listo = true;
          tListo = d.ahora();
          hijo.stdin.write(`${JSON.stringify({ config: o.config, bytes: bytes.length })}\n`);
          hijo.stdin.write(bytes);
          hijo.stdin.end();
        } else if (m.tipo === "fallo_memoria") {
          matar({ tipo: "muerte", causa: "memoria" });
        } else if (m.tipo === "resultado") {
          resultado = m.r;
          // Ya hay respuesta: se deja de vigilar y se espera (con tope) a que el hijo salga solo; si no sale, se mata.
          cancelarSondeo();
          guardaCierre = setTimeout(() => {
            try {
              hijo.kill("SIGKILL");
            } catch {
              /* ya había salido */
            }
            // El cierre del proceso (evento «close») termina la espera; si no llega, la guarda de nuevo.
            guardaCierre = setTimeout(fin, o.esperaCierreMs ?? PDF_HIJO_ESPERA_CIERRE_MS);
          }, o.esperaCierreMs ?? PDF_HIJO_ESPERA_CIERRE_MS);
        }
      }
    });
    hijo.on("close", (_codigo: number | null, senal: string | null) => {
      senalSalida = senalParaLog(senal);
      if (!decidida && !resultado) {
        if (!listo) decidida = { tipo: "infra", motivo: "antes_de_listo" };
        // La frase de V8 puede estar al principio o al final del stderr (el rastro nativo va después): se buscan ambos extremos. SIGABRT SIN la frase reconocida sigue siendo
        // «otro» (con su reintento): no se afirma «memoria» sin evidencia; la señal queda en el registro.
        else if (SIN_MEMORIA_V8.test(cabezaStderr.toString("utf8")) || SIN_MEMORIA_V8.test(colaStderr.toString("utf8"))) decidida = { tipo: "muerte", causa: "memoria" };
        else decidida = { tipo: "muerte", causa: "otro" };
      }
      fin();
    });

    const sondear = async (): Promise<void> => {
      if (enSondeo || decidida || finalizado) return;
      enSondeo = true;
      try {
        const t = d.ahora();
        if (!listo && t - inicio > o.arranqueMaxMs) return matar({ tipo: "infra", motivo: "arranque_lento" });
        if (listo && !resultado && t - tListo > o.tiempoMaxMs) return matar({ tipo: "muerte", causa: "tiempo" });
        const rss = await d.medirRssMb(hijo.pid);
        if (decidida || finalizado) return;
        if (rss === null) {
          fallosMedicion += 1;
          if (fallosMedicion >= o.fallosMedicionMax) matar({ tipo: "infra", motivo: "sin_medicion" });
          return;
        }
        fallosMedicion = 0;
        if (rss > picoMb) picoMb = rss;
        if (rss > o.topeMb) matar(listo ? { tipo: "muerte", causa: "memoria" } : { tipo: "infra", motivo: "sin_memoria" });
        else if (listo && !resultado && d.ahora() - tListo > o.tiempoMaxMs) matar({ tipo: "muerte", causa: "tiempo" });
      } finally {
        enSondeo = false;
      }
    };
    cancelarSondeo = d.programar(() => void sondear(), o.sondeoMs);
  });
}
