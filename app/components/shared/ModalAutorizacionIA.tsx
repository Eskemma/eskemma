"use client";

// H-V112 — generic authorization modal for a PAID call (the model and/or a paid search). The first one to use it is the
// web electoral context of F2; «Nuevo análisis» keeps ModalM1 (verified in 0b-3) until the F2 motors cut migrates it.
// The same pattern as ModalM1, on purpose (a static test pins it): focus trap (useFocusTrap), Escape (useEscapeKey),
// and the confirm button locks at once and synchronously (crearConfirmacionUnica): a second click in the same frame is
// not a second payment. While busy nothing closes it. The first focusable element is «Cancelar».
// Contrast (lib/design/contrasteContextoWeb.test.ts): body black-eske-10 / #C7D6E0 on #18324A; button
// white-eske on bluegreen-eske; error red-eske-60 / red-eske-10.

import { useRef, useState } from "react";
import { useFocusTrap } from "@/app/hooks/useFocusTrap";
import { useEscapeKey } from "@/app/hooks/useEscapeKey";
import { crearConfirmacionUnica } from "@/lib/moddulo/autorizacionIA";
import type { TextosModalAutorizacionIA } from "@/lib/moddulo/textosAutorizacionIA";

interface Props {
  textos: TextosModalAutorizacionIA;
  /** Failure of the last attempt (only for failures that allow trying again). */
  error?: string | null;
  ocupado?: boolean;
  /** The ONLY place that sends the authorization: the caller builds the request with `autorizarIA: true` here. */
  onConfirmar: () => void;
  onCancelar: () => void;
}

export default function ModalAutorizacionIA({ textos, error, ocupado = false, onConfirmar, onCancelar }: Props) {
  const containerRef = useFocusTrap(true) as React.RefObject<HTMLDivElement>;
  const unica = useRef(crearConfirmacionUnica()).current;
  const [enviado, setEnviado] = useState(false);
  const bloqueado = ocupado || enviado;
  const confirmar = () => {
    if (bloqueado) return;
    unica.intentar(() => {
      setEnviado(true);
      onConfirmar();
    });
  };
  const cancelarSiLibre = () => {
    if (!bloqueado) onCancelar();
  };
  useEscapeKey(true, cancelarSiLibre);
  const idTitulo = useRef(`modal-autorizacion-ia-${Math.random().toString(36).slice(2, 8)}`).current;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black-eske/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) cancelarSiLibre();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className="bg-white-eske dark:bg-[#18324A] rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6"
      >
        <h2 id={idTitulo} className="font-bold text-black-eske dark:text-[#EAF2F8] mb-2">{textos.titulo}</h2>
        {textos.parrafos.map((p, i) => (
          <p key={i} className="text-sm text-black-eske-10 dark:text-[#C7D6E0] mt-1">{p}</p>
        ))}
        {error && (
          <p role="alert" className="text-sm text-red-eske-60 dark:text-red-eske-10 mt-3 leading-relaxed">{error}</p>
        )}
        <div className="flex gap-3 mt-5">
          <button
            type="button"
            onClick={onCancelar}
            disabled={bloqueado}
            className="flex-1 min-h-[44px] py-2.5 bg-gray-eske-20 dark:bg-white/10 text-black-eske dark:text-[#EAF2F8] rounded-lg text-sm font-medium hover:bg-gray-eske-30 dark:hover:bg-white/15 transition-colors disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-bluegreen-eske dark:focus-visible:outline-blue-eske-30"
          >
            {textos.cancelar}
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={bloqueado}
            className="flex-1 min-h-[44px] py-2.5 bg-bluegreen-eske text-white-eske rounded-lg text-sm font-medium hover:bg-bluegreen-eske-60 transition-colors disabled:opacity-50 flex items-center justify-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-bluegreen-eske dark:focus-visible:outline-blue-eske-30"
          >
            {bloqueado && <span className="w-3.5 h-3.5 border-2 border-white-eske border-t-transparent rounded-full animate-spin" aria-hidden />}
            {textos.confirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
