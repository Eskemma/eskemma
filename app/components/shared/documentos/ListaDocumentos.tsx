"use client";

// app/components/shared/documentos/ListaDocumentos.tsx
// docs-1b-A — Pantalla de documentos (SOLO LECTURA hasta C1; con `ops`, también «Usar», «Quitar»/«Deshacer» y «Restaurar»): pinta un `VistaPantalla` (todo el texto y las decisiones salen de `lib/documentos-cliente/vista.ts`). Sin rutas, sin ids ni nada de Moddulo:
// otra app solo cambia el adaptador. Los nombres de archivo los pone la persona: se pintan SIEMPRE como texto (React los escapa; nunca HTML). Los botones de acción solo existen si llegan `ops` y la vista trae `gestion`/`accion` (solo quien puede gestionar).
import { useEffect, useId, useRef } from "react";
import ErrorCarga from "@/app/components/shared/ErrorCarga";
import type { AccionDocumento, AvisoOperacion, Deshacer, DestinoFoco, OrigenOperacion } from "@/lib/documentos-cliente/operaciones";
import type { FilaVista, QuitadoVista, VersionVista, VistaPantalla } from "@/lib/documentos-cliente/vista";
import { TEXTOS_OPERACIONES as TO } from "@/lib/documentos-cliente/textosOperaciones";
import { TEXTOS_PANTALLA } from "@/lib/documentos-cliente/textos";
import { BOTON_44, CAJA_AVISO, CAJA_ERROR, SECUNDARIO, TARJETA, TEXTO_PRINCIPAL } from "./estilos";

/** Lo que la lista necesita para ofrecer las operaciones (C1). Sin esto la lista es de solo lectura. */
export interface OperacionesUI {
  enCurso: Record<string, { accion: AccionDocumento; docId: string }>;
  aviso: AvisoOperacion | null;
  errores: Record<string, string>;
  foco: { destino: DestinoFoco; n: number } | null;
  onOperar: (p: { accion: AccionDocumento; usar?: boolean; docId: string; clave: string; nombre: string; origen: OrigenOperacion }) => void;
  onDeshacer: (d: Deshacer) => void;
  onCerrarAviso: () => void;
}

interface Props {
  vista: VistaPantalla;
  ops?: OperacionesUI;
  onAlternarVersiones: (clave: string) => void;
  onAlternarQuitados: () => void;
  onAlternarInfo: () => void;
  onReintentar: () => void;
}

