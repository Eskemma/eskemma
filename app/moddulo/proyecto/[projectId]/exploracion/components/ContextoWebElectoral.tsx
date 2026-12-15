"use client";

// H-V112 — the web electoral context of F2 (projects OUTSIDE México). Before H-V112 the page paid Brave and the model
// every time F2 opened, without asking (H-V112) and without a project (H-V128). Now:
//   - when F2 opens, the hook only READS the cache (`modo: "cache"`, free);
//   - a search is paid only from the «Autorizar y buscar» button of ModalAutorizacionIA: it is the ONLY place in this
//     screen that sends `autorizarIA: true` (a static test pins it).
// The state lives in the page (one hook) because the widget is drawn in two places (the analysis panel and the
// Político section of the form); the modal is drawn once.
// Texts: lib/moddulo/contextoWebElectoral.ts and lib/moddulo/textosAutorizacionIA.ts (PROVISIONAL).

import { useCallback, useEffect, useRef, useState } from "react";
import ModalAutorizacionIA from "@/app/components/shared/ModalAutorizacionIA";
import { leerRespuestaGuardado } from "@/lib/moddulo/leerRespuestaGuardado";
import {
  TEXTO_BOTON_BUSCAR,
  TEXTO_BUSCANDO,
  TEXTO_LEYENDO,
  TEXTO_SIN_CONSULTA,
  TEXTO_SIN_RESULTADOS,
  vistaTrasBusqueda,
  vistaTrasLecturaCache,
  type VistaContextoWeb,
} from "@/lib/moddulo/contextoWebElectoral";
import { textosModalAutorizacionIA } from "@/lib/moddulo/textosAutorizacionIA";
import type { WebContextResult } from "@/lib/search/SearchProvider";

const RUTA = "/api/moddulo/f2/web-context";

/** The authorization the request carries. Written as a type with a name so that the ONLY value literal of the
 *  authorization in this file is the one in the modal's «Autorizar y buscar» (a static test counts them). */
type Autorizacion = Record<"autorizarIA", true>;

export interface ContextoWebElectoralEstado {
  vista: VistaContextoWeb;
  modalAbierto: boolean;
  abrirModal: () => void;
  cerrarModal: () => void;
  /** The authorized request; `extra` comes ONLY from the modal's «Autorizar y buscar». */
  buscar: (extra: Autorizacion) => void;
  etiquetaTerritorio: string;
}

function pedir(projectId: string, cuerpo: Record<string, unknown>) {
  return () =>
    fetch(RUTA, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId, tipo: "electoral", ...cuerpo }),
    });
}

/**
 * One hook per page. `habilitado` = the page loaded AND the project applies (outside México, electoral / gubernamental /
 * legislativo, with a territory). When it opens it only reads the cache; it never searches by itself.
 */
export function useContextoWebElectoral(projectId: string, habilitado: boolean, etiquetaTerritorio: string): ContextoWebElectoralEstado {
  const [vista, setVista] = useState<VistaContextoWeb>({ fase: "leyendo" });
  const [modalAbierto, setModalAbierto] = useState(false);
  const secuencia = useRef(0);
  const buscando = useRef(false);

  useEffect(() => {
    if (!habilitado || !projectId) return;
    const mia = ++secuencia.current;
    setVista({ fase: "leyendo" });
    void leerRespuestaGuardado(pedir(projectId, { modo: "cache" })).then(({ resp, datos }) => {
      if (mia !== secuencia.current) return;
      setVista(vistaTrasLecturaCache(resp, datos));
    });
  }, [projectId, habilitado]);

  const buscar = useCallback(
    (extra: Autorizacion) => {
      if (buscando.current) return;
      buscando.current = true;
      const mia = ++secuencia.current;
      setModalAbierto(false);
      setVista({ fase: "buscando" });
      void leerRespuestaGuardado(pedir(projectId, { modo: "buscar", ...extra })).then(({ resp, datos }) => {
        buscando.current = false;
        if (mia !== secuencia.current) return;
        setVista(vistaTrasBusqueda(resp, datos));
      });
    },
    [projectId]
  );

  return {
    vista,
    modalAbierto,
    abrirModal: () => {
      if (!buscando.current) setModalAbierto(true);
    },
    cerrarModal: () => setModalAbierto(false),
    buscar,
    etiquetaTerritorio,
  };
}

