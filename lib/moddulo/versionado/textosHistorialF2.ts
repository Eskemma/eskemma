// 2c-1 — textos PROPIOS de la Fase 2 en el panel «Historial» (módulo PURO, importable desde el cliente). F1 y F3 siguen en
// `textosHistorial.ts`, que no se toca: el lector y el panel eligen estas funciones solo cuando la fase es `exploracion`.
// Todo se calcula con datos que el lector ya tiene (0 lecturas extra) y se aplica al LEER: el historial guardado no cambia.

import type { FilaHistorial, PreviaDeFila, RechazoOrigenVolver } from "@/lib/versionado/lectura";
import { marcasDeFila, type MarcaFila } from "./estadoPanelHistorial";
import { TEXTO_SIN_AUTORIA, detalleEnTexto } from "./textosHistorial";
import { versionDeIdF2 } from "./textosVolverF2";

export const TEXTO_AUTOR_SIN_NOMBRE = "Autor sin nombre registrado";
export const TEXTO_NOMBRE_NO_VISIBLE = "Nombre no visible";
export const TEXTO_TITULO_RESPALDO_F2 = "Cambio en el análisis";

/** `motivo` del evento → título. Nominales, para que se lean bien junto al nombre de quien lo hizo. */
export const TITULO_F2: Record<string, string> = {
  aprobacion: "Análisis aprobado",
  reapertura: "Análisis reabierto para revisarlo",
  desvinculacion: "Análisis de PESTEL, la app del Hub Centinela, desvinculado",
  restauracion: "Se volvió a una versión anterior del análisis",
  cierre_fase: "Fase 2 cerrada",
  importacion_pestel: "Análisis importado de PESTEL, la app del Hub Centinela",
  actualizacion_pestel: "Análisis actualizado desde PESTEL, la app del Hub Centinela",
  vinculo_sin_analisis: "Proyecto de PESTEL vinculado, todavía sin análisis",
  analisis_express: "Análisis nuevo generado con inteligencia artificial",
};

const propio = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function tituloF2(e: { tipo?: unknown; motivo?: unknown }): string {
  if (typeof e.motivo === "string" && propio(TITULO_F2, e.motivo)) return TITULO_F2[e.motivo];
  // Sin motivo conocido: la reapertura y la restauración se reconocen por su tipo.
  if (e.tipo === "reapertura" || e.tipo === "restauracion") return TITULO_F2[e.tipo];
  return TEXTO_TITULO_RESPALDO_F2;
}

