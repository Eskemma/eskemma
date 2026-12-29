// app/api/moddulo/projects/[projectId]/documentos/[docId]/route.ts
// docs-1a-2a — POST: una operación sobre UN documento de la lista. Cuerpo: { accion: "usar" | "quitar" | "restaurar" | "poner_vigente", usar?: boolean } o, desde 1a-2b,
// { accion: "eliminar", confirmar: true }. Las cuatro primeras son solo Firestore (sin Storage, sin lectura de archivos, sin modelo). «eliminar» solo BORRA objetos de Storage
// (`eliminarDocumento.ts`); es solo de la persona dueña. Repetir una operación responde 200 con `ya: true` (eliminar: 200 «Terminamos de eliminar…» si quedaba a medias).
//   200 { ok, ya?, docId, estado, usar, texto } (eliminar: { ok, versiones, texto }) · 400 solicitud_invalida | falta_confirmar · 401 · 403 solo_duenio (eliminar, co-consultor)
//   · 404 «Proyecto no encontrado» (el MISMO para no colaborador, analista, cliente, inexistente o papelera) | documento_no_encontrado · 409 solo_vigente | lista_llena | se_esta_eliminando
//   · 500 error_interno (ambiguo: pudo aplicarse; el texto lo dice) | eliminacion_incompleta (la lápida queda; repetir la completa).
import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb, adminStorage } from "@/lib/firebase-admin";
import { almacenStorage } from "@/lib/moddulo/documentos/almacen";
import { eliminarDocumento } from "@/lib/moddulo/documentos/eliminarDocumento";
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
  const b = cuerpo as { accion?: unknown; usar?: unknown; confirmar?: unknown } | null;
  if (!b || typeof b !== "object") return error("solicitud_invalida", 400);
  try {
    if (b.accion === "eliminar") {
      // El almacén se arma como lo hace `registrar`; la lógica solo lo usa para BORRAR.
      const almacen = almacenStorage(() => adminStorage.bucket());
      const e = await eliminarDocumento({ proyectoId: projectId, uid: session.uid, docId, confirmar: b.confirmar }, { db: adminDb, almacen });
      return NextResponse.json(e.body, { status: e.status });
    }
    const r = await gestionarDocumento({ proyectoId: projectId, uid: session.uid, docId, accion: b.accion, usar: b.usar }, { db: adminDb });
    return NextResponse.json(r.body, { status: r.status });
  } catch (e) {
    console.error(`[documentos] gestionar error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
    return error("error_interno", 500);
  }
}