/** The authorization modal (drawn once by the page). */
export function ModalContextoWebElectoral({ ctx }: { ctx: ContextoWebElectoralEstado }) {
  if (!ctx.modalAbierto) return null;
  return (
    <ModalAutorizacionIA
      textos={textosModalAutorizacionIA("contexto_electoral_web", { territorio: ctx.etiquetaTerritorio })}
      onCancelar={ctx.cerrarModal}
      onConfirmar={() => ctx.buscar({ autorizarIA: true })}
    />
  );
}

function BotonBuscar({ ctx }: { ctx: ContextoWebElectoralEstado }) {
  return (
    <button
      type="button"
      onClick={ctx.abrirModal}
      className="mt-2 inline-flex items-center min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg border border-bluegreen-eske dark:border-blue-eske-30 text-xs font-medium text-bluegreen-eske dark:text-blue-eske-30 hover:bg-bluegreen-eske/10 dark:hover:bg-blue-eske-30/10 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-bluegreen-eske dark:focus-visible:outline-blue-eske-30"
    >
      {TEXTO_BOTON_BUSCAR}
    </button>
  );
}

/** The data view, moved AS IT WAS from the old `WebElectoralWidget` of page.tsx (only the props changed). */
function Indicadores({ data }: { data: WebContextResult }) {
  // Derive most recent date from indicators for badge
  const fechas = data.indicadores
    .map((i) => i.fecha)
    .filter(Boolean)
    .sort()
    .reverse();
  const fechaBadge = fechas[0] ?? null;

  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-blue-eske/20 bg-blue-eske/5 p-3">
        <div className="flex items-center gap-1.5 mb-2">
          <svg
            className="h-3.5 w-3.5 text-blue-eske-60 dark:text-blue-eske-20 flex-shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M2 12h20M12 2a15.3 15.3 0 010 20M12 2a15.3 15.3 0 000 20" />
          </svg>
          <span className="text-xs text-blue-eske-60 dark:text-blue-eske-20">
            Búsqueda web{fechaBadge ? ` · ${fechaBadge}` : ""}
          </span>
        </div>
        <ul className="space-y-1.5">
          {data.indicadores.map((ind, i) => (
            <li key={i} className="text-xs text-black-eske-40 dark:text-[#9AAEBE]">
              <span className="font-medium">{ind.nombre}:</span>{" "}
              {ind.valor}
              {ind.fecha ? (
                <span className="text-blue-eske-60 dark:text-blue-eske-20"> ({ind.fecha})</span>
              ) : null}
              {ind.url ? (
                <a
                  href={ind.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-1 text-blue-eske-60 dark:text-blue-eske-20 underline"
                  aria-label={`Fuente: ${ind.fuente}`}
                >
                  ↗
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The widget (drawn in the analysis panel and in the Político section). */
export default function ContextoWebElectoral({ ctx }: { ctx: ContextoWebElectoralEstado }) {
  const v = ctx.vista;
  if (v.fase === "leyendo" || v.fase === "buscando") {
    return (
      <p role="status" className="flex items-center gap-2 py-2 text-xs text-red-eske-60 dark:text-red-eske-10">
        <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" aria-hidden />
        {v.fase === "leyendo" ? TEXTO_LEYENDO : TEXTO_BUSCANDO}
      </p>
    );
  }
  if (v.fase === "datos") {
    if (!v.resultado.disponible || v.resultado.indicadores.length === 0) {
      return <p className="text-xs italic text-black-eske-10 dark:text-[#9AAEBE]">{TEXTO_SIN_RESULTADOS}</p>;
    }
    return <Indicadores data={v.resultado} />;
  }
  if (v.fase === "sin_consulta") {
    return (
      <div>
        <p className="text-xs italic text-black-eske-10 dark:text-[#9AAEBE]">{TEXTO_SIN_CONSULTA}</p>
        <BotonBuscar ctx={ctx} />
      </div>
    );
  }
  if (v.fase === "sin_resultados") {
    return <p className="text-xs italic text-black-eske-10 dark:text-[#9AAEBE]">{TEXTO_SIN_RESULTADOS}</p>;
  }
  return (
    <div>
      <p role="alert" className="text-xs text-red-eske-60 dark:text-red-eske-10 leading-relaxed">{v.mensaje}</p>
      {v.buscar && <BotonBuscar ctx={ctx} />}
    </div>
  );
}
