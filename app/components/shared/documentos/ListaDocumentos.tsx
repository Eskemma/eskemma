"use client";

// app/components/shared/documentos/ListaDocumentos.tsx
// docs-1b-A — Pantalla de documentos (SOLO LECTURA hasta C1; con `ops`, también «Usar», «Quitar»/«Deshacer» y «Restaurar»): pinta un `VistaPantalla` (todo el texto y las decisiones salen de `lib/documentos-cliente/vista.ts`). Sin rutas, sin ids ni nada de Moddulo:
// otra app solo cambia el adaptador. Los nombres de archivo los pone la persona: se pintan SIEMPRE como texto (React los escapa; nunca HTML). Los botones de acción solo existen si llegan `ops` y la vista trae `gestion`/`accion` (solo quien puede gestionar).
import { useEffect, useId, useRef } from "react";
import ErrorCarga from "@/app/components/shared/ErrorCarga";
import type { AccionDocumento, AvisoOperacion, Deshacer, DestinoFoco, OrigenOperacion, PedidoEliminar } from "@/lib/documentos-cliente/operaciones";
import type { FilaVista, PendienteVista, QuitadoVista, VersionVista, VistaPantalla } from "@/lib/documentos-cliente/vista";
import { TEXTOS_OPERACIONES as TO } from "@/lib/documentos-cliente/textosOperaciones";
import { TEXTOS_PANTALLA } from "@/lib/documentos-cliente/textos";
import DialogoConfirmar from "./DialogoConfirmar";
import { BOTON_44, CAJA_AVISO, CAJA_ERROR, SECUNDARIO, TARJETA, TEXTO_PRINCIPAL } from "./estilos";

