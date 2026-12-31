// lib/documentos-cliente/textosOperaciones.ts
// docs-1b-C1 — Textos PROPIOS de las operaciones sobre un documento (usar / no usar, quitar, restaurar). Español cotidiano, sin jerga ni ids. TODOS PROVISIONALES hasta que Raúl los apruebe (los de «usar» ya están
// aprobados). H-V204: NINGUNO promete ni niega que un análisis lea el documento. Los textos de los errores con código los pone el servidor (se inyectan como en la subida). «n» es SIEMPRE el nombre ya recortado
// para mostrar (`nombreParaMostrar`); el nombre completo solo va en el `title`.
import { TEXTOS_PANTALLA } from "./textos";

const q = (n: string) => `«${n}»`;
/** «la versión 3 de «X»» (o «esta versión de «X»» si no se sabe el número). */
const laVersion = (n: string, v?: number) => (v === undefined ? `esta versión de ${q(n)}` : `la versión ${v} de ${q(n)}`);
const LaVersion = (n: string, v?: number) => laVersion(n, v).replace(/^./, (c) => c.toUpperCase());

/** Lo que la constancia guarda de verdad (`documentosEliminados/{docId}`: nombre, número de versión, fecha y un identificador interno derivado del contenido que no se muestra ni permite recuperarlo). */
export const CONSTANCIA = "Solo queda constancia de que existió: su nombre, sus números de versión y la fecha.";

export const TEXTOS_OPERACIONES = {
  // Botones y nombres accesibles (cada uno dice el nombre del archivo).
  usar: "Usar",
  quitar: "Quitar",
  restaurar: "Restaurar",
  deshacer: "Deshacer",
  cerrar: "Cerrar",
  guardando: "Guardando…",
  usarDe: (n: string) => `Usar ${q(n)}`,
  quitarDe: (n: string) => `Quitar ${q(n)}`,
  quitarVersionDe: (n: string, v: number) => `Quitar la versión ${v} de ${q(n)}`,
  restaurarDe: (n: string) => `Restaurar ${q(n)}`,
  restaurarVersionDe: (n: string, v: number) => `Restaurar la versión ${v} de ${q(n)}`,
  ponerComoActual: "Poner como actual",
  ponerDe: (n: string, v: number) => `Poner como actual: la versión ${v} de ${q(n)}`,
  eliminar: "Eliminar definitivamente",
  eliminarDe: (n: string) => `Eliminar definitivamente ${q(n)}`,
  terminarEliminar: "Terminar de eliminar",
  terminarEliminarDe: (n: string) => `Terminar de eliminar ${q(n)}`,
  eliminando: "Eliminando…",
  cancelar: "Cancelar",
  intentarDeNuevo: "Intentar de nuevo",
  deshacerDe: (n: string) => `Deshacer: quitar ${q(n)}`,
  cerrarAviso: "Cerrar el aviso",
  guardandoCambio: (n: string) => `Guardando un cambio en ${q(n)}…`,
  // Éxitos (el servidor ya lo confirmó).
  usarSi: (n: string) => `Marcamos ${q(n)} para usar.`,
  usarNo: (n: string) => `Marcamos ${q(n)} como «no usar». Se queda en la lista.`,
  quitado: (n: string) => `Quitamos ${q(n)} de la lista. Sigue guardado y puedes restaurarlo desde «Quitados».`,
  quitadoNoLibera: " Ojo: quitar no libera espacio en el total de documentos.",
  restaurado: (n: string) => `Restauramos ${q(n)}.`,
  // Con el nombre del archivo (el texto del servidor no lo trae). El botón «Poner como actual» existe desde C2 (una prueba fija que el texto y el botón dicen lo mismo).
  restauradoAnterior: (n: string) => `Restauramos esta versión de ${q(n)}, pero ya hay una más reciente como actual. Si quieres que esta sea la actual, usa «Poner como actual».`,
  ahoraActual: (n: string, v?: number) => `${LaVersion(n, v)} ahora es la actual.`,
  yaActual: (n: string, v?: number) => `${LaVersion(n, v)} ya era la actual.`,
  eliminado: (n: string) => `Eliminamos ${q(n)} y todas sus versiones. ${CONSTANCIA}`,
  terminadoEliminar: (n: string) => `Terminamos de eliminar ${q(n)}.`,
  yaNoEsta: (n: string) => `${q(n)} ya no está. Actualizamos la lista.`,
  yaUsarSi: (n: string) => `${q(n)} ya estaba marcado para usar.`,
  yaUsarNo: (n: string) => `${q(n)} ya estaba marcado como «no usar».`,
  yaQuitado: (n: string) => `${q(n)} ya estaba quitado.`,
  yaEnLista: (n: string) => `${q(n)} ya estaba en la lista.`,
  // Fallos sin código propio del servidor.
  sesion: TEXTOS_PANTALLA.errorSesion,
  sinAcceso: TEXTOS_PANTALLA.errorSinAcceso,
  sinPermiso: "No tienes permiso para hacer este cambio.",
  listaActualizada: " Actualizamos la lista.",
  // Caso AMBIGUO: no se sabe si el servidor escribió. NINGUNA frase afirma un negativo («no se aplicó»): con un corte por tiempo o de red el servidor puede seguir guardando y la recarga puede ser anterior a su escritura.
  revisando: (n: string) => `Revisando cómo quedó ${q(n)}…`,
  segunListaUsarSi: (n: string) => `Según la lista, ${q(n)} quedó marcado para usar.`,
  segunListaUsarNo: (n: string) => `Según la lista, ${q(n)} quedó marcado como «no usar».`,
  segunListaQuitado: (n: string) => `Según la lista, ${q(n)} quedó quitado. Sigue guardado y puedes restaurarlo desde «Quitados».`,
  segunListaRestaurado: (n: string) => `Según la lista, ${q(n)} quedó en la lista.`,
  segunListaIgual: (n: string) => `Según la lista, ${q(n)} sigue igual. Si el cambio aún se está guardando, puede aparecer en un momento; revisa la lista.`,
  segunListaPonerActual: (n: string, v?: number) => `Según la lista, ${laVersion(n, v)} quedó como la actual.`,
  segunListaEliminado: (n: string) => `Según la lista, ${q(n)} ya no está.`,
  segunListaAMedias: (n: string) => `Según la lista, la eliminación de ${q(n)} quedó a medias. En un par de minutos podrás terminarla con «Terminar de eliminar».`,
  segunListaNoAparece: (n: string) => `Según la lista, ${q(n)} ya no aparece. Revisa la lista.`,
  // Diálogo «Eliminar definitivamente» (C2). Título y botón EXACTOS: «Eliminar definitivamente».
  dialogoTitulo: "Eliminar definitivamente",
  dialogoCuerpo: (n: string, versiones: number) =>
    `${versiones <= 1 ? `Se borrarán ${q(n)} y su archivo.` : `Se borrarán ${q(n)}, sus ${versiones} versiones y sus archivos.`} No se puede deshacer. ${CONSTANCIA} Al eliminar se libera espacio en el total de documentos.`,
  // Diálogo de salida con operaciones en curso (C2): «se cancelan» sería falso para ellas, por eso el texto es propio.
  salidaOperaciones: "Hay un cambio en marcha en tus documentos. Si sales ahora, se terminará de guardar igual, pero no verás el resultado. ¿Quieres salir?",
  esperar: "Esperar",
  salir: "Salir",
  noPudimosConfirmar: "No pudimos confirmar el cambio. Revisa la lista antes de intentarlo de nuevo.",
} as const;
