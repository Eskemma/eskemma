// app/api/moddulo/verificar-territorio-libre/route.ts
// Fase 5 del rediseño de territorio (Ronda 8, 26-08-18) — "asistente puntual", Escenario A (Clase B, fuera de
// México). On-demand: lo dispara la persona con el botón «Verificar con asistente» de TerritorySelector.tsx (rama
// !esMexico). Reutiliza BraveSearchProvider y la extracción directo, sin pasar por el caché de webContextFetcher.ts.
//
// Ronda ABCD (26-12-15): cuesta una búsqueda de Brave y una llamada al modelo, así que exige la autorización explícita
// de la persona (`autorizarIA === true`, el botón «Autorizar y verificar» del modal) y la comprueba ANTES de Brave y del
// modelo. Solo aplica fuera de México (409 `no_aplica`). Una falla ya no se ve como «sin datos»: 503 sin servicio
// de búsqueda, 502 `consulta_fallida` con su `etapa` (busqueda | modelo). Nada se guarda en ningún caso.
// Orden: 401 → 400 (cuerpo, longitudes) → 409 no_aplica → 409 requiere_autorizacion_ia → 503 → Brave → modelo.

import { type NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { BraveSearchProvider } from "@/lib/search/BraveSearchProvider";
import { extraerContextoDetallado } from "@/lib/search/extractContextWithClaude";
import { autorizaIA, CODIGO_REQUIERE_AUTORIZACION_IA } from "@/lib/moddulo/autorizacionIA";
import { MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION } from "@/lib/moddulo/textosAutorizacionIA";
import { isMexico } from "@/lib/centinela/pestel/utils/country";
import { LIMITE_TEXTO_TERRITORIO } from "@/lib/moddulo/territorioIA";

const LOG = "[verificar-territorio-libre]";

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const pais = typeof body?.pais === "string" ? body.pais.trim() : "";
  const estado = typeof body?.estado === "string" ? body.estado.trim() : "";
  const municipio = typeof body?.municipio === "string" ? body.municipio.trim() : "";

  if (!pais || (!estado && !municipio)) {
    return NextResponse.json({ error: "Falta 'pais' y al menos 'estado' o 'municipio'" }, { status: 400 });
  }
  if ([pais, estado, municipio].some((t) => t.length > LIMITE_TEXTO_TERRITORIO)) {
    return NextResponse.json({ error: "entrada_demasiado_larga", limite: LIMITE_TEXTO_TERRITORIO }, { status: 400 });
  }
  // México tiene catálogo estructurado: la verificación con la web solo es para territorios libres de otros países.
  // UNA sola definición de «es México» en todo el sistema: `isMexico` (la misma de HV112 y de generate-m1-express). `pais`
  // llega ya recortado y no vacío (400 arriba), así que el atajo «vacío = México» de `isMexico` no puede ocurrir aquí.
  if (isMexico(pais)) {
    return NextResponse.json({ error: "no_aplica" }, { status: 409 });
  }

  // The authorization goes BEFORE the Brave key, Brave and the model: without it nothing is read or paid.
  if (!autorizaIA(body?.autorizarIA)) {
    console.log(`${LOG} autorizado=no`);
    return NextResponse.json(
      { error: CODIGO_REQUIERE_AUTORIZACION_IA, mensaje: MENSAJE_REQUIERE_AUTORIZACION_POR_ACCION.verificar_territorio_libre },
      { status: 409 }
    );
  }

  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) {
    console.log(`${LOG} estado=servicio_no_configurado`);
    return NextResponse.json(
      { error: "servicio_no_configurado", mensaje: "El servicio de búsqueda no está configurado. No se buscó nada." },
      { status: 503 }
    );
  }

  const query = [municipio, estado, pais, "división administrativa"].filter(Boolean).join(", ");

  try {
    const busqueda = await new BraveSearchProvider(apiKey).buscarDetallado(query, { count: 6 });
    if (!busqueda.ok) {
      const motivo = busqueda.causa === "http" ? `http_${busqueda.status ?? "desconocido"}` : busqueda.causa;
      console.log(`${LOG} estado=consulta_fallida etapa=busqueda motivo=${motivo}`);
      return NextResponse.json({ error: "consulta_fallida", etapa: "busqueda" }, { status: 502 });
    }
    const ext = await extraerContextoDetallado(busqueda.resultados, "geographic");
    if (!ext.ok) {
      console.log(`${LOG} estado=consulta_fallida etapa=modelo motivo=${ext.motivo}`);
      return NextResponse.json({ error: "consulta_fallida", etapa: "modelo" }, { status: 502 });
    }
    console.log(`${LOG} estado=${ext.resultado.disponible ? "encontrado" : "sin_resultados"}`);
    return NextResponse.json(ext.resultado);
  } catch (err) {
    console.log(`${LOG} estado=consulta_fallida etapa=desconocida motivo=excepcion`);
    console.error(`${LOG} error`, err instanceof Error ? err.message : err);
    // Nunca fabricar una confirmación.
    return NextResponse.json({ error: "consulta_fallida", etapa: "desconocida" }, { status: 502 });
  }
}
