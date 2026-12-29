// lib/moddulo/documentos/textosGestion.ts
// Textos en español cotidiano de las operaciones sobre la LISTA de documentos (1a-2a: listar, usar/no usar, quitar, restaurar, poner como actual). Puro: importable desde el cliente.
// TODOS PROVISIONALES hasta que Raúl los apruebe. Sin jerga, sin códigos ni ids. Un código desconocido NUNCA se muestra tal cual: cae al texto de «no pudimos confirmar».
export const TEXTOS_GESTION = {
  // Errores (el cambio NO se hizo, salvo `error_interno`, que es ambiguo y lo dice).
  solicitud_invalida: "No pudimos entender la solicitud. Recarga la lista e inténtalo de nuevo.",
  documento_no_encontrado: "No encontramos ese documento.",
  solo_vigente: "Solo la versión actual de un documento se puede marcar para usar o no usar.",
  lista_llena: "La lista ya tiene 40 documentos. Quita alguno para poder restaurar o poner este como actual.",
  error_interno: "No pudimos CONFIRMAR el cambio. Recarga la lista para ver cómo quedó.",
  // Resultados correctos (`ya` = no hizo falta cambiar nada).
  usar_si: "Este documento se usará en los análisis.",
  usar_no: "Este documento se queda en la lista, pero no se usará en los análisis.",
  quitado: "Quitamos el documento de la lista. Sigue guardado y lo puedes restaurar.",
  ya_quitado: "Ese documento ya estaba quitado.",
  restaurado_actual: "Restauramos el documento.",
  restaurado_anterior: "Restauramos esta versión, pero ya hay una más reciente como actual. Si quieres que esta sea la actual, usa «Poner como actual».",
  ya_en_lista: "Ese documento ya estaba en la lista.",
  ahora_actual: "Esta versión ahora es la actual.",
  ya_actual: "Esta versión ya es la actual.",
} as const;
export type CodigoGestion = keyof typeof TEXTOS_GESTION;

export const textoGestion = (codigo: string): string =>
  Object.prototype.hasOwnProperty.call(TEXTOS_GESTION, codigo) ? TEXTOS_GESTION[codigo as CodigoGestion] : TEXTOS_GESTION.error_interno;

/** Aviso fijo de la lista y etiquetas de estado que se muestran junto a cada documento. */
export const TEXTO_AVISO_NO_USAR = "Un documento marcado «no usar» se queda aquí, pero ningún análisis lo lee.";
export const ETIQUETAS_ESTADO = { listo: "Listo", solo_imagen: "Solo imagen: aún no se puede leer", no_usar: "No se usa", quitado: "Quitado", anterior: "Versión anterior" } as const;
