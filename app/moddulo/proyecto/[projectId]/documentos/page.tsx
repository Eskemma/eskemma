"use client";

// app/moddulo/proyecto/[projectId]/documentos/page.tsx
// docs-1b-A — Pantalla «Archivos del proyecto» (solo lectura en el corte A). APAGADA: sin el interruptor (`documentosPantallaVisible`) la página responde `notFound()`.
// SEO: página privada de la app (sin metadatos propios, como las fases de Moddulo); un solo <h1>.
import { notFound, useParams } from "next/navigation";
import ListaDocumentos from "@/app/components/shared/documentos/ListaDocumentos";
import { useRolProyecto } from "@/app/moddulo/components/RolProyectoContext";
import { vistaDeLista } from "@/lib/documentos-cliente/vista";
import { documentosPantallaVisible } from "@/lib/moddulo/documentosPantalla";
import { useDocumentosProyecto } from "./useDocumentosProyecto";

export default function DocumentosPage() {
  if (!documentosPantallaVisible()) notFound();
  return <Documentos />;
}

function Documentos() {
  const params = useParams();
  const projectId = params?.projectId as string;
  const rol = useRolProyecto();
  const d = useDocumentosProyecto(projectId, rol);
  const vista = vistaDeLista(d.estado);
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
        <h1 className="mb-4 text-2xl font-bold text-black-eske dark:text-[#EAF2F8]">{vista.titulo}</h1>
        <ListaDocumentos vista={vista} onAlternarVersiones={d.alternarVersiones} onAlternarQuitados={d.alternarQuitados} onAlternarInfo={d.alternarInfo} onReintentar={d.recargar} />
      </div>
    </div>
  );
}
