// POST /api/moddulo/f2/web-context
// H-V112 — the web electoral context of F2 for projects OUTSIDE México, tied to the project.
//
// Body: { projectId, tipo: "electoral", modo: "cache" | "buscar", autorizarIA? }. A `territorio` in the body is
// IGNORED: the territory is the project's (before H-V112 the route searched whatever territory the body sent, for
// any logged-in person, without a project: H-V128).
//   - modo "cache": only reads the cache of today (UTC). It never builds the Brave provider nor calls the model, so
//     it costs nothing; the page asks it every time F2 opens.
//   - modo "buscar": the paid search (Brave, then the model). Without `autorizarIA === true` it answers 409
//     `requiere_autorizacion_ia` BEFORE Brave and the model (the same rule as «Nuevo análisis», 0b-3).
// Order: 401 → 400 JSON → 400 parametro_invalido → 404 (missing, foreign or in the trash: same text) → 409 no_aplica
// → cache | (409 requiere_autorizacion_ia → search).
// No uid nor territory in the logs; the project id only.
// Distinct from /api/internal/web-context (X-Internal-Secret, without a known caller: H-V130).

import { type NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { buscarContextoElectoralWeb, leerContextoWebEnCache } from "@/lib/search/webContextFetcher";
import { autorizaIA, CODIGO_REQUIERE_AUTORIZACION_IA } from "@/lib/moddulo/autorizacionIA";
import { MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION } from "@/lib/moddulo/textosAutorizacionIA";
import { aplicaContextoWeb } from "@/lib/moddulo/contextoWebElectoral";
import { leerProyectoParaContextoWeb } from "@/lib/moddulo/contextoWebProyecto";
import type { Territorio } from "@/types/pestel.types";

const LOG = "[web-context f2]";

function idValido(x: unknown): x is string {
  return typeof x === "string" && x.trim() !== "" && x.length <= 200 && !x.includes("/");
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    const crudo = await request.json();
    body = crudo && typeof crudo === "object" ? (crudo as Record<string, unknown>) : {};
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  // An old tab (before H-V112) sends { tipo, territorio } without projectId nor modo: 400 here, before any read.
  const { projectId, tipo, modo } = body;
  if (!idValido(projectId) || tipo !== "electoral" || (modo !== "cache" && modo !== "buscar")) {
    return NextResponse.json({ error: "parametro_invalido" }, { status: 400 });
  }

  const proyecto = await leerProyectoParaContextoWeb(projectId, session.uid);
  if (!proyecto) {
    return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
  }
  if (!aplicaContextoWeb(proyecto)) {
    return NextResponse.json({ error: "no_aplica" }, { status: 409 });
  }
  const territorio = proyecto.territorio as Territorio;

  if (modo === "cache") {
    try {
      const resultado = await leerContextoWebEnCache("electoral", territorio);
      const estado = resultado ? "en_cache" : "sin_consultar";
      console.log(`${LOG} modo=cache estado=${estado} projectId=${projectId}`);
      return NextResponse.json(resultado ? { estado, resultado } : { estado }, { status: 200 });
    } catch (err) {
      console.log(`${LOG} modo=cache estado=no_se_pudo_leer projectId=${projectId}`);
      console.error(`${LOG} lectura de caché fallida:`, err instanceof Error ? err.message : err);
      return NextResponse.json({ estado: "no_se_pudo_leer" }, { status: 200 });
    }
  }

  // modo === "buscar": the authorization is checked BEFORE Brave and the model (it costs one read: the project).
  if (!autorizaIA(body.autorizarIA)) {
    console.log(`${LOG} modo=buscar autorizado=no projectId=${projectId}`);
    return NextResponse.json(
      { error: CODIGO_REQUIERE_AUTORIZACION_IA, mensaje: MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION.contexto_electoral_web },
      { status: 409 }
    );
  }

  let r: Awaited<ReturnType<typeof buscarContextoElectoralWeb>>;
  try {
    r = await buscarContextoElectoralWeb(territorio);
  } catch (err) {
    console.log(`${LOG} modo=buscar estado=consulta_fallida etapa=desconocida motivo=excepcion projectId=${projectId}`);
    console.error(`${LOG} búsqueda fallida:`, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "consulta_fallida", etapa: "desconocida" }, { status: 502 });
  }
  switch (r.estado) {
    case "encontrado":
      console.log(`${LOG} modo=buscar estado=encontrado projectId=${projectId}`);
      return NextResponse.json({ estado: "encontrado", resultado: r.resultado, desdeCache: r.desdeCache }, { status: 200 });
    case "sin_resultados":
      console.log(`${LOG} modo=buscar estado=sin_resultados projectId=${projectId}`);
      return NextResponse.json({ estado: "sin_resultados" }, { status: 200 });
    case "no_configurado":
      console.log(`${LOG} modo=buscar estado=servicio_no_configurado projectId=${projectId}`);
      return NextResponse.json(
        { error: "servicio_no_configurado", mensaje: "El servicio de búsqueda no está configurado. No se buscó nada." },
        { status: 503 }
      );
    case "fallo_busqueda":
    case "fallo_modelo": {
      // etapa and motivo are fixed codes (never the territory, the results or a secret): they say WHERE it failed.
      const etapa = r.estado === "fallo_busqueda" ? "busqueda" : "modelo";
      console.log(`${LOG} modo=buscar estado=consulta_fallida etapa=${etapa} motivo=${r.motivo} projectId=${projectId}`);
      return NextResponse.json({ error: "consulta_fallida", etapa }, { status: 502 });
    }
  }
}
