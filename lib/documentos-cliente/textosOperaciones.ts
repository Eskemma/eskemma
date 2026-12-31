// lib/documentos-cliente/textosOperaciones.ts
// docs-1b-C1 — Textos PROPIOS de las operaciones sobre un documento (usar / no usar, quitar, restaurar). Español cotidiano, sin jerga ni ids. TODOS PROVISIONALES hasta que Raúl los apruebe (los de «usar» ya están
// aprobados). H-V204: NINGUNO promete ni niega que un análisis lea el documento. Los textos de los errores con código los pone el servidor (se inyectan como en la subida). «n» es SIEMPRE el nombre ya recortado
// para mostrar (`nombreParaMostrar`); el nombre completo solo va en el `title`.
import { TEXTOS_PANTALLA } from "./textos";

const q = (n: string) => `«${n}»`;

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
  deshacerDe: (n: string) => `Deshacer: quitar ${q(n)}`,
  cerrarAviso: "Cerrar el aviso",
  guardandoCambio: (n: string) => `Guardando un cambio en ${q(n)}…`,
  // Éxitos (el servidor ya lo confirmó).
  usarSi: (n: string) => `Marcamos ${q(n)} para usar.`,
  usarNo: (n: string) => `Marcamos ${q(n)} como «no usar». Se queda en la lista.`,
  quitado: (n: string) => `Quitamos ${q(n)} de la lista. Sigue guardado y puedes restaurarlo desde «Quitados».`,
  quitadoNoLibera: " Ojo: quitar no libera espacio en el total de documentos.",
  restaurado: (n: string) => `Restauramos ${q(n)}.`,
  restauradoAnteriorRespaldo: (n: string) => `Restauramos esta versión de ${q(n)}, pero ya hay una más reciente como actual. Si quieres que esta sea la actual, usa «Poner como actual».`,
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
  segunListaNoAparece: (n: string) => `Según la lista, ${q(n)} ya no aparece. Revisa la lista.`,
  noPudimosConfirmar: "No pudimos confirmar el cambio. Revisa la lista antes de intentarlo de nuevo.",
} as const;
