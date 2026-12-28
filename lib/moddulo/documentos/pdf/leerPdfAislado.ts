// lib/moddulo/documentos/pdf/leerPdfAislado.ts
// Lee un PDF en un PROCESO APARTE que se vigila y se mata por tiempo y memoria (1a-1c-1; H-V161). SOLO SERVIDOR. NADIE lo llama todavía: el cableado a `ingerir`/`registrar` es 1a-1c-2
// (y el chat, 1a-1c-3); el interruptor `PDF_HABILITADO` sigue apagado. Reutilizable por cualquier lector de PDF (chat, Express/PESTEL, F3).
//
// RESULTADO
//  • Lectura normal → el mismo resultado de siempre (`listo`, `escaneo_pendiente` o los rechazos de dominio: protegido, pdf_danado, tope_caracteres, escaneo_largo).
//  • El hijo muere por NUESTRO vigilante (tiempo, memoria, salida) o se queda sin memoria → rechazo TERMINAL `pdf_excede_limites`, que CUENTA para el freno (`cuentaParaFreno`).
//  • El hijo muere por otra causa (señal ajena, código ≠ 0 sin respuesta, dato no confiable) → UN reintento con un hijo nuevo; si vuelve a morir, `pdf_excede_limites`
//    pero NO cuenta para el freno (`causa=otro`).
//  • Problema de infraestructura (no se pudo lanzar, murió antes de «listo», no se puede medir, tope por debajo del piso) → se LANZA `LectorPdfNoDisponible`: NO es el archivo.
//    Quien llama lo trata como error interno (la subida vuelve a pendiente). NUNCA hay lectura de respaldo en este proceso.
import { PDF_HIJO_ARRANQUE_MAX_MS, PDF_HIJO_HEAP_MB, PDF_HIJO_MARGEN_MB, PDF_HIJO_REINTENTOS_OTRO, PDF_HIJO_RSS_MAX_MB, PDF_HIJO_RSS_PISO_MB, PDF_HIJO_SALIDA_MAX_BYTES, PDF_HIJO_SCRIPT, PDF_HIJO_SONDEO_MS, PDF_HIJO_STDERR_MAX_BYTES, PDF_HIJO_TIEMPO_MAX_MS, PDF_HIJO_FALLOS_MEDICION_MAX } from "../constantes";
import { aviso } from "../avisos";
import type { ResultadoPdf } from "../extraerPdf";
import { LectorPdfNoDisponible } from "./errores";
import { configNucleoPdf } from "./configNucleo";
import { construirArgumentosHijo, construirEntornoHijo } from "./entornoHijo";
import { depsReales, ejecutarHijoUnaVez, type DepsEjecutor, type OpcionesEjecutor, type SalidaUnaVez } from "./ejecutorHijo";
import { resolverTopeMemoriaMb, type FuentesMemoria, type TopeMemoria } from "./medicion";
import type { ConfigNucleoPdf } from "./protocoloPdf.mjs";
import type { CausaMuerte } from "./tipos";

export type ResultadoPdfAislado = ResultadoPdf | { ok: false; motivo: "pdf_excede_limites"; causa: CausaMuerte; cuentaParaFreno: boolean };

export interface DepsLeerPdfAislado {
  ejecutor?: DepsEjecutor;
  /** Una lectura con un hijo (para las pruebas del reintento sin lanzar procesos). */
  ejecutar?: (bytes: Buffer, o: OpcionesEjecutor, d: DepsEjecutor) => Promise<SalidaUnaVez>;
  memoria?: FuentesMemoria;
  registrar?: (linea: string) => void;
  config?: Partial<ConfigNucleoPdf>;
  /** Para pruebas: otro script, ejecutable o límites. */
  script?: string;
  ejecutable?: string;
  limites?: Partial<Pick<OpcionesEjecutor, "tiempoMaxMs" | "arranqueMaxMs" | "sondeoMs" | "salidaMaxBytes" | "stderrMaxBytes" | "fallosMedicionMax">>;
  /** Reintentos tras una muerte «otro» (solo pruebas; por omisión `PDF_HIJO_REINTENTOS_OTRO`). */
  reintentos?: number;
  /** Anula el tope efectivo de memoria (solo pruebas). */
  topeMbForzado?: number;
  cwd?: string;
}

const lineaTope = (t: TopeMemoria, maximo: number) => `[documentos] pdf tope memoria topeMB=${t.topeMb} maximoMB=${maximo} origen=${t.origen}`;

