"use client";

// C4c-2b — vista «Volver a una versión anterior del análisis» (F2) DENTRO del diálogo del panel «Historial» (no es un segundo
// diálogo: el `role="dialog"`, `aria-modal`, la trampa de foco y el Escape son los del panel). Paralela a `VistaVolver` (F3).
// Solo pinta lo que decide `estadoVolverF2`; no tiene lógica propia. Sin reintento a ciegas: la única acción de confirmar
// existe en «confirmando». La casilla «Recuperar también los motores» solo se pinta si la pregunta ofreció una copia.

import type { Ref } from "react";
import {
  ofreceCasillaF2, ofreceConfirmarF2, ofreceVerHistorialF2, textoExitoVolverF2, TEXTOS_VISTA_VOLVER_F2, versionDelObjetivoF2, type EstadoVolverF2,
} from "@/lib/moddulo/versionado/estadoVolverF2";
import { fechaTextoDeFila } from "@/lib/moddulo/versionado/estadoVolver";
import { BOTON, CAJA_AVISO, CAJA_ERROR, FOCO, SECUNDARIO, TEXTO_PROCESO } from "./estilosPanel";

interface Props {
  estado: EstadoVolverF2;
  idTitulo: string;
  tituloRef: Ref<HTMLHeadingElement>;
  /** 2c-2a: el proyecto tiene hoy vínculo de PESTEL (dato del lector). */
  vinculoPestel: boolean;
  onCasilla: (marcada: boolean) => void;
  onConfirmar: () => void;
  onCancelar: () => void;
  onVerHistorial: () => void;
}

export default function VistaVolverF2({ estado, idTitulo, tituloRef, vinculoPestel, onCasilla, onConfirmar, onCancelar, onVerHistorial }: Props) {
  const { fase, objetivo, lineas, avisoHuella, mensajeError, copia, casilla, exito } = estado;
  const idAyuda = `${idTitulo}-ayuda-casilla`;
  const versionN = versionDelObjetivoF2(objetivo);
  return (
    <section className="space-y-3">
      <h2 id={idTitulo} ref={tituloRef} tabIndex={-1} className="text-base font-bold text-black-eske outline-none dark:text-[#EAF2F8]">
        {TEXTOS_VISTA_VOLVER_F2.titulo}
      </h2>

      {fase === "preguntando" && <p role="status" className={TEXTO_PROCESO}>{TEXTOS_VISTA_VOLVER_F2.preguntando}</p>}

      {(fase === "confirmando" || fase === "volviendo") && (
        <>
          {avisoHuella && <p role="status" className={CAJA_AVISO}>{TEXTOS_VISTA_VOLVER_F2.avisoHuella}</p>}
          <p className="text-sm text-black-eske dark:text-[#EAF2F8]">{TEXTOS_VISTA_VOLVER_F2.apertura(objetivo?.fechaTexto ?? null, versionN)}</p>
          {objetivo?.esPrevia && <p className={`text-sm ${SECUNDARIO}`}>{TEXTOS_VISTA_VOLVER_F2.lineaPrevia}</p>}
          {vinculoPestel && <p className={CAJA_AVISO}>{TEXTOS_VISTA_VOLVER_F2.avisoPestel}</p>}
          {lineas.length > 0 && (
            <ul className={`list-disc space-y-1 pl-5 text-sm ${SECUNDARIO}`}>
              {lineas.map((l) => <li key={l}>{l}</li>)}
            </ul>
          )}
        </>
      )}

      {ofreceCasillaF2(estado) && copia && (
        <div>
          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1 text-sm text-black-eske dark:text-[#EAF2F8]">
            <input
              type="checkbox"
              checked={casilla}
              onChange={(ev) => onCasilla(ev.target.checked)}
              aria-describedby={idAyuda}
              className={`mt-0.5 h-5 w-5 shrink-0 accent-bluegreen-eske ${FOCO}`}
            />
            <span>{TEXTOS_VISTA_VOLVER_F2.casilla(fechaTextoDeFila(copia.en), versionN)}</span>
          </label>
          <p id={idAyuda} className={`pl-8 text-sm ${SECUNDARIO}`}>{TEXTOS_VISTA_VOLVER_F2.ayudaCasilla}</p>
        </div>
      )}

      {fase === "volviendo" && <p role="status" className={TEXTO_PROCESO}>{TEXTOS_VISTA_VOLVER_F2.volviendo}</p>}

      {fase === "exito" && (
        <p role="status" className="text-sm text-black-eske dark:text-[#EAF2F8]">{textoExitoVolverF2(objetivo?.fechaTexto ?? null, exito, versionN)}</p>
      )}

      {fase === "error" && mensajeError && <p role="alert" className={CAJA_ERROR}>{mensajeError}</p>}

      <div className="flex flex-wrap gap-2">
        {ofreceConfirmarF2(estado) && (
          <>
            <button type="button" onClick={onCancelar} className={BOTON}>{TEXTOS_VISTA_VOLVER_F2.cancelar}</button>
            <button type="button" onClick={onConfirmar} className={`${BOTON} font-semibold`}>{TEXTOS_VISTA_VOLVER_F2.confirmar}</button>
          </>
        )}
        {fase === "exito" && <button type="button" onClick={onCancelar} className={BOTON}>{TEXTOS_VISTA_VOLVER_F2.cerrar}</button>}
        {fase === "error" && (
          <>
            {ofreceVerHistorialF2(estado) && <button type="button" onClick={onVerHistorial} className={`${BOTON} font-semibold`}>{TEXTOS_VISTA_VOLVER_F2.verHistorial}</button>}
            <button type="button" onClick={onCancelar} className={BOTON}>{TEXTOS_VISTA_VOLVER_F2.cerrar}</button>
          </>
        )}
      </div>
    </section>
  );
}
