// 2c-1 — textos PROPIOS de la Fase 2 en el panel «Historial» (módulo PURO, importable desde el cliente). F1 y F3 siguen en
// `textosHistorial.ts`, que no se toca: el lector y el panel eligen estas funciones solo cuando la fase es `exploracion`.
// Todo se calcula con datos que el lector ya tiene (0 lecturas extra) y se aplica al LEER: el historial guardado no cambia.

import type { FilaHistorial } from "@/lib/versionado/lectura";
import { marcasDeFila, type MarcaFila } from "./estadoPanelHistorial";
import { TEXTO_SIN_AUTORIA, detalleEnTexto } from "./textosHistorial";
import { versionDeIdF2 } from "./textosVolverF2";

export const TEXTO_TU = "Tú";
export const TEXTO_AUTOR_SIN_NOMBRE = "Autor sin nombre registrado";
export const TEXTO_NOMBRE_NO_VISIBLE = "Nombre no visible";
export const TEXTO_TITULO_RESPALDO_F2 = "Cambio en el análisis";

/** `motivo` del evento → título. Nominales, para que se lean bien junto a «Tú». */
export const TITULO_F2: Record<string, string> = {
  aprobacion: "Análisis aprobado",
  reapertura: "Análisis reabierto para revisarlo",
  desvinculacion: "Análisis de PESTEL, la app del Hub Centinela, desvinculado",
  restauracion: "Se volvió a una versión anterior del análisis",
  cierre_fase: "Fase 2 cerrada",
};

const propio = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function tituloF2(e: { tipo?: unknown; motivo?: unknown }): string {
  if (typeof e.motivo === "string" && propio(TITULO_F2, e.motivo)) return TITULO_F2[e.motivo];
  // Sin motivo conocido: la reapertura y la restauración se reconocen por su tipo.
  if (e.tipo === "reapertura" || e.tipo === "restauracion") return TITULO_F2[e.tipo];
  return TEXTO_TITULO_RESPALDO_F2;
}

/** Quién: sin autor → «Sin autoría registrada»; quien mira → «Tú»; sin permiso o sin nombre se dice, no se inventa. */
export function quienF2(a: { por: string | null; uidQueMira: string; nombreColaborador?: unknown; verDetalle: boolean }): string {
  if (a.por === null) return TEXTO_SIN_AUTORIA;
  if (a.por === a.uidQueMira) return TEXTO_TU;
  if (!a.verDetalle) return TEXTO_NOMBRE_NO_VISIBLE;
  const nombre = typeof a.nombreColaborador === "string" ? a.nombreColaborador.trim() : "";
  return nombre.length > 0 ? nombre : TEXTO_AUTOR_SIN_NOMBRE;
}

// ---- copia de los motores ----

export type EstadoCopiaF2 = "guardada" | "duplicada" | "demasiado_grande" | "sin_copia";

export const TEXTO_COPIA_F2: Record<EstadoCopiaF2, string> = {
  guardada: "Se guardó una copia de los motores M2 a M5 tal como estaban justo antes de este cambio. No es una versión del análisis.",
  duplicada: "Ya había una copia idéntica de los motores en el historial.",
  demasiado_grande: "Los motores eran demasiado grandes y no se guardó copia.",
  sin_copia: "No se guardó copia de esos motores.",
};

/**
 * Qué pasó con la copia de los motores. Los cuatro casos son EXCLUYENTES:
 *   · `copiaMotores: true` y el evento lista `f2Motores` → se guardó;
 *   · `copiaMotores: true` y NO lo lista → ya había una idéntica (el núcleo no crea otra versión);
 *   · `copiaMotores: false` → demasiado grande (aunque exista una versión `f2Motores` sin contenido, `contenidoOmitido`);
 *   · sin la bandera pero con borrador descartado → evento anterior a las copias: no se guardó.
 */
export function estadoCopiaF2(detalle: unknown, artefactos: readonly string[]): EstadoCopiaF2 | null {
  if (detalle === null || typeof detalle !== "object" || Array.isArray(detalle)) return null;
  const d = detalle as Record<string, unknown>;
  if (d.copiaMotores === true) return artefactos.includes("f2Motores") ? "guardada" : "duplicada";
  if (d.copiaMotores === false) return "demasiado_grande";
  return d.borradorDescartado === true ? "sin_copia" : null;
}

/** El detalle de siempre con la frase de copia propia de F2 en el mismo lugar (después de lo descartado). */
export function detalleF2(detalle: unknown, artefactos: readonly string[]): string | null {
  if (detalle === null || typeof detalle !== "object" || Array.isArray(detalle)) return null;
  const d = detalle as Record<string, unknown>;
  const { motoresAprobadosDescartados, borradorDescartado } = d;
  const resto = Object.fromEntries(
    Object.entries(d).filter(([k]) => !["motoresAprobadosDescartados", "borradorDescartado", "copiaMotores"].includes(k))
  );
  const estado = estadoCopiaF2(d, artefactos);
  const frases = [
    detalleEnTexto({ motoresAprobadosDescartados, borradorDescartado }),
    estado ? TEXTO_COPIA_F2[estado] : null,
    detalleEnTexto(resto),
  ].filter((f): f is string => !!f);
  return frases.length > 0 ? frases.join(" ") : null;
}

// ---- la fila ----

/** Número de la versión del análisis que dejó esta fila, o null (cierre, id ilegible). Las copias no tienen número. */
export function versionDeFilaF2(fila: Pick<FilaHistorial, "artefactos">): number | null {
  return versionDeIdF2(fila.artefactos.find((a) => a.nombre === "f2M1")?.versionId);
}

export function rotuloVersionF2(fila: Pick<FilaHistorial, "artefactos" | "motivo">): string | null {
  const n = versionDeFilaF2(fila);
  if (n === null) return null;
  return fila.motivo === "desvinculacion" ? `Versión ${n} (sin análisis)` : `Versión ${n}`;
}

export const TEXTO_NOTA_VERSION_1 = "La Versión 1 es el análisis como estaba antes de empezar el historial. No tiene fila propia.";

/** La nota va en la fila de la Versión 2 (la primera que registra cualquier ruta). */
export function notaVersion1F2(fila: Pick<FilaHistorial, "artefactos" | "derivaAntes">): string | null {
  return versionDeFilaF2(fila) === 2 && !fila.derivaAntes ? TEXTO_NOTA_VERSION_1 : null;
}

export const TEXTO_MARCA_VIGENTE_F2 = "★ Último cambio";

/** Las marcas de siempre; solo la de la fila actual cambia para no repetir «Versión» junto a «Versión N». */
export function marcasDeFilaF2(fila: FilaHistorial): MarcaFila[] {
  return marcasDeFila(fila).map((m) => (m.clave === "vigente" ? { ...m, texto: TEXTO_MARCA_VIGENTE_F2 } : m));
}
