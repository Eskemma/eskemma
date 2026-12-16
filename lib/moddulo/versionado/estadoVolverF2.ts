// lib/moddulo/versionado/estadoVolverF2.ts
// C4c-2a — REDUCTOR PURO de la vista «Volver a esta versión» del panel «Historial» de la FASE 2 (artefacto `f2M1`). Cableado
// PARALELO al de F3 (`estadoVolver.ts`): F2 es la segunda fase con «volver» y no se unifica hasta la tercera (H-V100,
// `ESTRATEGIAS_VOLVER` = C4c-3). Solo se importan de F3 las piezas genéricas (`conPunto`, `fechaTextoDeFila`, la medición de
// fechas); nada de este archivo toca el comportamiento de F3. Sin DOM ni red: el componente (C4c-2b) solo pinta y ejecuta la
// ÚNICA petición pendiente que este módulo decide.
//
//   reposo → preguntando (POST sin confirmar) → confirmando (líneas + casilla opcional) → volviendo (POST con huella)
//          → exito | error
//
// Reglas (las de F3 más la casilla «Recuperar también los motores»):
//   · se decide por el CÓDIGO del cuerpo, nunca por el status;
//   · la casilla solo existe si la pregunta trajo `copiaMotores {versionId, en}`; la confirmación manda `recuperarMotores` y
//     `copiaId` SOLO con la casilla marcada; un `reemplazo_huella_vencida` (p. ej. la copia se podó o apareció una más nueva)
//     vuelve a «confirmando» con las líneas, la huella y la oferta NUEVAS y la casilla DESMARCADA (la persona decide de nuevo);
//   · `copia_no_disponible` (defensivo: la pantalla solo manda la casilla con copia ofrecida) tiene su texto y NO ofrece reintentar;
//   · un fallo ambiguo (red, 5xx, escritura incierta, 200 inválido) NUNCA ofrece reintentar a ciegas; sin conexión AL PREGUNTAR
//     se dice que no se hizo nada (la pregunta nunca escribe), distinto del texto de al confirmar;
//   · una respuesta de una petición anterior o de una vista ya cancelada se DESCARTA (número de petición vigente);
//   · el servidor NO formatea fechas: la de la fila y la de la copia las formatea el cliente con `formatearFechaFila`.
//
// Client-safe: solo importa módulos que ya lo son (`estadoVolver`, `guardadoHonesto`, `textosHistorial`, `textosVolverF2`).

import { decidirReemplazoAnalisis, TEXTOS_VOLVER_F2, type RespuestaGuardado } from "@/lib/moddulo/guardadoHonesto";
import { conPunto, fechaTextoDeFila } from "@/lib/moddulo/versionado/estadoVolver";
import { TEXTO_EXITO_COPIA_CON_FECHA, TEXTO_EXITO_COPIA_SIN_FECHA, versionDeIdF2 } from "@/lib/moddulo/versionado/textosVolverF2";
import type { ArtefactoDeFila, FilaHistorial } from "@/lib/versionado/lectura";

export const NOMBRE_ARTEFACTO_F2_M1 = "f2M1";
/** `motivo` (código interno del evento) de «Desvincular»: su versión f2M1 es la «sin M1», que la ruta nunca restaura. */
export const MOTIVO_DESVINCULACION = "desvinculacion";
/** C4c-0b — linking a PESTEL project without an analysis: that version has no map either. */
export const MOTIVO_VINCULO_SIN_ANALISIS_FILA = "vinculo_sin_analisis";

/** «la Versión 3 del análisis, del …»; sin número, «la versión del análisis del …»; sin nada, «una versión anterior…». */
function nombreVersionF2(versionN: number | null, fechaTexto: string | null): string {
  if (versionN !== null) return `la Versión ${versionN} del análisis${fechaTexto ? `, del ${fechaTexto}` : ""}`;
  return fechaTexto ? `la versión del análisis del ${fechaTexto}` : "una versión anterior del análisis";
}

/**
 * `aria-label` del botón de la fila; empieza SIEMPRE con el texto visible (WCAG 2.5.3, etiqueta en el nombre). Sin número
 * ni fecha se omite (queda el texto visible).
 */
export function ariaBotonVolverF2(versionN: number | null, fechaTexto: string | null): string | undefined {
  if (versionN !== null) return `Volver a esta versión: Versión ${versionN}${fechaTexto ? `, del ${fechaTexto}` : ""}`;
  return fechaTexto ? `Volver a esta versión, del ${fechaTexto}` : undefined;
}

