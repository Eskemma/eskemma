// app/api/moddulo/projects/[projectId]/documentos/route.ts
// docs-1a-2a — GET: la lista de documentos del proyecto (vigente por nombre, con sus otras versiones; los nombres sin versión vigente van en `quitados`). SOLO LECTURA de Firestore:
// sin Storage, sin modelo, sin escrituras (ni `lastAccessedAt`).
//   200 { documentos, quitados, resumen, topes, aviso } · 401 · 404 «Proyecto no encontrado» (el MISMO para no colaborador, cliente, proyecto inexistente o en papelera) · 500.
import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import { listarDocumentos } from "@/lib/moddulo/documentos/gestionDocumentos";
import { textoGestion } from "@/lib/moddulo/documentos/textosGestion";

export const runtime = "nodejs";
export const maxDuration = 20;

export async function GET(request: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { projectId } = await params;
  if (typeof projectId !== "string" || projectId === "" || projectId.includes("/")) return NextResponse.json({ error: "solicitud_invalida", texto: textoGestion("solicitud_invalida") }, { status: 400 });
  try {
    const r = await listarDocumentos({ proyectoId: projectId, uid: session.uid }, { db: adminDb });
    return NextResponse.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error(`[documentos] listar error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
    return NextResponse.json({ error: "error_interno", texto: textoGestion("error_interno") }, { status: 500 });
  }
}