const Chevron = ({ abierto }: { abierto: boolean }) => (
  <svg className={`h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none ${abierto ? "rotate-90" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
  </svg>
);

/** Etiqueta de estado: SIEMPRE con texto (nunca solo color). */
const ETIQUETA: Record<FilaVista["estado"], string> = {
  listo: "border-gray-eske-30 text-black-eske-20 dark:border-white/20 dark:text-[#9AAEBE]",
  solo_imagen: "border-yellow-eske/40 bg-yellow-eske/10 text-brown-eske-60 dark:text-yellow-eske",
  no_usar: "border-yellow-eske/40 bg-yellow-eske/10 text-brown-eske-60 dark:text-yellow-eske",
};

/** Un botón que NO usa `disabled`: con el nombre ocupado queda `aria-disabled` y no hace nada (ni clic, ni Enter, ni Espacio), pero el foco no se pierde. */
const BLOQUEADO = "aria-disabled:cursor-not-allowed aria-disabled:opacity-60";

function Versiones({ items, etiqueta, clave, nombreCorto, ops }: { items: VersionVista[]; etiqueta: string; clave: string; nombreCorto: string; ops?: OperacionesUI }) {
  const bloqueado = !!ops?.enCurso[clave];
  return (
    <ul aria-label={etiqueta} className="mt-2 space-y-1 border-l-2 border-gray-eske-20 pl-3 dark:border-white/10">
      {items.map((v) => (
        <li key={v.clave} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className={`${SECUNDARIO} min-w-0`}>{v.meta}</span>
          <span className={`rounded-full border px-2 py-0.5 text-xs ${v.estado === "quitado" ? ETIQUETA.no_usar : ETIQUETA.listo}`}>{v.estadoTexto}</span>
          {ops && v.accion && (
            <button type="button" aria-disabled={bloqueado || undefined} onClick={() => { if (!bloqueado) ops.onOperar({ accion: v.accion === "restaurar" ? "restaurar" : "quitar", docId: v.docId, clave, nombre: nombreCorto, origen: "version" }); }}
              aria-label={v.accion === "restaurar" ? TO.restaurarVersionDe(nombreCorto, v.numero) : TO.quitarVersionDe(nombreCorto, v.numero)} className={`${BOTON_44} ${BLOQUEADO}`}>
              {bloqueado ? TO.guardando : v.accion === "restaurar" ? TO.restaurar : TO.quitar}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Fila({ f, onAlternar, ops }: { f: FilaVista; onAlternar: (clave: string) => void; ops?: OperacionesUI }) {
  const idVersiones = useId();
  const bloqueado = !!ops?.enCurso[f.clave];
  const error = ops?.errores[f.clave];
  return (
    <li aria-busy={bloqueado} className={`${TARJETA} p-4`}>
      {/* H-V205: en ancho angosto la etiqueta pasa DEBAJO del nombre y el nombre se parte (no se trunca); desde `sm` van lado a lado. */}
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-x-4">
        <div className="min-w-0 flex-1">
          <p tabIndex={-1} data-nombre-clave={f.clave} title={f.nombre} className={`break-words font-semibold ${TEXTO_PRINCIPAL}`}>{f.nombre}</p>
          <p className={`text-sm ${SECUNDARIO}`}>{f.meta}</p>
        </div>
        <span className={`w-fit shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${ETIQUETA[f.estado]}`}>{f.estadoTexto}</span>
      </div>
      {f.notaEscaneo && <p className={`mt-2 text-sm ${SECUNDARIO}`}>{f.notaEscaneo}</p>}
      {f.avisos.length > 0 && (
        <ul className={`mt-2 list-disc space-y-0.5 pl-5 text-sm ${SECUNDARIO}`}>
          {f.avisos.map((a, i) => <li key={i}>{a}</li>)}
        </ul>
      )}
      {ops && f.gestion && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" role="switch" aria-checked={f.gestion.usar} aria-disabled={bloqueado || undefined} aria-label={TO.usarDe(f.nombreCorto)}
            onClick={() => { if (!bloqueado) ops.onOperar({ accion: "usar", usar: !f.gestion!.usar, docId: f.docId, clave: f.clave, nombre: f.nombreCorto, origen: "fila" }); }} className={`${BOTON_44} gap-2 ${BLOQUEADO}`}>
            <span aria-hidden="true" className={`inline-block h-4 w-8 rounded-full border border-bluegreen-eske p-0.5 ${f.gestion.usar ? "bg-bluegreen-eske/30" : ""}`}><span className={`block h-2.5 w-2.5 rounded-full bg-bluegreen-eske transition-transform motion-reduce:transition-none ${f.gestion.usar ? "translate-x-4" : ""}`} /></span>
            <span>{bloqueado ? TO.guardando : TO.usar}</span>
          </button>
          <button type="button" aria-disabled={bloqueado || undefined} aria-label={TO.quitarDe(f.nombreCorto)}
            onClick={() => { if (!bloqueado) ops.onOperar({ accion: "quitar", docId: f.docId, clave: f.clave, nombre: f.nombreCorto, origen: "fila" }); }} className={`${BOTON_44} ${BLOQUEADO}`}>
            {TO.quitar}
          </button>
          {bloqueado && <span className="sr-only">{TO.guardandoCambio(f.nombreCorto)}</span>}
        </div>
      )}
      {error && <p role="alert" className={`${CAJA_ERROR} mt-2`}>{error}</p>}
      {f.versiones && (
        <div className="mt-2">
          <button type="button" onClick={() => onAlternar(f.clave)} aria-expanded={f.versiones.abierto} aria-controls={idVersiones} aria-label={`${f.versiones.etiqueta}: ${f.versiones.etiquetaAccesible}`}
            className={`${BOTON_44} gap-2 border-transparent`}>
            <Chevron abierto={f.versiones.abierto} />
            <span>{f.versiones.etiqueta}</span>
          </button>
          <div id={idVersiones} hidden={!f.versiones.abierto}>
            {f.versiones.abierto && <Versiones items={f.versiones.items} etiqueta={f.versiones.etiquetaAccesible} clave={f.clave} nombreCorto={f.nombreCorto} ops={ops} />}
          </div>
        </div>
      )}
    </li>
  );
}

function Quitado({ q, ops }: { q: QuitadoVista; ops?: OperacionesUI }) {
  const error = ops?.errores[q.clave];
  return (
    <li aria-busy={!!ops?.enCurso[q.clave]} className={`${TARJETA} p-4`}>
      <p tabIndex={-1} data-nombre-clave={q.clave} title={q.nombre} className={`break-words font-semibold ${TEXTO_PRINCIPAL}`}>{q.nombre}</p>
      <p className={`text-sm ${SECUNDARIO}`}>{q.versionesTexto}</p>
      {error && <p role="alert" className={`${CAJA_ERROR} mt-2`}>{error}</p>}
      <Versiones items={q.versiones} etiqueta={TEXTOS_PANTALLA.versionesDe(q.nombreCorto)} clave={q.clave} nombreCorto={q.nombreCorto} ops={ops} />
    </li>
  );
}

export default function ListaDocumentos({ vista, ops, onAlternarVersiones, onAlternarQuitados, onAlternarInfo, onReintentar }: Props) {
  const idInfo = useId();
  const idQuitados = useId();
  const idTitulo = useId();
  const encabezado = useRef<HTMLHeadingElement>(null);
  const botonDeshacer = useRef<HTMLButtonElement>(null);
  // A dónde va el foco tras una operación (la decisión es pura: `dondeVaElFoco`). «mismo_boton»: el foco nunca salió (los botones no se desactivan con `disabled`).
  useEffect(() => {
    const d = ops?.foco?.destino;
    if (!d || d.tipo === "mismo_boton") return;
    if (d.tipo === "deshacer" && botonDeshacer.current) botonDeshacer.current.focus();
    else if (d.tipo === "nombre") (document.querySelector<HTMLElement>(`[data-nombre-clave="${CSS.escape(d.clave)}"]`) ?? encabezado.current)?.focus();
    else encabezado.current?.focus();
  }, [ops?.foco?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (vista.tipo === "cargando") {
    return (
      <div role="status" aria-live="polite" className="space-y-3">
        <p className={`text-sm ${SECUNDARIO}`}>{vista.mensaje}</p>
        {[0, 1, 2].map((i) => <div key={i} aria-hidden="true" className="h-20 animate-pulse rounded-xl bg-gray-eske-20/60 motion-reduce:animate-none dark:bg-white/10" />)}
      </div>
    );
  }
  if (vista.tipo === "sin_acceso_rol") return <p role="status" className={CAJA_AVISO}>{vista.mensaje}</p>;
  if (vista.tipo === "error") {
    return vista.reintentar ? <ErrorCarga mensaje={vista.mensaje} onReintentar={onReintentar} compacto /> : <p role="alert" className={CAJA_ERROR}>{vista.mensaje}</p>;
  }
  return (
    <section aria-busy={vista.recargando} aria-labelledby={idTitulo} className="space-y-4">
      {/* Placa suave que separa la zona de subir del listado; la frase es el ENCABEZADO del listado (h2, bajo el h1 de la página). Peso medio y color primario, SIN subrayado ni flecha:
          no es un enlace. */}
      <div className="rounded-lg bg-blue-eske/10 px-4 py-3">
        <h2 id={idTitulo} ref={encabezado} tabIndex={-1} className="m-0 text-base font-medium text-bluegreen-eske dark:text-blue-eske-30">{vista.subtitulo}</h2>
      </div>
      {/* UNA sola región viva para el resultado de las operaciones (y su «Deshacer»): siempre montada para que el lector de pantalla anuncie el cambio una sola vez; sin temporizador. Los errores van en la fila (role=alert). */}
      {ops && (
        <div role="status" aria-live="polite" aria-atomic="true">
          {ops.aviso && (
            <div className={`${CAJA_AVISO} flex flex-wrap items-center gap-3`}>
              <span>{ops.aviso.texto}</span>
              {ops.aviso.deshacer && <button ref={botonDeshacer} type="button" onClick={() => ops.onDeshacer(ops.aviso!.deshacer!)} aria-label={TO.deshacerDe(ops.aviso.deshacer.nombre)} className={BOTON_44}>{TO.deshacer}</button>}
              <button type="button" onClick={ops.onCerrarAviso} aria-label={TO.cerrarAviso} className={BOTON_44}>{TO.cerrar}</button>
            </div>
          )}
        </div>
      )}
      {vista.soloVer && <p role="status" className={CAJA_AVISO}>{vista.soloVer}</p>}
      {vista.errorRecarga && (
        <div role="alert" className={`${CAJA_ERROR} flex flex-wrap items-center gap-3`}>
          <span>{vista.errorRecarga}</span>
          <button type="button" onClick={onReintentar} className={`${BOTON_44} border-red-eske-60 text-red-eske-60 dark:border-red-eske-10 dark:text-red-eske-10`}>{TEXTOS_PANTALLA.reintentar}</button>
        </div>
      )}
      <section aria-label="Contadores" className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className={`text-sm ${TEXTO_PRINCIPAL}`}>{vista.contadores.lista}</p>
        <p className={`text-sm ${TEXTO_PRINCIPAL}`}>{vista.contadores.total}</p>
        <button type="button" onClick={onAlternarInfo} aria-expanded={vista.contadores.infoAbierta} aria-controls={idInfo} className={`${BOTON_44} -ml-3 gap-2 border-transparent sm:ml-0`}>
          <span aria-hidden="true">ⓘ</span>
          <span>{vista.contadores.infoBoton}</span>
        </button>
      </section>
      <p id={idInfo} hidden={!vista.contadores.infoAbierta} className={`text-sm ${SECUNDARIO}`}>{vista.contadores.infoTexto}</p>
      {vista.avisosCupo.map((a) => <p key={a.clave} role="status" className={CAJA_AVISO}>{a.texto}</p>)}
      {vista.pendientes.map((p) => <p key={p.clave} role="status" className={CAJA_AVISO}>{p.texto}</p>)}
      {vista.vacia && <p className={`${TARJETA} p-6 text-center text-sm ${SECUNDARIO}`}>{vista.vacia}</p>}
      {vista.filas.length > 0 && (
        <ul aria-label="Documentos" className="space-y-3">
          {vista.filas.map((f) => <Fila key={f.clave} f={f} onAlternar={onAlternarVersiones} ops={ops} />)}
        </ul>
      )}
      {vista.avisoNoUsar && <p className={`text-sm ${SECUNDARIO}`}>{vista.avisoNoUsar}</p>}
      {vista.quitados && (
        <section aria-label={vista.quitados.titulo}>
          <h2 className="m-0">
            <button type="button" onClick={onAlternarQuitados} aria-expanded={vista.quitados.abierto} aria-controls={idQuitados} className={`${BOTON_44} gap-2 border-transparent`}>
              <Chevron abierto={vista.quitados.abierto} />
              <span>{vista.quitados.titulo}</span>
            </button>
          </h2>
          <ul id={idQuitados} hidden={!vista.quitados.abierto} className="mt-2 space-y-3">
            {vista.quitados.abierto && vista.quitados.items.map((q) => <Quitado key={q.clave} q={q} ops={ops} />)}
          </ul>
        </section>
      )}
    </section>
  );
}