/** Número de la versión a la que se quiere volver (sale del `versionId` del objetivo). */
export const versionDelObjetivoF2 = (objetivo: { versionId: string } | null): number | null => versionDeIdF2(objetivo?.versionId);

export const TEXTOS_VISTA_VOLVER_F2 = {
  botonFila: "Volver a esta versión",
  titulo: "¿Volver a una versión anterior del análisis?",
  cancelar: "Cancelar",
  confirmar: "Volver a esta versión",
  volviendo: "Volviendo a la versión anterior…",
  preguntando: "Revisando qué cambiaría…",
  cerrar: "Cerrar",
  verHistorial: "Ver el historial",
  avisoHuella: TEXTOS_VOLVER_F2.huellaVencida,
  /**
   * Etiqueta de la casilla; la fecha de la copia la formatea el cliente. «generados con el análisis de la Versión N» es
   * cierto por la regla del servidor: `elegirCopiaCandidata` (`restaurarF2.ts`) solo ofrece la copia cuyo `m1Huella` es la
   * huella del mapa de ESA versión (`f2/m1/volver/route.casilla.test.ts`). Lo que no se conozca se omite.
   */
  casilla: (fechaCopiaTexto: string | null, versionN: number | null): string => {
    const base = versionN === null
      ? "Recuperar también los motores"
      : `Recuperar también los motores generados con el análisis de la Versión ${versionN}`;
    return fechaCopiaTexto ? `${base} (copia del ${fechaCopiaTexto})` : base;
  },
  ayudaCasilla: "Vuelve a poner los motores M2 a M5 con los que se generaron esa versión del análisis y sus aprobaciones.",
  /** Frase de apertura; número y fecha son los de la FILA del panel. Lo que no se conozca se omite. */
  apertura: (fechaTexto: string | null, versionN: number | null): string => {
    const resto = "El análisis como está ahora no se borra: queda en el historial y puedes volver a él.";
    return `${conPunto(`Vas a volver a ${nombreVersionF2(versionN, fechaTexto)}`)} ${resto}`;
  },
  noSePudoRevisar:
    "No se pudo revisar qué cambiaría esta vuelta. No se hizo ningún cambio. Cierra esta vista e inténtalo de nuevo.",
  motoresRecuperados: "Se recuperaron también los motores M2 a M5.",
  /** 2c-2a: solo al volver a la Versión 1, que no tiene fecha ni autor. */
  lineaPrevia: "Es el análisis como estaba antes de empezar el historial: no se sabe cuándo ni quién lo hizo.",
  /** 2c-2a: en cualquier «volver» de un proyecto vinculado a PESTEL (la ruta nunca escribe nada en PESTEL). */
  avisoPestel: "Volver cambia el análisis solo en Moddulo. En PESTEL, la app del Hub Centinela, no se actualiza nada.",
} as const;

/** Clave del botón «Volver a la Versión 1» (distinta de la del botón de la fila, para devolver el foco al suyo). */
export const claveBotonPreviaF2 = (revisionN: number): string => `${revisionN}:${NOMBRE_ARTEFACTO_F2_M1}:previa`;

/** Clave estable del botón de una fila (para devolverle el foco al cerrar la vista). */
export const claveBotonVolverF2 = (revisionN: number): string => `${revisionN}:${NOMBRE_ARTEFACTO_F2_M1}`;

// ---- botón de la fila ----

export interface DestinoVolverF2 {
  versionId: string;
  artefacto: ArtefactoDeFila;
}

/**
 * Qué artefactos de la fila ofrecen «Volver a esta versión» en F2. Solo `f2M1` (las copias `f2Motores` NO tienen botón
 * propio: se recuperan con la casilla), solo si el servidor dijo que esta persona puede (`puedeVolver`), la versión se
 * conserva completa y no es ya la vigente. Una fila de DESVINCULACIÓN (`motivo === "desvinculacion"`) no lleva botón: su
 * versión f2M1 es la «sin M1» (`kind: null`) que la ruta contesta siempre `version_no_restaurable`. Se reconoce SIN leer
 * versiones (el motivo ya viene en el evento). El servidor vuelve a decidir todo al recibir la petición.
 */
