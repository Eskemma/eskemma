"use client";

// app/components/shared/documentos/SubidaDocumentos.tsx
// docs-1b-B — Control de subida y cola por archivo: pinta un `VistaSubida` (todo texto y decisión sale de `lib/documentos-cliente/vistaSubida.ts`). Genérico: sin rutas, sin Firebase, sin Moddulo.
// Accesibilidad: botones ≥ 44 px, `role="progressbar"` con valores, región `aria-live="polite"` para los cambios de estado, todo operable con teclado. Los nombres se pintan SIEMPRE como texto.
import { useId, useRef } from "react";
import type { VistaSubida } from "@/lib/documentos-cliente/vistaSubida";
import { TEXTOS_SUBIDA } from "@/lib/documentos-cliente/textosSubida";
import { BOTON_44, CAJA_AVISO, CAJA_ERROR, SECUNDARIO, TARJETA, TEXTO_PRINCIPAL } from "./estilos";

interface Props {
  vista: VistaSubida;
  accept: string;
  onElegir: (archivos: File[]) => void;
  onQuitar: (id: string) => void;
  onDescartar: (id: string) => void;
  onReintentar: (id: string) => void;
  onLimpiar: () => void;
}

export default function SubidaDocumentos({ vista, accept, onElegir, onQuitar, onDescartar, onReintentar, onLimpiar }: Props) {
  const entrada = useRef<HTMLInputElement>(null);
  const botonElegir = useRef<HTMLButtonElement>(null);
  const idAyuda = useId();
  if (!vista.visible) return null;
  return (
    <section aria-label={TEXTOS_SUBIDA.titulo} className={`${TARJETA} space-y-3 p-4 shadow-sm`}>
      <div className="flex flex-wrap items-center gap-3">
        <button ref={botonElegir} type="button" disabled={vista.desactivado} onClick={() => entrada.current?.click()} aria-describedby={idAyuda} className={BOTON_44}>
          {TEXTOS_SUBIDA.boton}
        </button>
        {/* El selector real va oculto: el botón de arriba lo abre y es el que recibe el foco. */}
        <input
          ref={entrada}
          type="file"
          multiple
          accept={accept}
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const lote = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (lote.length > 0) onElegir(lote);
          }}
        />
        {vista.hayTerminados && (
          <button type="button" onClick={onLimpiar} className={`${BOTON_44} border-transparent`}>
            {TEXTOS_SUBIDA.limpiar}
          </button>
        )}
      </div>
      <p id={idAyuda} className={`text-sm ${SECUNDARIO}`}>{vista.ayuda}</p>
      {vista.avisoCupo && <p role="status" className={CAJA_AVISO}>{vista.avisoCupo}</p>}
      {vista.motivoDesactivado && <p role="status" className={CAJA_AVISO}>{vista.motivoDesactivado}</p>}
      {vista.avisoExcedidos && <p role="status" className={CAJA_AVISO}>{vista.avisoExcedidos}</p>}
      <div aria-live="polite" aria-label={TEXTOS_SUBIDA.region}>
        {vista.items.length > 0 && (
          <ul className="space-y-2">
            {vista.items.map((i) => (
              <li key={i.clave} className="rounded-lg border border-gray-eske-20 p-3 dark:border-white/10">
                <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <p title={i.nombreCompleto} className={`min-w-0 break-words font-medium ${TEXTO_PRINCIPAL}`}>{i.nombre}</p>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {i.puedeReintentar && (
                      <button type="button" onClick={() => onReintentar(i.clave)} className={BOTON_44}>
                        {TEXTOS_SUBIDA.reintentar}
                      </button>
                    )}
                    {i.puedeDescartar && (
                      <button
                        type="button"
                        onClick={() => {
                          onDescartar(i.clave);
                          // La fila desaparece: el foco vuelve al botón de elegir archivos.
                          botonElegir.current?.focus();
                        }}
                        className={BOTON_44}
                      >
                        {TEXTOS_SUBIDA.descartar}
                        <span className="sr-only">: {i.nombre}</span>
                      </button>
                    )}
                    {i.puedeQuitar && (
                      <button type="button" onClick={() => {
                          onQuitar(i.clave);
                          // La fila desaparece: el foco no se pierde, vuelve al botón de elegir archivos.
                          botonElegir.current?.focus();
                        }} className={BOTON_44}>
                        {TEXTOS_SUBIDA.quitar}
                        <span className="sr-only">: {i.nombre}</span>
                      </button>
                    )}
                  </div>
                </div>
                <p className={i.esError ? `mt-2 ${CAJA_ERROR}` : `mt-1 text-sm ${SECUNDARIO}`}>{i.estadoTexto}</p>
                {i.progreso !== null && (
                  <div className="mt-2 flex items-center gap-2">
                    <div role="progressbar" aria-label={i.etiquetaProgreso} aria-valuemin={0} aria-valuemax={100} aria-valuenow={i.progreso} className="h-2 flex-1 overflow-hidden rounded-full bg-gray-eske-20 dark:bg-white/10">
                      <div className="h-full bg-bluegreen-eske dark:bg-blue-eske-30" style={{ width: `${i.progreso}%` }} />
                    </div>
                    <span aria-hidden="true" className={`w-10 text-right text-xs ${SECUNDARIO}`}>{i.progreso} %</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
