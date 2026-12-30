"use client";

// app/components/shared/documentos/useAvisoSalida.ts
// docs-1b-B/B3 — Avisa antes de salir mientras haya archivos subiéndose. CUBRE: cerrar o recargar la pestaña (`beforeunload`: el aviso lo pone el NAVEGADOR y no deja cambiar texto ni estilo; no se toca) y los clics en
// enlaces INTERNOS (barra lateral, cabecera, logo, «Mis Proyectos»): clic en fase de captura, ANTES de que el enlace de Next lo atienda, con un diálogo propio (`DialogoSalida`). NO CUBRE: el botón «atrás/adelante» del
// navegador ni un `router.push` que haga otro código (declarado, H-V207). Sin librerías ni hacks de historial. La decisión de «¿este clic sale de la página?» es pura (`debeAvisarAlSalir`).
import { useCallback, useEffect, useRef, useState } from "react";
import { crearConfirmacionSalida, debeAvisarAlSalir, reintentarClicEnlace, rutaDeDestino } from "@/lib/documentos-cliente/salida";

export function useAvisoSalida(activo: boolean, navegar: (ruta: string) => void) {
  const [pendiente, setPendiente] = useState<{ ejecutar: () => void } | null>(null);
  // Encendida solo mientras se reintenta el clic ya confirmado: ese clic NO se vuelve a interceptar (0.1).
  const omitir = useRef({ valor: false });
  // B3c: «ya confirmó salir»: mientras esté activa, `beforeunload` no avisa (la persona ya contestó en nuestro diálogo). NO se apaga con el `finally` del reintento del clic: la recarga empieza después.
  const [confirmacion] = useState(() => crearConfirmacionSalida());

  // Si el trabajo termina mientras el diálogo está abierto, ya no hay nada que avisar: el diálogo se cierra.
  useEffect(() => {
    if (!activo) {
      setPendiente(null);
      confirmacion.reiniciar();
    }
  }, [activo, confirmacion]);

  useEffect(() => {
    if (!activo) return;
    const antesDeCerrar = (e: BeforeUnloadEvent) => {
      if (confirmacion.activa()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const alHacerClic = (e: MouseEvent) => {
      if (omitir.current.valor) return;
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (!a) return;
      const actual = { origin: window.location.origin, pathname: window.location.pathname, search: window.location.search };
      const avisar = debeAvisarAlSalir(
        { href: a.getAttribute("href"), target: a.getAttribute("target"), download: a.hasAttribute("download"), button: e.button, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey, defaultPrevented: e.defaultPrevented },
        actual,
      );
      if (!avisar) return;
      const ruta = rutaDeDestino(a.getAttribute("href"), actual);
      if (!ruta) return;
      e.preventDefault();
      e.stopPropagation();
      confirmacion.reiniciar();
      setPendiente({ ejecutar: () => reintentarClicEnlace(a, omitir.current, () => navegar(ruta)) });
    };
    window.addEventListener("beforeunload", antesDeCerrar);
    document.addEventListener("click", alHacerClic, true);
    return () => {
      window.removeEventListener("beforeunload", antesDeCerrar);
      document.removeEventListener("click", alHacerClic, true);
    };
  }, [activo, navegar, confirmacion]);
  // Al desmontar (la navegación ocurrió, o la pantalla se cerró) se cancela el temporizador pendiente.
  useEffect(() => () => confirmacion.reiniciar(), [confirmacion]);

  /** Pide salir por un camino que no es un enlace (p. ej. «Volver»): sin trabajo en curso ejecuta directo; con trabajo abre el diálogo. */
  const pedirSalir = useCallback(
    (ejecutar: () => void) => {
      if (!activo) ejecutar();
      else {
        confirmacion.reiniciar();
        setPendiente({ ejecutar });
      }
    },
    [activo, confirmacion],
  );
  // «Seguir subiendo» y Escape (el diálogo los manda aquí): la confirmación se apaga.
  const seguir = useCallback(() => {
    confirmacion.reiniciar();
    setPendiente(null);
  }, [confirmacion]);
  const salir = useCallback(() => {
    const p = pendiente;
    setPendiente(null);
    confirmacion.confirmar();
    p?.ejecutar();
  }, [pendiente, confirmacion]);

  return { dialogoAbierto: pendiente !== null, pedirSalir, seguir, salir };
}
