"use client";

// app/moddulo/proyecto/[projectId]/documentos/page.tsx
// docs-1b-A/B — Pantalla «Archivos del proyecto»: lista (A) y subida en serie (B). APAGADA: sin el interruptor (`documentosPantallaVisible`) la página responde `notFound()`.
// B1: subida en serie. B2: «Volver» y aviso al salir mientras haya archivos en cola o subiendo. SEO: página privada de la app (sin metadatos propios, como las fases de Moddulo); un solo <h1>.
import { useCallback } from "react";
import { notFound, useParams, useRouter } from "next/navigation";
import DialogoSalida from "@/app/components/shared/documentos/DialogoSalida";
import ListaDocumentos from "@/app/components/shared/documentos/ListaDocumentos";
import SubidaDocumentos from "@/app/components/shared/documentos/SubidaDocumentos";
import { useAvisoSalida } from "@/app/components/shared/documentos/useAvisoSalida";
import { useRolProyecto, useRutaAnterior } from "@/app/moddulo/components/RolProyectoContext";
import type { AccionDocumento, OrigenOperacion } from "@/lib/documentos-cliente/operaciones";
import { TEXTOS_OPERACIONES } from "@/lib/documentos-cliente/textosOperaciones";
import { TEXTOS_SUBIDA } from "@/lib/documentos-cliente/textosSubida";
import { vistaDeLista } from "@/lib/documentos-cliente/vista";
import { documentosPantallaVisible } from "@/lib/moddulo/documentosPantalla";
import { destinoVolver } from "@/lib/moddulo/destinoVolverDocumentos";
import { useDocumentosProyecto } from "./useDocumentosProyecto";
import { formatearNombreDocumento, useOperacionesDocumentos } from "./useOperacionesDocumentos";
import { useSubidaDocumentos } from "./useSubidaDocumentos";

export default function DocumentosPage() {
  if (!documentosPantallaVisible()) notFound();
  return <Documentos />;
}

function Documentos() {
  const params = useParams();
  const projectId = params?.projectId as string;
  const router = useRouter();
  const rol = useRolProyecto();
  const rutaAnterior = useRutaAnterior();
  const d = useDocumentosProyecto(projectId, rol);
  const subida = useSubidaDocumentos(projectId, d.estado.datos, d.recargar);
  const navegar = useCallback((ruta: string) => router.push(ruta), [router]);
  const operaciones = useOperacionesDocumentos(projectId, d.recargarLista);
  // El diálogo de salida cuenta también las operaciones en curso (C2). Con subidas manda el texto de las subidas («se cancelan»); con solo operaciones, el suyo (se terminan de guardar, pero no se vería el resultado).
  const aviso = useAvisoSalida(subida.hayTrabajo || operaciones.hayOperaciones, navegar);
  const textosSalida = subida.hayTrabajo
    ? { mensaje: TEXTOS_SUBIDA.avisoSalida, seguir: TEXTOS_SUBIDA.seguirSubiendo, salir: TEXTOS_SUBIDA.salirYCancelar }
    : { mensaje: TEXTOS_OPERACIONES.salidaOperaciones, seguir: TEXTOS_OPERACIONES.esperar, salir: TEXTOS_OPERACIONES.salir };
  const vista = vistaDeLista(d.estado, { formatearNombre: formatearNombreDocumento });

  const onOperar = (p: { accion: AccionDocumento; usar?: boolean; version?: number; docId: string; clave: string; nombre: string; origen: OrigenOperacion }) => {
    if (p.accion === "usar") operaciones.usar(p, p.usar === true);
    else if (p.accion === "quitar") operaciones.quitar(p);
    else if (p.accion === "poner_vigente") operaciones.ponerComoActual(p);
    else if (p.accion === "eliminar") operaciones.eliminar(p);
    else operaciones.restaurar(p);
  };

  const volver = () => {
    // Con archivos subiéndose abre el diálogo propio; «Salir y cancelar» ejecuta esto (las subidas se cancelan al desmontar la pantalla).
    aviso.pedirSalir(() => {
      const destino = destinoVolver(rutaAnterior, projectId);
      if (destino.tipo === "atras") router.back();
      else router.push(destino.href);
    });
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6 sm:px-6">
        {/* Título a la izquierda y «Volver» a la derecha, en la misma fila también a 360 px. El orden del DOM es el visual: primero el h1, luego el botón. */}
        <div className="flex items-start justify-between gap-3">
          <h1 className="min-w-0 break-words text-2xl font-bold text-black-eske dark:text-[#EAF2F8]">{vista.titulo}</h1>
          <button
            type="button"
            onClick={volver}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-bluegreen-eske px-3 text-sm font-medium text-bluegreen-eske transition-colors hover:bg-bluegreen-eske/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bluegreen-eske dark:border-blue-eske-30 dark:text-blue-eske-30 dark:hover:bg-blue-eske-30/10 dark:focus-visible:outline-blue-eske-30"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            {TEXTOS_SUBIDA.volver}
          </button>
        </div>
        <SubidaDocumentos vista={subida.vista} accept={subida.accept} onElegir={subida.elegir} onQuitar={subida.quitar} onDescartar={subida.descartar} onReintentar={subida.reintentar} onLimpiar={subida.limpiar} />
        <ListaDocumentos vista={vista} ops={{ ...operaciones.estado, onOperar, onDeshacer: operaciones.deshacer, onCerrarAviso: operaciones.cerrarAviso, onPedirEliminar: operaciones.pedirEliminar, onConfirmarEliminar: operaciones.confirmarEliminar, onCancelarEliminar: operaciones.cancelarEliminar }} onAlternarVersiones={d.alternarVersiones} onAlternarQuitados={d.alternarQuitados} onAlternarInfo={d.alternarInfo} onReintentar={d.recargar} />
      </div>
      {aviso.dialogoAbierto && <DialogoSalida textos={textosSalida} onSeguir={aviso.seguir} onSalir={aviso.salir} />}
    </div>
  );
}
