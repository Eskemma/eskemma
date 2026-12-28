// RUTA TEMPORAL (vista-previa-diag): se elimina en el corte que registre las mediciones (CLAUDE.md). Solo existe en vistas previas de Vercel (`VERCEL_ENV === "preview"`); en producción, en
// local y con cualquier otro valor responde 404 vacío. No pide sesión: la protege Vercel Authentication (Standard Protection) de las vistas previas, y esta ruta no toca Firestore, Storage, el
// modelo ni la red. `proxy.ts` no intercepta `/api`, así que no se debilitó ninguna protección existente.
import { NextRequest, NextResponse } from "next/server";
import { ejecutarDiagnostico, esVistaPrevia } from "@/lib/moddulo/documentos/pdf/diagnostico/diagnosticoVistaPrevia";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const NO_CACHE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  if (!esVistaPrevia()) return new NextResponse(null, { status: 404, headers: NO_CACHE });
  const p = request.nextUrl.searchParams;
  const paralelo = Number(p.get("paralelo") ?? 0);
  const caso = p.get("caso");
  const salida = await ejecutarDiagnostico({ paralelo: Number.isFinite(paralelo) ? paralelo : 0, soloCaso: caso && /^[a-z0-9_]{1,20}$/.test(caso) ? caso : null });
  return NextResponse.json(salida, { headers: NO_CACHE });
}
