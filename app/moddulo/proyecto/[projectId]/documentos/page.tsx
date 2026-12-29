"use client";

// app/moddulo/proyecto/[projectId]/documentos/page.tsx
// docs-1b-A/B — Pantalla «Archivos del proyecto»: lista (A) y subida en serie (B). APAGADA: sin el interruptor (`documentosPantallaVisible`) la página responde `notFound()`.
// B1: subida en serie. «Volver» y el aviso al salir son de B2. SEO: página privada de la app (sin metadatos propios, como las fases de Moddulo); un solo <h1>.
import { notFound, useParams } from "next/navigation";
import ListaDocumentos from "@/app/components/shared/documentos/ListaDocumentos";
import SubidaDocumentos from "@/app/components/shared/documentos/SubidaDocumentos";
import { useRolProyecto } from "@/app/moddulo/components/RolProyectoContext";
import { vistaDeLista } from "@/lib/documentos-cliente/vista";
import { documentosPantallaVisible } from "@/lib/moddulo/documentosPantalla";
import { useDocumentosProyecto } from "./useDocumentosProyecto";
import { useSubidaDocumentos } from "./useSubidaDocumentos";

export default function DocumentosPage() {
  if (!documentosPantallaVisible()) notFound();
  return <Documentos />;
}

function Documentos() {
  const params = useParams();
  const projectId = params?.projectId as string;
  const rol = useRolProyecto();
  const d = useDocumentosProyecto(projectId, rol);
  const subida = useSubidaDocumentos(projectId, d.estado.datos, d.recargar);
  const vista = vistaDeLista(d.estado);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6 sm:px-6">
        <h1 className="text-2xl font-bold text-black-eske dark:text-[#EAF2F8]">{vista.titulo}</h1>
        <SubidaDocumentos vista={subida.vista} accept={subida.accept} onElegir={subida.elegir} onQuitar={subida.quitar} onReintentar={subida.reintentar} onLimpiar={subida.limpiar} />
        <ListaDocumentos vista={vista} onAlternarVersiones={d.alternarVersiones} onAlternarQuitados={d.alternarQuitados} onAlternarInfo={d.alternarInfo} onReintentar={d.recargar} />
      </div>
    </div>
  );
}
