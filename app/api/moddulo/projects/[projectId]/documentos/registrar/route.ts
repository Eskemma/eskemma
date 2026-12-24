// app/api/moddulo/projects/[projectId]/documentos/registrar/route.ts
// docs-1a-1b — POST: registra el documento que la persona ya subió al lugar provisional (ver `solicitar-subida`). Cuerpo: { subidaId }.
// El recorrido completo vive en `registrarDocumento.ts` (esta ruta solo traduce). PDF APAGADO en esta entrega (`PDF_HABILITADO`).
//   200 {duplicado:true,…} · 201 {docId, version, …} · 400 vacio|tope_bytes|archivo_distinto|solicitud_invalida · 401 · 404 «Proyecto no encontrado» (igual para
//   no colaborador, rol sin permiso, subida ajena o inexistente) · 409 archivo_no_subido|subida_en_curso|tope_* · 410 subida_expirada · 422 (rechazo del archivo,
//   incluido pdf_apagado) · 503 ocupado (Retry-After; conserva la subida y el objeto) · 500.
import { after, NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb, adminStorage } from "@/lib/firebase-admin";
import { almacenStorage } from "@/lib/moddulo/documentos/almacen";
import { barrerHuerfanos } from "@/lib/moddulo/documentos/barridoHuerfanos";
import { barrerSubidasExpiradas } from "@/lib/moddulo/documentos/barridoSubidas";
import { esSubidaIdValido } from "@/lib/moddulo/documentos/subidas";
import { duenoDeProyecto } from "@/lib/moddulo/documentos/permisos";
import { registrarSubida } from "@/lib/moddulo/documentos/registrarDocumento";
import { textoRechazo } from "@/lib/moddulo/documentos/textos";

export const runtime = "nodejs";
export const maxDuration = 120;

const error = (codigo: string, status: number) => NextResponse.json({ error: codigo, texto: textoRechazo(codigo) }, { status });

export async function POST(request: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { projectId } = await params;

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return error("solicitud_invalida", 400);
  }
  const subidaId = (cuerpo as { subidaId?: unknown } | null)?.subidaId;
  if (!esSubidaIdValido(subidaId) || typeof projectId !== "string" || projectId === "" || projectId.includes("/")) return error("solicitud_invalida", 400);

  const almacen = almacenStorage(() => adminStorage.bucket());
  try {
    const r = await registrarSubida({ proyectoId: projectId, uid: session.uid, subidaId }, { db: adminDb, almacen });
    if (r.status !== 404 && r.status !== 401) {
      // Barrido de huérfanos DESPUÉS de responder (sin cron): nunca lanza y nunca altera la respuesta.
      after(async () => {
        try {
          const snap = await adminDb.collection("moddulo_projects").doc(projectId).get();
          const proy = snap.data() as { collaborators?: unknown; userId?: unknown } | undefined;
          const dueno = duenoDeProyecto(proy);
          if (!proy || !dueno) return;
          const lista = Array.isArray(proy.collaborators) ? (proy.collaborators as Array<{ uid?: unknown } | null>) : [];
          const uids = [dueno, ...lista.map((c) => c?.uid).filter((u): u is string => typeof u === "string")];
          await barrerSubidasExpiradas({ db: adminDb as never, bucket: () => adminStorage.bucket() as never, proyectoId: projectId });
          await barrerHuerfanos({ db: adminDb, almacen, proyectoId: projectId, uids, dueno });
        } catch (e) {
          // Nada del barrido llega a la persona ni al registro con rutas o ids: solo la clase.
          console.warn(`[documentos] barrido error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
        }
      });
    }
    return NextResponse.json(r.body, { status: r.status, ...(r.headers ? { headers: r.headers } : {}) });
  } catch (e) {
    console.error(`[documentos] registrar error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
    return error("error_interno", 500);
  }
}
