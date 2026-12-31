// lib/moddulo/documentos/textosGestion.ts
// Textos en español cotidiano de las operaciones sobre la LISTA de documentos (1a-2a: listar, usar/no usar, quitar, restaurar, poner como actual). Puro: importable desde el cliente.
// TODOS PROVISIONALES hasta que Raúl los apruebe. C1 (H-V204): los textos de «usar / no usar» NO prometen ni niegan que un análisis lea el documento. Sin jerga, sin códigos ni ids. Un código desconocido NUNCA se muestra tal cual: cae al texto de «no pudimos confirmar».
export const TEXTOS_GESTION = {
  // Errores (el cambio NO se hizo, salvo `error_interno`, que es ambiguo y lo dice).
  solicitud_invalida: "No pudimos entender la solicitud. Recarga la lista e inténtalo de nuevo.",
  documento_no_encontrado: "No encontramos ese documento.",
  solo_vigente: "Solo la versión actual de un documento se puede marcar para usar o no usar.",
  lista_llena: "La lista ya tiene 40 documentos. Quita alguno para poder restaurar o poner este como actual.",
  // 1a-2b (eliminar definitivamente).
  falta_confirmar: "Para eliminar de verdad confirma la acción. Se borrarán el documento, sus versiones y sus archivos y no se podrá recuperar.",
  solo_duenio: "Solo la persona dueña del proyecto puede eliminar un documento de forma definitiva.",
  se_esta_eliminando: "Este documento se está eliminando. Inténtalo en un momento.",
  eliminacion_incompleta: "Empezamos a eliminar el documento, pero no pudimos terminar. Vuelve a intentarlo para completarlo.",
  error_interno: "No pudimos CONFIRMAR el cambio. Recarga la lista para ver cómo quedó.",
  // Resultados correctos (`ya` = no hizo falta cambiar nada).
  usar_si: "Marcamos este documento para usar.",
  usar_no: "Marcamos este documento como «no usar». Se queda en la lista.",
  quitado: "Quitamos el documento de la lista. Sigue guardado y lo puedes restaurar.",
  ya_quitado: "Ese documento ya estaba quitado.",
  restaurado_actual: "Restauramos el documento.",
  restaurado_anterior: "Restauramos esta versión, pero ya hay una más reciente como actual. Si quieres que esta sea la actual, usa «Poner como actual».",
  ya_en_lista: "Ese documento ya estaba en la lista.",
  ahora_actual: "Esta versión ahora es la actual.",
  ya_actual: "Esta versión ya es la actual.",
  eliminado: "Eliminamos el documento y todas sus versiones. Solo queda constancia de que existió: su nombre, sus números de versión y la fecha.",
  eliminado_terminado: "Terminamos de eliminar el documento.",
} as const;
export type CodigoGestion = keyof typeof TEXTOS_GESTION;

export const textoGestion = (codigo: string): string =>
  Object.prototype.hasOwnProperty.call(TEXTOS_GESTION, codigo) ? TEXTOS_GESTION[codigo as CodigoGestion] : TEXTOS_GESTION.error_interno;

/** Aviso fijo de la lista y etiquetas de estado que se muestran junto a cada documento. */
export const TEXTO_AVISO_NO_USAR = "Los documentos marcados «no usar» se quedan en la lista.";
export const ETIQUETAS_ESTADO = { listo: "Listo", solo_imagen: "Solo imagen: aún no se puede leer", no_usar: "No usar", quitado: "Quitado", anterior: "Versión anterior" } as const;

/** Lo que contesta `registrar` cuando el mismo contenido está en plena eliminación (1a-2b). */
export const TEXTO_REGISTRAR_ELIMINANDO = "Ese documento se está eliminando. Inténtalo en un momento.";
