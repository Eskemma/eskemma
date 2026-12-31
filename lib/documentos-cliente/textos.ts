// lib/documentos-cliente/textos.ts
// docs-1b-A — Textos PROPIOS de la pantalla de documentos (los de las operaciones y los rechazos los pone el servidor). Español cotidiano, sin jerga, ids ni códigos.
// TODOS PROVISIONALES hasta que Raúl los apruebe. HONESTIDAD SOBRE EL CONSUMO: el chat todavía NO lee estos documentos, así que ningún texto de aquí promete lectura (una prueba lo fija).
export const TEXTOS_PANTALLA = {
  titulo: "Archivos del proyecto",
  subtitulo: "Abajo se enlistan los archivos guardados para este proyecto.",
  cargando: "Cargando documentos…",
  sinAccesoRol: "Tu rol en este proyecto no incluye los documentos.",
  errorCarga: "No se pudieron cargar los documentos.",
  errorSesion: "Tu sesión expiró. Vuelve a iniciar sesión.",
  errorSinAcceso: "Ya no tienes acceso a este proyecto.",
  errorRecarga: "No se pudo actualizar la lista. Lo que ves puede estar desactualizado.",
  soloVer: "Puedes ver los documentos, pero no modificarlos.",
  vacia: "Todavía no hay documentos en este proyecto.",
  listaLlena: (max: number) => `Ya tienes ${max} documentos en la lista. Para subir otro, quita alguno que ya no necesites.`,
  totalCerca: (n: number, max: number) =>
    `Este proyecto guarda ${n} de ${max} documentos (cuentan también las versiones anteriores y los quitados). Quitar no libera espacio. Para liberarlo, la persona dueña debe eliminar definitivamente alguno de los documentos quitados.`,
  /** Para quien NO puede quitar documentos (p. ej. analista): solo dice que está llena. */
  listaLlenaNeutra: (max: number) => `La lista está llena: tiene ${max} de ${max} documentos.`,
  contadorLista: (n: number, max: number) => `Documentos en la lista: ${n} de ${max}`,
  contadorTotal: (n: number, max: number) => `Guardados en total: ${n} de ${max}`,
  infoBoton: "Qué cuenta en el total",
  infoTotal: "El total cuenta también las versiones anteriores y los documentos quitados. Quitar no libera espacio: solo eliminar definitivamente lo libera (lo puede hacer la persona dueña).",
  notaEscaneo: "Es un escaneo (imágenes de páginas, sin texto). Se guardó, pero todavía no se puede leer.",
  seEstaEliminando: (nombre: string) => `Se está eliminando «${nombre}»…`,
  quedoAMedias: (nombre: string) => `Quedó a medias la eliminación de «${nombre}». Ya no aparece en la lista, pero no se terminó de borrar.`,
  /** Junto al botón «Terminar de eliminar» (la persona ya confirmó eliminar y no hay diálogo nuevo: la frase va en la propia fila). */
  terminarNota: "Terminar de eliminar no se puede deshacer.",
  reintentar: "Reintentar",
  versionesUna: "1 versión anterior",
  versionesVarias: (n: number) => `${n} versiones anteriores`,
  versionesDe: (nombre: string) => `Versiones de «${nombre}»`,
  quitadosTitulo: (n: number) => `Quitados (${n})`,
  quitadosVersiones: (n: number) => (n === 1 ? "1 versión" : `${n} versiones`),
  pagina: (n: number) => (n === 1 ? "1 página" : `${n} páginas`),
  version: (n: number) => `Versión ${n}`,
} as const;

/** Segundos que una lápida puede llevar antes de decir «quedó a medias» (antes puede ser una eliminación EN MARCHA de otra pestaña o persona). PROVISIONAL (por omisión 120 s). */
export const UMBRAL_ELIMINACION_A_MEDIAS_SEG = 120;
/** Fracción del tope total desde la que se avisa (H-V191; 0,9 de 120 = 108). PROVISIONAL. */
export const FRACCION_AVISO_TOTAL = 0.9;
