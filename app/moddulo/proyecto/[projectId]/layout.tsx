// app/moddulo/proyecto/[projectId]/layout.tsx
"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { notFound, useParams, usePathname } from "next/navigation";
import Link from "next/link";
import PhaseNav from "@/app/moddulo/components/PhaseNav";
import HistorialFase from "@/app/moddulo/components/HistorialFase";
import type { RDAItem, PhaseId, PhaseStatus } from "@/types/moddulo.types";
import { PHASE_ORDER } from "@/types/moddulo.types";
import { debeMostrarNotFound } from "@/lib/moddulo/proyectoNoEncontrado";
import { useAuth } from "@/context/AuthContext";
import { RolProyectoProvider, RutaAnteriorProvider, calcularRolProyecto } from "@/app/moddulo/components/RolProyectoContext";
import { documentosPantallaVisible } from "@/lib/moddulo/documentosPantalla";

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const params = useParams();
  const projectId = params?.projectId as string;
  const pathname = usePathname();
  // Raíz del layout: el panel «Historial» la deja `inert` mientras está abierto (el panel va en un portal, fuera de ella).
  const contenidoRef = useRef<HTMLDivElement>(null);
  // Mismo patrón que PhaseNav.tsx para derivar la fase activa — las rutas son
  // carpetas estáticas por fase, no [phaseId] dinámico.
  const isEvaluacionActive = pathname.includes("/evaluacion");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  // RDA acumulativo del proyecto — se lee UNA vez aquí (el layout envuelve
  // las 9 páginas de fase sin pertenecer a ninguna) y se pasa a PhaseNav,
  // en vez de que cada page.tsx de fase traiga su propia copia.
  const [rda, setRda] = useState<Record<string, RDAItem>>({});
  // Estados reales de las 9 fases — antes nunca se cableaba, así que el
  // estado "completada" del sidebar nunca se renderizaba en producción.
  const [phaseStatuses, setPhaseStatuses] = useState<Partial<Record<PhaseId, PhaseStatus>>>({});
  // Nombre del proyecto — mostrado en el breadcrumb del header.
  const [projectName, setProjectName] = useState<string>("");
  // El proyecto no existe (eliminado) o el usuario no colabora → página 404 (ver lib/moddulo/proyectoNoEncontrado.ts).
  const [proyectoNoEncontrado, setProyectoNoEncontrado] = useState(false);
  // Rol de la persona en ESTE proyecto (de `project.collaborators`, que esta misma respuesta ya trae): `undefined` mientras se carga. Lo comparte con las páginas hijas el contexto.
  const { user } = useAuth();
  const [colaboradores, setColaboradores] = useState<unknown>(undefined);
  const rolProyecto = useMemo(() => calcularRolProyecto(colaboradores, user?.uid), [colaboradores, user?.uid]);
  // docs-1b-B2: pantalla anterior DENTRO del proyecto (para «Volver» de documentos: atrás solo si la anterior fue del mismo proyecto).
  const rutaPrevia = useRef<string | null>(null);
  const [rutaAnterior, setRutaAnterior] = useState<string | null>(null);
  useEffect(() => {
    if (rutaPrevia.current !== null && rutaPrevia.current !== pathname) setRutaAnterior(rutaPrevia.current);
    rutaPrevia.current = pathname;
  }, [pathname]);
  // docs-1b-A: la pantalla de documentos está APAGADA (ver `documentosPantalla.ts`) y no existe para el rol cliente.
  const mostrarDocumentos = documentosPantallaVisible() && rolProyecto !== "client";

  // Bloquear scroll del body — el scroll vive dentro del chat, no en la página
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  useEffect(() => {
    if (!projectId) return;
    fetch(`/api/moddulo/projects/${projectId}`, { credentials: "include" })
      .then((r) => {
        if (debeMostrarNotFound(r.status, pathname)) setProyectoNoEncontrado(true);
        return r.ok ? r.json() : null;
      })
      .then((data) => {
        setColaboradores(data?.project?.collaborators ?? null);
        if (data?.project?.rda) setRda(data.project.rda);
        if (data?.project?.name) setProjectName(data.project.name);
        if (data?.project?.phases) {
          const statuses: Partial<Record<PhaseId, PhaseStatus>> = {};
          for (const phaseId of PHASE_ORDER) {
            const s = data.project.phases[phaseId]?.status;
            if (s) statuses[phaseId] = s;
          }
          setPhaseStatuses(statuses);
        }
      })
      .catch(() => {
        // El sidebar simplemente no muestra estados; el rol queda sin determinar (el servidor sigue decidiendo).
        setColaboradores(null);
      });
  }, [projectId]);

  // notFound() solo es válido durante el render (no en efectos): se dispara desde el estado.
  if (proyectoNoEncontrado) notFound();

  if (!projectId) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-eske-60">Proyecto no especificado</p>
      </div>
    );
  }

  return (
    <div ref={contenidoRef} className="h-[calc(100vh-80px)] bg-gray-eske-10 dark:bg-[#0B1620] flex flex-col overflow-hidden">
      {/* Top Header */}
      <header className="bg-bluegreen-eske text-white-eske py-3 px-4 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {/* Hamburger — mobile abre drawer, desktop colapsa sidebar */}
            <button
              onClick={() => {
                if (window.innerWidth >= 1024) {
                  setDesktopSidebarOpen((v) => !v);
                } else {
                  setMobileSidebarOpen(true);
                }
              }}
              className="p-2 -ml-2 rounded-lg hover:bg-white-eske/10 transition-colors shrink-0"
              aria-label="Menú de fases"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            {/* Back link */}
            <Link
              href="/moddulo"
              className="text-sm text-white-eske/70 hover:text-white-eske inline-flex items-center gap-1 transition-colors shrink-0"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              <span className="hidden sm:inline">Mis Proyectos</span>
            </Link>

            <span className="text-white-eske/50 shrink-0">/</span>
            <span className="font-medium text-sm shrink-0">Moddulo</span>

            {projectName && (
              <>
                <span className="text-white-eske/50 shrink-0">-</span>
                <span className="text-sm text-white-eske truncate min-w-0 max-w-[100px] sm:max-w-[220px] md:max-w-[420px]">
                  {projectName}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Historial del proyecto: solo en las 3 fases con historial (segmento exacto de la ruta). Con el panel
                cerrado no carga nada (C4a-2b). */}
            <HistorialFase projectId={projectId} pathname={pathname} contenidoRef={contenidoRef} />
            {mostrarDocumentos && (
              <Link
                href={`/moddulo/proyecto/${projectId}/documentos`}
                aria-current={pathname.endsWith("/documentos") ? "page" : undefined}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg px-2 text-sm text-white-eske transition-colors hover:bg-white-eske/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white-eske sm:min-h-[36px] sm:px-3"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                <span className="hidden sm:inline">Documentos</span>
                <span className="sm:hidden sr-only">Documentos</span>
              </Link>
            )}
            {/* Descarga consolidada de todos los informes del proyecto —
                oculta por completo (no solo deshabilitada) antes de F9. */}
            {isEvaluacionActive && (
              <button
                className="p-2 rounded-lg hover:bg-white-eske/10 transition-colors text-white-eske/80 hover:text-white-eske"
                title="Exportar proyecto"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Desktop sidebar — animado con width transition */}
        <div
          className={`hidden lg:block shrink-0 overflow-hidden transition-all duration-300 ease-in-out ${
            desktopSidebarOpen ? "w-56" : "w-0"
          }`}
        >
          <div className="w-56 h-full">
            <PhaseNav projectId={projectId} rda={rda} phaseStatuses={phaseStatuses} documentosHref={mostrarDocumentos ? `/moddulo/proyecto/${projectId}/documentos` : undefined} />
          </div>
        </div>

        {/* Mobile sidebar overlay — siempre en el DOM, animado con CSS */}
        <div
          className={`lg:hidden fixed inset-0 z-50 flex transition-all duration-300 ${
            mobileSidebarOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileSidebarOpen(false)}
          />

          {/* Drawer */}
          <div
            className={`relative w-72 max-w-[85vw] bg-white-eske dark:bg-[#18324A] shadow-2xl flex flex-col transition-transform duration-300 ease-in-out ${
              mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            {/* Drawer header */}
            <div className="flex items-center justify-between px-4 py-3 bg-bluegreen-eske text-white-eske shrink-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm">Moddulo</span>
                <span className="text-white-eske/50 text-xs">/ Proyecto</span>
              </div>
              <button
                onClick={() => setMobileSidebarOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white-eske/10 transition-colors"
                aria-label="Cerrar menú"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Phase nav */}
            <div className="flex-1 overflow-hidden">
              <PhaseNav
                projectId={projectId}
                rda={rda}
                phaseStatuses={phaseStatuses}
                documentosHref={mostrarDocumentos ? `/moddulo/proyecto/${projectId}/documentos` : undefined}
                onLinkClick={() => setMobileSidebarOpen(false)}
              />
            </div>
          </div>
        </div>

        {/* Page content */}
        <main className="flex-1 overflow-hidden"><RolProyectoProvider value={rolProyecto}><RutaAnteriorProvider value={rutaAnterior}>{children}</RutaAnteriorProvider></RolProyectoProvider></main>
      </div>
    </div>
  );
}
