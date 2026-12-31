"use client";

// app/components/shared/documentos/DialogoConfirmar.tsx
// docs-1b-C2 — Diálogo propio de CONFIRMAR una acción que no se puede deshacer («Eliminar definitivamente»). Mismo molde que `DialogoSalida` (que no se toca): `role="alertdialog"`, `aria-labelledby` (título) y
// `aria-describedby` (cuerpo), foco inicial en «Cancelar» (el botón seguro), el Tab da la vuelta entre sus dos botones, Escape = cancelar, el foco vuelve a quien lo abrió, botones de 44 px, claro y oscuro.
// Mientras la petición va (`enCurso`): los dos botones quedan `aria-disabled` (el foco no se pierde), Escape no cierra y el fondo no es clicable. El error de la última vez va DENTRO (`role="alert"`) y el diálogo no se cierra.
// Genérico: solo recibe textos y acciones (sin nombres de Moddulo ni rutas). Se pide confirmar con un botón, NUNCA escribiendo el nombre del archivo.
import { useEffect, useId, useRef } from "react";
import { BOTON_44, CAJA_ERROR, FOCO, SECUNDARIO, TEXTO_PRINCIPAL } from "./estilos";

interface Props {
  textos: { titulo: string; cuerpo: string; confirmar: string; cancelar: string; enCurso: string };
  /** La petición va: botones sin efecto y el diálogo no se cierra. */
  enCurso: boolean;
  /** Error de la última vez (el diálogo sigue abierto para intentarlo de nuevo o cancelar). */
  error: string | null;
  onConfirmar: () => void;
  onCancelar: () => void;
}

export default function DialogoConfirmar({ textos, enCurso, error, onConfirmar, onCancelar }: Props) {
  const idTitulo = useId();
  const idCuerpo = useId();
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const confirmarRef = useRef<HTMLButtonElement>(null);
  // Siempre las últimas versiones (el listener se registra una sola vez).
  const estado = useRef({ enCurso, onCancelar });
  useEffect(() => {
    estado.current = { enCurso, onCancelar };
  });

  useEffect(() => {
    const quienAbrio = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelarRef.current?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (!estado.current.enCurso) estado.current.onCancelar();
        return;
      }
      if (e.key !== "Tab") return;
      // Solo hay dos botones: el foco da la vuelta entre ellos.
      const a = cancelarRef.current;
      const b = confirmarRef.current;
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
      <div role="alertdialog" aria-modal="true" aria-labelledby={idTitulo} aria-describedby={idCuerpo} aria-busy={enCurso} className="w-full max-w-md rounded-2xl bg-white-eske p-6 shadow-2xl dark:bg-[#18324A]">
        <h2 id={idTitulo} className={`m-0 text-lg font-semibold ${TEXTO_PRINCIPAL}`}>{textos.titulo}</h2>
        <p id={idCuerpo} className={`mt-3 text-sm ${SECUNDARIO}`}>{textos.cuerpo}</p>
        {error && <p role="alert" className={`${CAJA_ERROR} mt-3`}>{error}</p>}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={cancelarRef} type="button" aria-disabled={enCurso || undefined} onClick={() => { if (!enCurso) onCancelar(); }} className={`${BOTON_44} aria-disabled:cursor-not-allowed aria-disabled:opacity-60`}>{textos.cancelar}</button>
          <button
            ref={confirmarRef}
            type="button"
            aria-disabled={enCurso || undefined}
            onClick={() => { if (!enCurso) onConfirmar(); }}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-lg bg-red-eske-60 px-4 text-sm font-medium text-white-eske transition-colors hover:opacity-90 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 dark:bg-red-eske-10 dark:text-[#0B1620] ${FOCO}`}
          >
            {enCurso ? textos.enCurso : textos.confirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