export function destinosVolverF2DeFila(fila: FilaHistorial, puedeVolver: boolean): DestinoVolverF2[] {
  if (puedeVolver !== true) return [];
  if (fila.motivo === MOTIVO_DESVINCULACION || fila.motivo === MOTIVO_VINCULO_SIN_ANALISIS_FILA) return [];
  const out: DestinoVolverF2[] = [];
  for (const a of fila.artefactos) {
    if (a.nombre !== NOMBRE_ARTEFACTO_F2_M1) continue;
    if (a.vigente || a.recuperable !== "completo" || !a.versionId) continue;
    if (a.origenRechazo) continue; // H-V121: el servidor la rechazaría por su origen; la fila dice por qué
    out.push({ versionId: a.versionId, artefacto: a });
  }
  return out;
}

// ---- estado ----

export type FaseVolverF2 = "reposo" | "preguntando" | "confirmando" | "volviendo" | "exito" | "error";
export type TipoErrorF2 = "ambiguo" | "bloqueado" | "sin_cambios" | "otro";

export interface ObjetivoVolverF2 {
  versionId: string;
  /** Fecha de la FILA ya formateada por el panel (`formatearFechaFila`); null = sin fecha legible. */
  fechaTexto: string | null;
  /** 2c-2a: es la Versión 1 (anterior al historial). */
  esPrevia?: boolean;
}

/** La copia de los motores que la pregunta ofrece recuperar (la más reciente que corresponde a esa versión). */
export interface CopiaOfrecida {
  versionId: string;
  /** ISO 8601 o null (copia sin fecha legible). */
  en: string | null;
}

export interface PeticionVolverF2 {
  id: number;
  versionId: string;
  confirmar: boolean;
  huella?: string;
  recuperarMotores?: boolean;
  copiaId?: string;
}

export interface ExitoVolverF2 {
  motoresRecuperados: boolean;
  /** Hubo borrador reemplazado y su copia quedó guardada; `paraFecha` ISO (o null: sin fecha emparejable). */
  copiaGuardada: { paraFecha: string | null } | null;
}

export interface EstadoVolverF2 {
  fase: FaseVolverF2;
  objetivo: ObjetivoVolverF2 | null;
  lineas: string[];
  huella: string | null;
  copia: CopiaOfrecida | null;
  /** Casilla «Recuperar también los motores»: solo se puede marcar si hay `copia`. */
  casilla: boolean;
  /** Las líneas y la huella son NUEVAS porque algo cambió mientras la persona decidía. */
  avisoHuella: boolean;
  mensajeError: string | null;
  errorTipo: TipoErrorF2 | null;
  exito: ExitoVolverF2 | null;
  contador: number;
  pendiente: PeticionVolverF2 | null;
  vigenteId: number | null;
  /** Efecto que el componente debe ejecutar UNA vez: avisar a la página y recargar el historial. */
  efecto: "avisar_y_recargar" | null;
}

export const ESTADO_VOLVER_F2_INICIAL: EstadoVolverF2 = {
  fase: "reposo", objetivo: null, lineas: [], huella: null, copia: null, casilla: false, avisoHuella: false,
  mensajeError: null, errorTipo: null, exito: null, contador: 0, pendiente: null, vigenteId: null, efecto: null,
};

export type AccionVolverF2 =
  | { tipo: "abrir"; objetivo: ObjetivoVolverF2 }
  | { tipo: "casilla"; marcada: boolean }
  | { tipo: "confirmar" }
  /** «Cancelar», Escape o «Cerrar»: vuelve a la lista. Con la petición de escritura en vuelo no hace nada. */
  | { tipo: "cancelar" }
  | { tipo: "respuesta"; id: number; resp: RespuestaGuardado; datos: Record<string, unknown> | null }
  | { tipo: "efecto_hecho" };

function esAmbiguo(resp: RespuestaGuardado): boolean {
  if (resp.tipo === "error_red") return true;
  if (resp.codigo === "historial_no_confirmado") return false; // el servidor afirma que no escribió nada
  return resp.ok || resp.status >= 500 || resp.codigo === "reemplazo_escritura_incierta";
}

interface PreguntaLeida {
  lineas: string[];
  huella: string;
  copia: CopiaOfrecida | null;
}

function leerCopia(v: unknown): CopiaOfrecida | null {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const { versionId, en } = v as Record<string, unknown>;
  if (typeof versionId !== "string" || versionId.length === 0) return null;
  return { versionId, en: typeof en === "string" && en.length > 0 ? en : null };
}

function leerPregunta(datos: Record<string, unknown> | null): PreguntaLeida | null {
  if (!datos) return null;
  const { lineas, huella } = datos;
  if (!Array.isArray(lineas) || !lineas.every((l) => typeof l === "string")) return null;
  if (typeof huella !== "string" || huella.length === 0) return null;
  return { lineas: lineas as string[], huella, copia: leerCopia(datos.copiaMotores) };
}