/** Lo que la lista necesita para ofrecer las operaciones (C1; C2: «Poner como actual», «Eliminar definitivamente» y «Terminar de eliminar»). Sin esto la lista es de solo lectura. */
export interface OperacionesUI {
  enCurso: Record<string, { accion: AccionDocumento; docId: string }>;
  aviso: AvisoOperacion | null;
  errores: Record<string, string>;
  foco: { destino: DestinoFoco; n: number } | null;
  /** Diálogo «Eliminar definitivamente» abierto (o `null`). */
  confirmando: PedidoEliminar | null;
  onOperar: (p: { accion: AccionDocumento; usar?: boolean; version?: number; docId: string; clave: string; nombre: string; origen: OrigenOperacion }) => void;
  onPedirEliminar: (p: { docId: string; clave: string; nombre: string; versiones: number }) => void;
  onConfirmarEliminar: () => void;
  onCancelarEliminar: () => void;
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
/** Acción que no se puede deshacer: mismo rojo ya medido de la serie (texto `red-eske-60` / `red-eske-10`). */
const PELIGRO = "border-red-eske-60 text-red-eske-60 hover:bg-red-eske/10 dark:border-red-eske-10 dark:text-red-eske-10 dark:hover:bg-red-eske-10/10";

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
          {ops && v.poner && (
            <button type="button" aria-disabled={bloqueado || undefined} onClick={() => { if (!bloqueado) ops.onOperar({ accion: "poner_vigente", version: v.numero, docId: v.docId, clave, nombre: nombreCorto, origen: "version" }); }}
              aria-label={TO.ponerDe(nombreCorto, v.numero)} className={`${BOTON_44} ${BLOQUEADO}`}>
              {bloqueado ? TO.guardando : TO.ponerComoActual}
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
          {f.gestion.eliminar && (
            <button type="button" aria-disabled={bloqueado || undefined} aria-label={TO.eliminarDe(f.nombreCorto)}
              onClick={() => { if (!bloqueado) ops.onPedirEliminar({ docId: f.docId, clave: f.clave, nombre: f.nombreCorto, versiones: f.totalVersiones }); }} className={`${BOTON_44} ${BLOQUEADO} ${PELIGRO}`}>
              {TO.eliminar}
            </button>
          )}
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
      {ops && q.eliminar && (
        <div className="mt-2">
          <button type="button" aria-disabled={!!ops.enCurso[q.clave] || undefined} aria-label={TO.eliminarDe(q.nombreCorto)}
            onClick={() => { if (!ops.enCurso[q.clave]) ops.onPedirEliminar({ docId: q.versiones[0].docId, clave: q.clave, nombre: q.nombreCorto, versiones: q.totalVersiones }); }} className={`${BOTON_44} ${BLOQUEADO} ${PELIGRO}`}>
            {TO.eliminar}
          </button>
        </div>
      )}
      {error && <p role="alert" className={`${CAJA_ERROR} mt-2`}>{error}</p>}
      <Versiones items={q.versiones} etiqueta={TEXTOS_PANTALLA.versionesDe(q.nombreCorto)} clave={q.clave} nombreCorto={q.nombreCorto} ops={ops} />
    </li>
  );
}

/** Una eliminación que está en marcha (sin botón) o quedó a medias (con «Terminar de eliminar», solo la persona dueña; sin diálogo: ya confirmó eliminar y el documento ya no está en la lista). */
function Pendiente({ p, ops }: { p: PendienteVista; ops?: OperacionesUI }) {
  const bloqueado = !!ops?.enCurso[p.clave];
  const error = ops?.errores[p.clave];
  if (!p.terminar || !ops) return <p role="status" className={CAJA_AVISO}>{p.texto}</p>;
  return (
    <div aria-busy={bloqueado} className={`${CAJA_AVISO} space-y-2`}>
      <p data-nombre-clave={p.clave} tabIndex={-1} className="m-0">{p.texto}</p>
      <p className="m-0">{p.terminar.nota}</p>
      <button type="button" aria-disabled={bloqueado || undefined} aria-label={TO.terminarEliminarDe(p.nombreCorto)}
        onClick={() => { if (!bloqueado) ops.onOperar({ accion: "eliminar", docId: p.docId, clave: p.clave, nombre: p.nombreCorto, origen: "pendiente" }); }} className={`${BOTON_44} ${BLOQUEADO} ${PELIGRO}`}>
        {bloqueado ? TO.eliminando : TO.terminarEliminar}
      </button>
      {error && <p role="alert" className={`${CAJA_ERROR} m-0`}>{error}</p>}
    </div>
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
      {/* UNA sola región viva para el resultado de las operaciones: siempre montada y con SOLO el texto (los botones «Deshacer» y «Cerrar» van fuera de ella, al lado, para que el lector de pantalla no los lea como parte del aviso);
          sin temporizador. Los errores van en la fila (role=alert). */}
      {ops && (
        <div className={ops.aviso ? `${CAJA_AVISO} flex flex-wrap items-center gap-3` : undefined}>
          <span role="status" aria-live="polite" aria-atomic="true">{ops.aviso?.texto}</span>
          {ops.aviso?.deshacer && <button ref={botonDeshacer} type="button" onClick={() => ops.onDeshacer(ops.aviso!.deshacer!)} aria-label={TO.deshacerDe(ops.aviso.deshacer.nombre)} className={BOTON_44}>{TO.deshacer}</button>}
          {ops.aviso && <button type="button" onClick={ops.onCerrarAviso} aria-label={TO.cerrarAviso} className={BOTON_44}>{TO.cerrar}</button>}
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
        <button type="button" onClick={onAlternarInfo} aria-expanded={vista.contadores.infoAbierta} aria-controls={idInfo} className={`${BOTON_44} gap-2 border-transparent`}>
          <span aria-hidden="true">ⓘ</span>
          <span>{vista.contadores.infoBoton}</span>
        </button>
      </section>
      <p id={idInfo} hidden={!vista.contadores.infoAbierta} className={`text-sm ${SECUNDARIO}`}>{vista.contadores.infoTexto}</p>
      {vista.avisosCupo.map((a) => <p key={a.clave} role="status" className={CAJA_AVISO}>{a.texto}</p>)}
      {vista.pendientes.map((p) => <Pendiente key={p.clave} p={p} ops={ops} />)}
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
      {ops?.confirmando && (
        <DialogoConfirmar
          textos={{ titulo: TO.dialogoTitulo, cuerpo: TO.dialogoCuerpo(ops.confirmando.nombre, ops.confirmando.versiones), confirmar: TO.eliminar, cancelar: TO.cancelar, enCurso: TO.eliminando }}
          enCurso={!!ops.enCurso[ops.confirmando.clave]}
          error={ops.confirmando.error}
          onConfirmar={ops.onConfirmarEliminar}
          onCancelar={ops.onCancelarEliminar}
        />
      )}
    </section>
  );
}