export async function leerPdfAislado(bytes: Buffer, deps: DepsLeerPdfAislado = {}): Promise<ResultadoPdfAislado> {
  const registrar = deps.registrar ?? ((l: string) => console.info(l));
  const config = configNucleoPdf(deps.config);
  const tope: TopeMemoria =
    deps.topeMbForzado !== undefined
      ? { topeMb: deps.topeMbForzado, origen: "maximo", viable: true }
      : await resolverTopeMemoriaMb({ maximoMb: PDF_HIJO_RSS_MAX_MB, pisoMb: PDF_HIJO_RSS_PISO_MB, margenMb: PDF_HIJO_MARGEN_MB }, deps.memoria);
  registrar(lineaTope(tope, PDF_HIJO_RSS_MAX_MB));
  if (!tope.viable) {
    // Un tope por debajo del piso mataría PDF legítimos (la librería sola ocupa más): no se lanza nada y NO se culpa al archivo.
    registrar("[documentos] pdf aislado intento=0 ms=0 picoMB=0 resultado=lector_no_disponible infra=sin_memoria");
    throw new LectorPdfNoDisponible("sin_memoria");
  }
  // OJO: NO usar `path.join(process.cwd(), …)` aquí. El rastreo de archivos de Next (Turbopack) lo lee como «cualquier archivo del proyecto» y mete en la función de la ruta TODO el repo
  // (medido en 1a-1c-2: de ~1 500 a 22 000 archivos, cientos de MB de datos geográficos). La cadena normal solo arma una ruta; el hijo se incluye a propósito con `outputFileTracingIncludes`.
  const script = deps.script ?? `${deps.cwd ?? process.cwd()}/${PDF_HIJO_SCRIPT}`;
  const opciones: OpcionesEjecutor = {
    ejecutable: deps.ejecutable ?? process.execPath,
    args: construirArgumentosHijo({ script, heapMb: PDF_HIJO_HEAP_MB }),
    entorno: construirEntornoHijo(),
    config,
    topeMb: tope.topeMb,
    tiempoMaxMs: PDF_HIJO_TIEMPO_MAX_MS,
    arranqueMaxMs: PDF_HIJO_ARRANQUE_MAX_MS,
    sondeoMs: PDF_HIJO_SONDEO_MS,
    salidaMaxBytes: PDF_HIJO_SALIDA_MAX_BYTES,
    stderrMaxBytes: PDF_HIJO_STDERR_MAX_BYTES,
    fallosMedicionMax: PDF_HIJO_FALLOS_MEDICION_MAX,
    ...deps.limites,
  };
  const ejecutar = deps.ejecutar ?? ejecutarHijoUnaVez;
  const ejecutor = deps.ejecutor ?? depsReales;
  const intentos = 1 + (deps.reintentos ?? PDF_HIJO_REINTENTOS_OTRO);
  for (let intento = 1; intento <= intentos; intento++) {
    const s = await ejecutar(bytes, opciones, ejecutor);
    const base = `[documentos] pdf aislado intento=${intento} ms=${Math.round(s.ms)} picoMB=${Math.round(s.picoMb)} topeMB=${tope.topeMb}`;
    if (s.tipo === "resultado") {
      const r = s.resultado;
      registrar(`${base} resultado=${r.ok ? r.estado : r.motivo}`);
      if (!r.ok) return r;
      return { ...r, avisos: r.avisos.map((a) => aviso(a.codigo, a.cantidad)) } as ResultadoPdfAislado;
    }
    if (s.tipo === "infra") {
      registrar(`${base} resultado=lector_no_disponible infra=${s.motivo}`);
      throw new LectorPdfNoDisponible(s.motivo);
    }
    // `senal=` es solo la CLASE de la señal con la que terminó el proceso (SIGABRT, SIGKILL…), nunca contenido ni stderr.
    registrar(`${base} resultado=pdf_excede_limites causa=${s.causa}${s.senal ? ` senal=${s.senal}` : ""}`);
    // «otro» = una muerte que NO provocó nuestro vigilante: se repite UNA vez con un hijo nuevo antes de rechazar.
    if (s.causa === "otro" && intento < intentos) continue;
    // H-V177 (opción 3, decidida por Raúl): DOS intentos seguidos que mueren «por otro motivo» cuentan como UN golpe para el freno (un aborto nativo que repite con el mismo
    // archivo no es un accidente aislado). Explícito: las muertes del vigilante cuentan siempre; un «otro» cuenta SOLO si ya hubo un intento anterior (`intento > 1`). Con un solo
    // intento posible (sin reintento) un «otro» NO cuenta. Un «otro» seguido de un resultado correcto devuelve ese resultado: no cuenta.
    return { ok: false, motivo: "pdf_excede_limites", causa: s.causa, cuentaParaFreno: s.causa !== "otro" || intento > 1 };
  }
  /* inalcanzable: el último intento siempre devuelve o lanza */
  throw new LectorPdfNoDisponible("antes_de_listo");
}
