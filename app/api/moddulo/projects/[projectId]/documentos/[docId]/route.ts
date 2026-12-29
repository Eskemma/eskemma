// app/api/moddulo/projects/[projectId]/documentos/[docId]/route.ts
// docs-1a-2a — POST: una operación sobre UN documento de la lista. Cuerpo: { accion: "usar" | "quitar" | "restaurar" | "poner_vigente", usar?: boolean }. Solo Firestore (sin Storage,
// sin lectura de archivos, sin modelo). Repetir una operación responde 200 con `ya: true`.
//   200 { ok, ya?, docId, estado, usar, texto } · 400 solicitud_invalida · 401 · 404 «Proyecto no encontrado» (el MISMO para no colaborador, analista, cliente, inexistente o papelera)
//   | documento_no_encontrado · 409 solo_vigente | lista_llena · 500 error_interno (ambiguo: pudo aplicarse; el texto lo dice).
import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import { gestionarDocumento } from "@/lib/moddulo/documentos/gestionDocumentos";
import { textoGestion } from "@/lib/moddulo/documentos/textosGestion";

export const runtime = "nodejs";
export const maxDuration = 20;

const error = (codigo: string, status: number) => NextResponse.json({ error: codigo, texto: textoGestion(codigo) }, { status });

export async function POST(request: NextRequest, { params }: { params: Promise<{ projectId: string; docId: string }> }) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { projectId, docId } = await params;
  if (typeof projectId !== "string" || projectId === "" || projectId.includes("/")) return error("solicitud_invalida", 400);
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return error("solicitud_invalida", 400);
  }
  const b = cuerpo as { accion?: unknown; usar?: unknown } | null;
  if (!b || typeof b !== "object") return error("solicitud_invalida", 400);
  try {
    const r = await gestionarDocumento({ proyectoId: projectId, uid: session.uid, docId, accion: b.accion, usar: b.usar }, { db: adminDb });
    return NextResponse.json(r.body, { status: r.status });
  } catch (e) {
    console.error(`[documentos] gestionar error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
    return error("error_interno", 500);
  }
}