/** Quién (de OTRA persona): sin autor → «Sin autoría registrada»; sin permiso o sin nombre se dice, no se inventa. La fila de quien mira la resuelve `textoQuienSoy` (h-v120: su nombre de usuario, nunca «Tú»). */
export function quienF2(a: { por: string | null; nombreColaborador?: unknown; verDetalle: boolean }): string {
  if (a.por === null) return TEXTO_SIN_AUTORIA;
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

export function rotuloVersionF2(fila: Pick<FilaHistorial, "artefactos" | "motivo" | "volvioAVersion">): string | null {
  const n = versionDeFilaF2(fila);
  if (n === null) return null; // sin número propio no se dice nada, tampoco a cuál volvió
  if (fila.motivo === "desvinculacion" || fila.motivo === "vinculo_sin_analisis") return `Versión ${n} (sin análisis)`;
  const volvio = fila.volvioAVersion;
  return typeof volvio === "number" && Number.isInteger(volvio) && volvio >= 1
    ? `Versión ${n}, volvió a la Versión ${volvio}`
    : `Versión ${n}`;
}

// ---- la Versión 1 (la «previa» del primer registro): no tiene fila; se informa en la fila de la Versión 2 ----

export const TEXTO_NOTA_PREVIA: Record<PreviaDeFila["estado"], string> = {
  disponible: "La Versión 1 es el análisis como estaba antes de empezar el historial. No tiene fecha ni autor registrados.",
  no_conservada: "La Versión 1, el análisis como estaba antes de empezar el historial, ya no se conserva.",
  sin_vinculo:
    "La Versión 1 es el análisis como estaba antes de empezar el historial. Era un análisis de PESTEL, la app del Hub Centinela, y el proyecto ya no está vinculado, así que no se puede volver a ella desde aquí.",
};
export const TEXTO_BOTON_PREVIA = "Volver a la Versión 1";

/**
 * Decisión del LECTOR (sin leer ninguna versión). Solo en la fila de la Versión 2 que no viene de un cambio sin registro:
 *   · la previa ya no está entre las versiones conservadas → no se conserva;
 *   · primer evento = desvinculación (solo actúa sobre PESTEL) y hoy no hay vínculo de PESTEL → volver contestaría
 *     `sin_vinculo`: nota sin botón;
 *   · en cualquier otro caso se ofrece; el servidor decide (aprobar y reabrir exigen que hubiera análisis).
 */
export function decidirPreviaF2(a: {
  versionFila: number | null;
  derivaAntes: boolean;
  motivo: string | null;
  vinculoPestel: boolean;
  previaId: string;
  existentes: ReadonlySet<string>;
}): PreviaDeFila | null {
  if (a.versionFila !== 2 || a.derivaAntes) return null;
  if (!a.existentes.has(a.previaId)) return { estado: "no_conservada" };
  if (a.motivo === "desvinculacion" && !a.vinculoPestel) return { estado: "sin_vinculo" };
  return { estado: "disponible", versionId: a.previaId };
}

/**
 * H-V121 (0b-4b) — por qué no hay botón de «Volver» aunque la versión se conserva: el servidor la rechazaría por su origen.
 * Frases en lenguaje cotidiano (PROVISIONALES); se completan con «No se puede volver a esta versión: …» o «…a ella: …».
 */
export const MOTIVO_SIN_BOTON_ORIGEN: Record<RechazoOrigenVolver, string> = {
  origen_distinto:
    "viene de otro análisis de PESTEL, la app del Hub Centinela, distinto al que tiene el proyecto ahora. Para volver, vincula primero ese mismo análisis.",
  sin_origen: "viene de un análisis de PESTEL guardado antes de que el sistema registrara de dónde provenía.",
  pestel_vs_express:
    "viene de un análisis de PESTEL y el proyecto ahora tiene un análisis del flujo express de Moddulo. Para volver, vincula de nuevo ese mismo análisis.",
  express_vs_pestel:
    "viene del flujo express de Moddulo y el proyecto está vinculado a un análisis de PESTEL. Para volver, desvincula primero ese análisis.",
  sin_vinculo:
    "viene de un análisis de PESTEL y el proyecto ya no está vinculado. Para volver, vincula de nuevo ese mismo análisis.",
  version_no_restaurable: "corresponde a un momento en que el proyecto no tenía análisis, o se guardó incompleta.",
};

/** Nota de la fila cuando su versión del análisis no se puede recuperar por su origen (sin botón); null si no aplica. */
export function notaSinBotonOrigenF2(fila: Pick<FilaHistorial, "artefactos">): string | null {
  const a = fila.artefactos.find((x) => x.nombre === "f2M1" && !x.vigente && x.origenRechazo);
  return a?.origenRechazo ? `No se puede volver a esta versión: ${MOTIVO_SIN_BOTON_ORIGEN[a.origenRechazo]}` : null;
}

export function notaVersion1F2(fila: Pick<FilaHistorial, "previa">): string | null {
  if (!fila.previa) return null;
  if (fila.previa.estado === "disponible" && fila.previa.origenRechazo) {
    return `${TEXTO_NOTA_PREVIA.disponible} No se puede volver a ella: ${MOTIVO_SIN_BOTON_ORIGEN[fila.previa.origenRechazo]}`;
  }
  return TEXTO_NOTA_PREVIA[fila.previa.estado];
}

/** `versionId` del botón «Volver a la Versión 1», o null si no debe haberlo (también sin permiso de volver). */
export function destinoPreviaF2(fila: Pick<FilaHistorial, "previa">, puedeVolver: boolean): string | null {
  return puedeVolver === true && fila.previa?.estado === "disponible" && !fila.previa.origenRechazo ? fila.previa.versionId : null;
}

export const TEXTO_MARCA_VIGENTE_F2 = "★ Último cambio";

/** Las marcas de siempre; solo la de la fila actual cambia para no repetir «Versión» junto a «Versión N». */
export function marcasDeFilaF2(fila: FilaHistorial): MarcaFila[] {
  return marcasDeFila(fila).map((m) => (m.clave === "vigente" ? { ...m, texto: TEXTO_MARCA_VIGENTE_F2 } : m));
}
