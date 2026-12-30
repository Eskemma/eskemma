"use client";

// app/components/shared/documentos/useAvisoSalida.ts
// docs-1b-B — Avisa antes de salir mientras haya archivos subiéndose. CUBRE: cerrar o recargar la pestaña (`beforeunload`, con el aviso propio del navegador, que no deja poner texto) y los clics en enlaces
// INTERNOS (barra lateral, cabecera): clic en fase de captura, ANTES de que el enlace de Next lo atienda. NO CUBRE: el botón «atrás/adelante» del navegador ni un `router.push` que haga otro código (declarado).
// Sin librerías ni hacks de historial. La decisión de «¿este clic sale de la página?» es pura (`debeAvisarAlSalir`).
import { useEffect } from "react";
import { debeAvisarAlSalir } from "@/lib/documentos-cliente/salida";

export function useAvisoSalida(activo: boolean, texto: string) {
  useEffect(() => {
    if (!activo) return;
    const antesDeCerrar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const alHacerClic = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (!a) return;
      const avisar = debeAvisarAlSalir(
        { href: a.getAttribute("href"), target: a.getAttribute("target"), download: a.hasAttribute("download"), button: e.button, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey, defaultPrevented: e.defaultPrevented },
        { origin: window.location.origin, pathname: window.location.pathname, search: window.location.search },
      );
      if (avisar && !window.confirm(texto)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", antesDeCerrar);
    document.addEventListener("click", alHacerClic, true);
    return () => {
      window.removeEventListener("beforeunload", antesDeCerrar);
      document.removeEventListener("click", alHacerClic, true);
    };
  }, [activo, texto]);
}