/** El 200: `motoresRecuperados` (boolean) y `copiaMotores {paraFecha}|null`. Un cuerpo sin forma → valores seguros, sin copia. */
function leerExito(datos: Record<string, unknown> | null): ExitoVolverF2 {
  const motoresRecuperados = datos?.motoresRecuperados === true;
  const c = datos?.copiaMotores;
  if (c === null || typeof c !== "object" || Array.isArray(c)) return { motoresRecuperados, copiaGuardada: null };
  const f = (c as Record<string, unknown>).paraFecha;
  return { motoresRecuperados, copiaGuardada: { paraFecha: typeof f === "string" && f.length > 0 ? f : null } };
}

const error = (e: EstadoVolverF2, errorTipo: TipoErrorF2, mensajeError: string): EstadoVolverF2 => ({
  ...e, fase: "error", errorTipo, mensajeError, pendiente: null, vigenteId: null, avisoHuella: false,
});

/** Entra (o vuelve) a «confirmando»; la casilla SIEMPRE queda desmarcada: la oferta pudo cambiar. */
function enConfirmacion(e: EstadoVolverF2, p: PreguntaLeida, avisoHuella: boolean): EstadoVolverF2 {
  return {
    ...e, fase: "confirmando", lineas: p.lineas, huella: p.huella, copia: p.copia, casilla: false, avisoHuella,
    mensajeError: null, errorTipo: null, pendiente: null, vigenteId: null,
  };
}

export function reducirEstadoVolverF2(e: EstadoVolverF2, a: AccionVolverF2): EstadoVolverF2 {
  switch (a.tipo) {
    case "abrir": {
      // Defensa: con la escritura en vuelo un `abrir` cambiaría la petición pendiente (nuevo id) y el efecto del hook abortaría
      // en el navegador la confirmación en curso, aunque el servidor SÍ la escriba: la pantalla perdería su resultado. La
      // interfaz hoy no lo permite (la lista no se ve en «volviendo»); esto lo blinda por si cambia el cableado.
      if (e.fase === "volviendo") return e;
      const id = e.contador + 1;
      return {
        ...ESTADO_VOLVER_F2_INICIAL, fase: "preguntando", objetivo: a.objetivo, contador: id, vigenteId: id,
        // C4c-2b: un efecto de éxito que el componente aún no ejecutó NO se pierde al abrir otra vista.
        efecto: e.efecto,
        pendiente: { id, versionId: a.objetivo.versionId, confirmar: false },
      };
    }
    case "casilla": {
      // Solo en «confirmando» y solo si hay una copia que recuperar.
      if (e.fase !== "confirmando" || !e.copia) return e;
      return e.casilla === a.marcada ? e : { ...e, casilla: a.marcada };
    }
    case "confirmar": {
      if (e.fase !== "confirmando" || !e.objetivo || !e.huella) return e;
      const id = e.contador + 1;
      const conCopia = e.casilla && !!e.copia;
      return {
        ...e, fase: "volviendo", contador: id, vigenteId: id, avisoHuella: false,
        pendiente: {
          id, versionId: e.objetivo.versionId, confirmar: true, huella: e.huella,
          ...(conCopia && e.copia ? { recuperarMotores: true, copiaId: e.copia.versionId } : {}),
        },
      };
    }
    case "cancelar": {
      if (e.fase === "volviendo") return e; // la escritura ya salió: no se puede cancelar a medias
      // C4c-2b: «Cerrar» desde «exito» conserva el efecto pendiente (avisar y recargar) hasta que el componente lo ejecute y
      // lo consuma con `efecto_hecho`; en F3 un «Cerrar» en el mismo instante lo habría perdido.
      return { ...ESTADO_VOLVER_F2_INICIAL, contador: e.contador, efecto: e.efecto };
    }
    case "efecto_hecho":
      return e.efecto ? { ...e, efecto: null } : e;
    case "respuesta": {
      if (a.id !== e.vigenteId || (e.fase !== "preguntando" && e.fase !== "volviendo")) return e;
      const d = decidirReemplazoAnalisis(a.resp, {}, "volver_a_version_f2");
      const codigo = a.resp.tipo === "respuesta" ? a.resp.codigo : undefined;
      if (d.tipo === "bloqueado") {
        return error(e, "bloqueado", (a.resp.tipo === "respuesta" ? a.resp.mensaje : undefined) ?? TEXTOS_VOLVER_F2.bloqueado);
      }
      if (codigo === "sin_cambios") return error(e, "sin_cambios", TEXTOS_VOLVER_F2.sinCambios);
      if (e.fase === "preguntando") {
        if (d.tipo === "requiere_confirmacion") {
          const p = leerPregunta(a.datos);
          return p ? enConfirmacion(e, p, false) : error(e, "ambiguo", TEXTOS_VOLVER_F2.ambiguo);
        }
        // En la pregunta el servidor nunca escribe: un éxito es una respuesta inesperada, no un «listo».
        if (d.tipo === "exito") return error(e, "ambiguo", TEXTOS_VOLVER_F2.ambiguo);
        if (d.tipo === "huella_vencida") return error(e, "otro", TEXTOS_VOLVER_F2.huellaVencida);
        // Red caída o 5xx en la PREGUNTA: no escribe nunca, así que sin «Ver el historial» y el texto lo dice.
        return error(e, "otro", esAmbiguo(a.resp) ? TEXTOS_VISTA_VOLVER_F2.noSePudoRevisar : d.mensajeError);
      }
      // volviendo
      if (d.tipo === "exito") {
        return {
          ...e, fase: "exito", pendiente: null, vigenteId: null, efecto: "avisar_y_recargar", mensajeError: null, errorTipo: null,
          exito: leerExito(a.datos),
        };
      }
      if (d.tipo === "huella_vencida" || d.tipo === "requiere_confirmacion") {
        const p = leerPregunta(a.datos);
        return p ? enConfirmacion(e, p, true) : error(e, "otro", TEXTOS_VOLVER_F2.huellaVencida);
      }
      return error(e, esAmbiguo(a.resp) ? "ambiguo" : "otro", d.mensajeError);
    }
  }
}

