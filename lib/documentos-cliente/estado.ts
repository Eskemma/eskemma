// lib/documentos-cliente/estado.ts
// docs-1b-A — Reductor PURO del estado de la pantalla de documentos (solo lectura en el corte A). Una petición numerada en vuelo: la respuesta de una petición anterior se descarta.
// Una carga fallida NUNCA se presenta como lista vacía: sin datos previos es un estado de error; con datos previos la lista se conserva y se avisa.
import { normalizarRespuestaLista, type RespuestaLista } from "./tipos";

export type FaseDocumentos = "inicial" | "cargando" | "listo" | "error" | "sin_acceso_rol";
export type TipoErrorDocumentos = "sesion" | "sin_acceso" | "no_cargo" | "red";

export interface EstadoDocumentos {
  fase: FaseDocumentos;
  /** Número de la última petición lanzada; una respuesta con otro número se descarta. */
  peticion: number;
  datos: RespuestaLista | null;
  error: TipoErrorDocumentos | null;
  /** Hay datos previos pero la última recarga falló. */
  errorRecarga: TipoErrorDocumentos | null;
  recargando: boolean;
  versionesAbiertas: string[];
  quitadosAbiertos: boolean;
  infoTotalAbierta: boolean;
}

export type EventoDocumentos =
  | { t: "cargar"; n: number }
  | { t: "respuesta"; n: number; status: number; cuerpo: unknown }
  | { t: "fallo_red"; n: number }
  | { t: "sin_rol_documentos" }
  | { t: "alternar_versiones"; clave: string }
  | { t: "alternar_quitados" }
  | { t: "alternar_info_total" };

export const ESTADO_INICIAL_DOCUMENTOS: EstadoDocumentos = {
  fase: "inicial",
  peticion: 0,
  datos: null,
  error: null,
  errorRecarga: null,
  recargando: false,
  versionesAbiertas: [],
  quitadosAbiertos: false,
  infoTotalAbierta: false,
};

/** Cómo se clasifica un fallo según el código HTTP (el 404 puede ser «ya no colaboras» o proyecto inexistente: el servidor lo dice igual). */
export function clasificarFallo(status: number): TipoErrorDocumentos {
  if (status === 401) return "sesion";
  if (status === 404) return "sin_acceso";
  return "no_cargo";
}

export function reducirDocumentos(s: EstadoDocumentos, e: EventoDocumentos): EstadoDocumentos {
  switch (e.t) {
    case "cargar":
      if (s.fase === "sin_acceso_rol") return s;
      return { ...s, peticion: e.n, fase: s.datos ? "listo" : "cargando", recargando: s.datos !== null, ...(s.datos ? {} : { error: null }), errorRecarga: null };
    case "respuesta": {
      if (e.n !== s.peticion || s.fase === "sin_acceso_rol") return s;
      if (e.status === 200) {
        const datos = normalizarRespuestaLista(e.cuerpo);
        if (datos) return { ...s, fase: "listo", datos, error: null, errorRecarga: null, recargando: false };
        return fallar(s, "no_cargo");
      }
      return fallar(s, clasificarFallo(e.status));
    }
    case "fallo_red":
      if (e.n !== s.peticion || s.fase === "sin_acceso_rol") return s;
      return fallar(s, "red");
    case "sin_rol_documentos":
      // Se invalida cualquier petición en vuelo.
      return { ...s, fase: "sin_acceso_rol", peticion: s.peticion + 1, datos: null, error: null, errorRecarga: null, recargando: false };
    case "alternar_versiones":
      return { ...s, versionesAbiertas: s.versionesAbiertas.includes(e.clave) ? s.versionesAbiertas.filter((c) => c !== e.clave) : [...s.versionesAbiertas, e.clave] };
    case "alternar_quitados":
      return { ...s, quitadosAbiertos: !s.quitadosAbiertos };
    case "alternar_info_total":
      return { ...s, infoTotalAbierta: !s.infoTotalAbierta };
  }
}

function fallar(s: EstadoDocumentos, tipo: TipoErrorDocumentos): EstadoDocumentos {
  // C1: sin sesión o sin acceso al proyecto la lista vieja NO se conserva: seguiría ofreciendo botones que ya no se pueden usar (la lista ya no trae permisos).
  if (tipo === "sesion" || tipo === "sin_acceso") return { ...s, fase: "error", datos: null, error: tipo, errorRecarga: null, recargando: false };
  if (s.datos) return { ...s, fase: "listo", errorRecarga: tipo, recargando: false };
  return { ...s, fase: "error", error: tipo, recargando: false };
}
