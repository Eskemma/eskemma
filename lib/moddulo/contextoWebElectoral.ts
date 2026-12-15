// lib/moddulo/contextoWebElectoral.ts
// H-V112 — PURE (client and server). The web electoral context of F2 outside México:
//   - when it applies (the same condition on the page and on the server);
//   - what the widget shows after reading the cache (free, when the page opens) and after an authorized search.
// «No se encontró información» (the search ran and found nothing) and «No se pudo consultar» (error or service not
// configured) are different and never share a text. The texts are PROVISIONAL until Raúl sees them in a capture.

import { isMexico } from "@/lib/centinela/pestel/utils/country";
import { decidirResultadoGuardado, type RespuestaGuardado } from "./guardadoHonesto";
import type { WebContextResult } from "@/lib/search/SearchProvider";
import type { Territorio } from "@/types/pestel.types";

export const TIPOS_PROYECTO_CON_CONTEXTO_WEB = ["electoral", "gubernamental", "legislativo"] as const;

/** Outside México, of a type with electoral context, and with a territory. */
export function aplicaContextoWeb(p: { type?: string | null; territorio?: Territorio | null }): boolean {
  if (!p.territorio) return false;
  if (isMexico(p.territorio.pais)) return false;
  return (TIPOS_PROYECTO_CON_CONTEXTO_WEB as readonly string[]).includes(p.type ?? "");
}

/** «Medellín, Antioquia, Colombia»: the same parts the search uses (municipio, estado, país). */
export function etiquetaTerritorioWeb(t: Territorio | null | undefined): string {
  const partes = [t?.municipio, t?.estado, t?.pais].filter((x): x is string => typeof x === "string" && x.trim() !== "");
  return partes.length > 0 ? partes.join(", ") : "este territorio";
}

// ── Texts ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Decided by Raúl (26-12-09): without a cached search the widget says this. The cache key is per UTC day and a search
// with no results is not cached, so after «sin resultados» a reload goes back to this text (declared, accepted).
export const TEXTO_SIN_CONSULTA = "No hay una consulta reciente guardada del contexto electoral de la web.";
export const TEXTO_SIN_RESULTADOS = "Se consultó la web y no se encontró información electoral reciente para este territorio.";
export const TEXTO_NO_SE_PUDO_LEER = "No se pudo leer el contexto electoral guardado. Puedes buscarlo de nuevo o recargar la página.";
export const TEXTO_NO_SE_PUDO_CONSULTAR =
  "No se pudo consultar el contexto electoral de la web. No se encontró ni se descartó información; puedes intentarlo de nuevo.";
// PROVISIONAL (pending Raúl). A failed attempt is not cached, so every retry searches (and is charged) again. When the
// failure is in the model stage the web search ALREADY ran and was paid; in the search stage the model was never used.
export const TEXTO_FALLO_BUSQUEDA =
  "La búsqueda web no se completó, así que no se llegó a usar el modelo de inteligencia artificial y no se guardó nada. Volver a intentarlo hará una búsqueda nueva.";
export const TEXTO_FALLO_MODELO =
  "La búsqueda web se realizó, pero el modelo de inteligencia artificial no pudo analizar los resultados. Esa búsqueda ya tuvo costo y no se guardó nada: volver a intentarlo hará una búsqueda nueva y tendrá otro costo.";
export const TEXTO_BOTON_BUSCAR = "Buscar contexto electoral";
export const TEXTO_BUSCANDO = "Buscando contexto electoral en la web…";
export const TEXTO_LEYENDO = "Revisando si hay una consulta guardada…";

export type VistaContextoWeb =
  | { fase: "leyendo" }
  | { fase: "buscando" }
  | { fase: "datos"; resultado: WebContextResult }
  | { fase: "sin_consulta" }
  | { fase: "sin_resultados" }
  /** `buscar`: whether the «Buscar» button (which opens the modal again) is offered. */
  | { fase: "error"; mensaje: string; buscar: boolean };

function esResultado(x: unknown): x is WebContextResult {
  const r = x as WebContextResult | null;
  return !!r && typeof r === "object" && typeof r.disponible === "boolean" && Array.isArray(r.indicadores);
}

/** After `modo: "cache"` (the page opening). Never pays, so any failure offers the button. */
export function vistaTrasLecturaCache(resp: RespuestaGuardado, datos: Record<string, unknown>): VistaContextoWeb {
  if (resp.tipo === "respuesta" && resp.ok) {
    if (datos.estado === "en_cache" && esResultado(datos.resultado)) return { fase: "datos", resultado: datos.resultado };
    if (datos.estado === "sin_consultar") return { fase: "sin_consulta" };
  }
  return { fase: "error", mensaje: TEXTO_NO_SE_PUDO_LEER, buscar: true };
}

/**
 * After `modo: "buscar"` with the authorization. The success states come from the body; the failures from
 * guardadoHonesto (`buscar_contexto_web`): a lost answer is ambiguous («No se pudo CONFIRMAR…»: the search may have run
 * and been paid) and never offers a blind retry; a failure the server certifies (503 not configured, 502 failed) offers
 * the button again.
 */
export function vistaTrasBusqueda(resp: RespuestaGuardado, datos: Record<string, unknown>): VistaContextoWeb {
  if (resp.tipo === "respuesta" && resp.ok) {
    if (datos.estado === "encontrado" && esResultado(datos.resultado)) return { fase: "datos", resultado: datos.resultado };
    if (datos.estado === "sin_resultados") return { fase: "sin_resultados" };
  }
  const d = decidirResultadoGuardado("buscar_contexto_web", resp.tipo === "respuesta" && resp.ok ? { ...resp, cuerpoValido: false } : resp);
  const certero =
    resp.tipo === "respuesta" &&
    !resp.ok &&
    (resp.codigo === "servicio_no_configurado" || resp.codigo === "consulta_fallida" || resp.codigo === "requiere_autorizacion_ia");
  // 502 consulta_fallida: the body says in which stage it failed, and the text says honestly whether it was paid.
  if (resp.tipo === "respuesta" && !resp.ok && resp.codigo === "consulta_fallida") {
    if (datos.etapa === "busqueda") return { fase: "error", mensaje: TEXTO_FALLO_BUSQUEDA, buscar: true };
    if (datos.etapa === "modelo") return { fase: "error", mensaje: TEXTO_FALLO_MODELO, buscar: true };
  }
  return { fase: "error", mensaje: d.mensajeError ?? TEXTO_NO_SE_PUDO_CONSULTAR, buscar: certero };
}