// ---- helpers del componente ----

/** Cuerpo del POST de la petición pendiente (el proyecto lo pone el componente). */
export function cuerpoPeticionVolverF2(projectId: string, p: PeticionVolverF2): Record<string, unknown> {
  return {
    projectId, versionId: p.versionId,
    ...(p.confirmar
      ? {
          confirmarReemplazo: true, huella: p.huella,
          ...(p.recuperarMotores ? { recuperarMotores: true, copiaId: p.copiaId } : {}),
        }
      : {}),
  };
}

/**
 * Texto del éxito, con un solo punto por frase (la fecha de `formatearFechaFila` ya puede terminar en «.»). Con copia
 * guardada usa las plantillas del servidor (con la fecha formateada aquí, o la variante sin fecha); sin copia guardada no
 * menciona copia; con `motoresRecuperados`, una frase de que se recuperaron.
 */
export function textoExitoVolverF2(fechaFilaTexto: string | null, exito: ExitoVolverF2 | null, versionN: number | null): string {
  const base = `${conPunto(`Listo: volviste a ${nombreVersionF2(versionN, fechaFilaTexto)}`)} El análisis quedó sin aprobar.`;
  const partes = [base];
  if (exito?.motoresRecuperados) partes.push(TEXTOS_VISTA_VOLVER_F2.motoresRecuperados);
  if (exito?.copiaGuardada) {
    const f = fechaTextoDeFila(exito.copiaGuardada.paraFecha);
    partes.push(f ? TEXTO_EXITO_COPIA_CON_FECHA.replace("{fechaCopia}", f) : TEXTO_EXITO_COPIA_SIN_FECHA);
  }
  return partes.join(" ");
}

/** Tras un error ambiguo la salida es revisar el historial: el componente vuelve a la lista Y la recarga. */
export const ofreceVerHistorialF2 = (e: EstadoVolverF2): boolean => e.fase === "error" && e.errorTipo === "ambiguo";

/** Solo la fase «confirmando» ofrece confirmar: ningún error ni estado intermedio tiene esa acción (sin reintento a ciegas). */
export const ofreceConfirmarF2 = (e: EstadoVolverF2): boolean => e.fase === "confirmando" && !!e.huella;

/** La casilla solo se muestra en «confirmando» y solo si la pregunta ofreció una copia. */
export const ofreceCasillaF2 = (e: EstadoVolverF2): boolean => e.fase === "confirmando" && !!e.copia;

/** El foco va al título de la vista en CADA cambio de etapa (el botón que lo tenía se desmonta). */
export const debeEnfocarTituloVistaF2 = (antes: FaseVolverF2, ahora: FaseVolverF2): boolean => ahora !== "reposo" && antes !== ahora;
