// lib/moddulo/documentos/pdf/entornoHijo.ts
// Con qué ENTORNO y con qué ARGUMENTOS se lanza el hijo (1a-1c-1). Puro. El entorno es una LISTA BLANCA mínima: nada del padre (secretos, `NODE_OPTIONS`, que en Vercel
// puede traer un `--require` del runtime) llega al hijo.
import { PDF_HIJO_HEAP_MB, PDF_HIJO_USAR_PERMISOS } from "../constantes";

/** Variables que NUNCA se copian (también por si alguien amplía la lista blanca por error): una prueba exige que ninguna esté en el entorno del hijo. */
export const VARIABLES_PROHIBIDAS = ["NODE_OPTIONS", "NODE_PATH", "NODE_EXTRA_CA_CERTS", "NODE_REPL_EXTERNAL_MODULE"] as const;
/** Variables inocuas que sí se pasan (idioma y zona horaria; ninguna es un secreto). */
export const VARIABLES_PERMITIDAS = ["LANG", "LC_ALL", "TZ"] as const;

export function construirEntornoHijo(entornoPadre: Record<string, string | undefined> = process.env): Record<string, string> {
  const e: Record<string, string> = {};
  for (const k of VARIABLES_PERMITIDAS) {
    const v = entornoPadre[k];
    if (typeof v === "string" && v.length > 0 && v.length <= 64 && /^[A-Za-z0-9_.@/-]+$/.test(v)) e[k] = v;
  }
  return e;
}

/**
 * Bandera del modelo de permisos según la versión de Node: 22 → `--experimental-permission`; 24 y posteriores → `--permission`; otra versión (o ilegible) → ninguna.
 * Se elige por versión, NUNCA por defecto: pasar una bandera que esa versión no conoce impide que Node arranque.
 */
export function banderaPermisoNode(version: string): "--experimental-permission" | "--permission" | null {
  const m = /^v?(\d+)\.(\d+)/.exec(version);
  if (!m) return null;
  const mayor = Number(m[1]);
  const menor = Number(m[2]);
  if (mayor === 22 && menor >= 13) return "--experimental-permission";
  if (mayor === 23 && menor >= 5) return "--permission";
  if (mayor >= 24) return "--permission";
  return null;
}

export interface OpcionesArgumentos {
  script: string;
  heapMb?: number;
  version?: string;
  usarPermisos?: boolean;
  /** Rutas de solo lectura que necesita el hijo cuando se usa el modelo de permisos. */
  rutasLectura?: string[];
}
/** Argumentos de `node` para el hijo: tope de heap, sin generación de código desde texto, sin avisos en stderr, y (si se pide) el modelo de permisos. */
export function construirArgumentosHijo(o: OpcionesArgumentos): string[] {
  const args = [`--max-old-space-size=${o.heapMb ?? PDF_HIJO_HEAP_MB}`, "--disallow-code-generation-from-strings", "--no-warnings"];
  if (o.usarPermisos ?? PDF_HIJO_USAR_PERMISOS) {
    const bandera = banderaPermisoNode(o.version ?? process.version);
    if (bandera) {
      args.push(bandera);
      for (const r of o.rutasLectura ?? []) args.push(`--allow-fs-read=${r}`);
    }
  }
  args.push(o.script);
  return args;
}
