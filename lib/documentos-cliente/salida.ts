// lib/documentos-cliente/salida.ts
// docs-1b-B — Decisión PURA de cuándo avisar «hay archivos subiéndose» al hacer clic en un enlace. Cierra/recarga la pestaña lo cubre `beforeunload` (otro mecanismo); aquí solo los enlaces INTERNOS.
// App Router no ofrece un evento oficial para interceptar la navegación interna: se usa un clic en fase de captura (sin librerías ni hacks de historial). Lo que NO cubre se declara en CLAUDE.md.
export interface ClicEnlace {
  href: string | null;
  target: string | null;
  download: boolean;
  button: number;
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
  alt: boolean;
  defaultPrevented: boolean;
}
export interface UbicacionActual {
  origin: string;
  pathname: string;
  search: string;
}

/** ¿Este clic sale de la página dentro de la app y por eso hay que avisar? (Enlaces externos, nueva pestaña, descargas, ancla de la misma página y clics modificados NO.) */
export function debeAvisarAlSalir(c: ClicEnlace, actual: UbicacionActual): boolean {
  if (c.defaultPrevented || c.button !== 0 || c.ctrl || c.meta || c.shift || c.alt || c.download || !c.href) return false;
  if (c.target && c.target !== "_self") return false;
  let u: URL;
  try {
    u = new URL(c.href, `${actual.origin}${actual.pathname}${actual.search}`);
  } catch {
    return false;
  }
  if (u.origin !== actual.origin) return false;
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  return !(u.pathname === actual.pathname && u.search === actual.search);
}

/** Ruta interna (ruta + búsqueda + ancla) a la que va un enlace, para navegar con el router después de confirmar. `null` si no es un enlace interno válido. */
export function rutaDeDestino(href: string | null, actual: UbicacionActual): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, `${actual.origin}${actual.pathname}${actual.search}`);
    if (u.origin !== actual.origin) return null;
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return null;
  }
}

/**
 * docs-1b-B3b (0.1) — Tras «Salir y cancelar» por un ENLACE, se vuelve a disparar el clic original sobre ese mismo enlace (con la marca `omitir` encendida solo durante ese clic, para que el aviso no lo intercepte
 * otra vez): así corren TODOS sus manejadores (cerrar el menú lateral, precarga y navegación de Next, recarga completa si es un `<a>` normal). Si el enlace ya no está en la página, se usa la alternativa
 * (navegar por ruta). La marca se apaga SIEMPRE, aunque el clic lance.
 */
export function reintentarClicEnlace(enlace: { isConnected: boolean; click: () => void }, omitir: { valor: boolean }, alternativa: () => void): void {
  if (!enlace.isConnected) {
    alternativa();
    return;
  }
  omitir.valor = true;
  try {
    enlace.click();
  } finally {
    omitir.valor = false;
  }
}
