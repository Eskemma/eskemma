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

/** Cuánto dura, como máximo, la confirmación de salida si la navegación no llega a ocurrir (ver `crearConfirmacionSalida`). */
export const MS_CONFIRMACION_SALIDA = 2000;

/**
 * docs-1b-B3c — «La persona ya confirmó salir en NUESTRO diálogo»: mientras esté activa, el aviso nativo del navegador (`beforeunload`) NO debe salir otra vez. `click()` solo pone la navegación en cola:
 * `beforeunload` se dispara DESPUÉS de que `reintentarClicEnlace` terminó y apagó su marca, así que la marca del clic no sirve para esto. Se enciende con `confirmar()`; se apaga con `reiniciar()` («Seguir
 * subiendo», Escape, reabrir el diálogo) o sola a los `ms` (si la navegación nunca ocurre, p. ej. otro manejador la cancela, el aviso nativo vuelve a proteger las subidas que siguen en curso). `beforeunload`
 * se dispara al INICIAR la navegación, mucho antes de 2 s. El temporizador se inyecta para poder probarlo sin esperar.
 */
export function crearConfirmacionSalida(
  programar: (f: () => void, ms: number) => unknown = (f, ms) => setTimeout(f, ms),
  cancelar: (h: unknown) => void = (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  ms: number = MS_CONFIRMACION_SALIDA,
) {
  let activa = false;
  let temporizador: unknown = null;
  const limpiar = () => {
    if (temporizador !== null) cancelar(temporizador);
    temporizador = null;
  };
  return {
    confirmar() {
      limpiar();
      activa = true;
      temporizador = programar(() => {
        activa = false;
        temporizador = null;
      }, ms);
    },
    reiniciar() {
      limpiar();
      activa = false;
    },
    /** ¿Ya confirmó salir? Si es así, `beforeunload` no debe avisar. */
    activa: () => activa,
  };
}
