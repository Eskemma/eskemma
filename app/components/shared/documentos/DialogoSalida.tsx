"use client";

// app/components/shared/documentos/DialogoSalida.tsx
// docs-1b-B3 — Diálogo propio de «hay archivos subiéndose, ¿salir?» (reemplaza a `window.confirm`). `role="alertdialog"`, foco inicial en «Seguir subiendo», el Tab da la vuelta entre sus dos botones, Escape = seguir
// subiendo, el foco vuelve a quien lo abrió, botones de 44 px, claro y oscuro. Mismos tokens que `ModalAutorizacionIA` (panel `bg-white-eske dark:bg-[#18324A]`). Genérico: solo recibe textos y dos acciones.
import { useEffect, useId, useRef } from "react";
import { BOTON_44, FOCO, TEXTO_PRINCIPAL } from "./estilos";

interface Props {
  textos: { mensaje: string; seguir: string; salir: string };
  onSeguir: () => void;
  onSalir: () => void;
}

export default function DialogoSalida({ textos, onSeguir, onSalir }: Props) {
  const idMensaje = useId();
  const seguirRef = useRef<HTMLButtonElement>(null);
  const salirRef = useRef<HTMLButtonElement>(null);
  const onSeguirRef = useRef(onSeguir);
  useEffect(() => {
    onSeguirRef.current = onSeguir;
  });

  useEffect(() => {
    const quienAbrio = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    seguirRef.current?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onSeguirRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      // Solo hay dos botones: el foco da la vuelta entre ellos.
      const a = seguirRef.current;
      const b = salirRef.current;
      if (!a || !b) return;
      e.preventDefault();
      (document.activeElement === a ? b : a).focus();
    };
    document.addEventListener("keydown", alTeclear, true);
    return () => {
      document.removeEventListener("keydown", alTeclear, true);
      quienAbrio?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black-eske/50 p-4">
      <div role="alertdialog" aria-modal="true" aria-describedby={idMensaje} className="w-full max-w-md rounded-2xl bg-white-eske p-6 shadow-2xl dark:bg-[#18324A]">
        <p id={idMensaje} className={`text-base ${TEXTO_PRINCIPAL}`}>{textos.mensaje}</p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={salirRef} type="button" onClick={onSalir} className={BOTON_44}>{textos.salir}</button>
          <button ref={seguirRef} type="button" onClick={onSeguir} className={`inline-flex min-h-[44px] items-center justify-center rounded-lg bg-bluegreen-eske px-4 text-sm font-medium text-white-eske transition-colors hover:opacity-90 dark:bg-blue-eske-30 dark:text-[#0B1620] ${FOCO}`}>{textos.seguir}</button>
        </div>
      </div>
    </div>
  );
}
