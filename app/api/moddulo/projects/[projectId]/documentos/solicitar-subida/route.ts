// app/api/moddulo/projects/[projectId]/documentos/solicitar-subida/route.ts
// docs-1a-1a — POST: pide el permiso de 30 minutos para subir UN documento al proyecto. Solo Firestore: Storage no se toca aquí (el navegador sube directo,
// las reglas ya desplegadas solo permiten `create` con `resource == null` y hasta 50 MB en la ruta devuelta).
//   Cuerpo: { nombre: string, bytes: number }
//   200 { subidaId, ruta, expiraEn } · 400 solicitud_invalida | vacio | tope_bytes · 401 · 404 «Proyecto no encontrado» (el MISMO para no colaborador,
//   rol sin permiso, proyecto inexistente o en papelera) · 429 subidas_pendientes | subidas_pendientes_persona | pdf_pausado (+ Retry-After) · 500.
// Freno por persona (1a-1c-2, H-V170): si el nombre termina en .pdf y la persona ya tuvo varios PDF rechazados por nuestro vigilante en las últimas 24 h, se responde 429
// `pdf_pausado` ANTES de crear la subida (así no sube hasta 50 MB en vano).
// El rol sale del proyecto leído en el servidor; la ruta del objeto se arma aquí con el uid de la SESIÓN; del cliente solo se usan nombre y tamaño declarado.
import { after, NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb, adminStorage } from "@/lib/firebase-admin";
import { BYTES_MAX } from "@/lib/moddulo/documentos/constantes";
import { barrerSubidasExpiradas } from "@/lib/moddulo/documentos/barridoSubidas";
import { estadoFreno, leerMarcasFreno, segundosParaReintentar } from "@/lib/moddulo/documentos/freno";
import { nombreParaMostrar } from "@/lib/moddulo/documentos/nombres";
import { puedeSubirDocumentos, rolDeColaborador } from "@/lib/moddulo/documentos/permisos";
import { COLECCION_SUBIDAS, decidirSolicitud, generarSubidaId, nuevaSubida, rutaSubida, type SubidaPendiente } from "@/lib/moddulo/documentos/subidas";
import { textoRechazo } from "@/lib/moddulo/documentos/textos";

export const runtime = "nodejs";
export const maxDuration = 10;

const NOMBRE_CRUDO_MAX = 1000;
const rechazo = (codigo: string, status: number, extra: Record<string, unknown> = {}, headers?: Record<string, string>) =>
  NextResponse.json({ error: codigo, texto: textoRechazo(codigo), ...extra }, { status, ...(headers ? { headers } : {}) });
const noEncontrado = () => NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });

export async function POST(request: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { projectId } = await params;

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return rechazo("solicitud_invalida", 400);
  }
  const b = cuerpo as { nombre?: unknown; bytes?: unknown } | null;
  if (
    !b || typeof b !== "object" || typeof b.nombre !== "string" || b.nombre.length > NOMBRE_CRUDO_MAX ||
    typeof b.bytes !== "number" || !Number.isInteger(b.bytes) || typeof projectId !== "string" || projectId === "" || projectId.includes("/")
  ) {
    return rechazo("solicitud_invalida", 400);
  }

  try {
    // Rol: del proyecto leído en el servidor (sin `getProject`: no escribe `lastAccessedAt`).
    const snap = await adminDb.collection("moddulo_projects").doc(projectId).get();
    const proyecto = snap.exists ? (snap.data() as { deletedAt?: unknown; collaborators?: unknown }) : null;
    const rol = proyecto && !proyecto.deletedAt ? rolDeColaborador(proyecto, session.uid) : undefined;
    if (!rol || !puedeSubirDocumentos(rol)) return noEncontrado();

    if (b.bytes < 1) return rechazo("vacio", 400);
    if (b.bytes > BYTES_MAX) return rechazo("tope_bytes", 400);
    const nombre = nombreParaMostrar(b.nombre);
    if (/\.pdf$/i.test(nombre)) {
      const f = estadoFreno(await leerMarcasFreno(adminDb as never, session.uid), Date.now());
      if (f.bloqueado) {
        const seg = segundosParaReintentar(f.liberaEnMs);
        return rechazo("pdf_pausado", 429, { reintentarEnSegundos: seg }, { "Retry-After": String(seg) });
      }
    }

    const subidaId = generarSubidaId();
    const ahoraMs = Date.now();
    const col = adminDb.collection(`moddulo_projects/${projectId}/${COLECCION_SUBIDAS}`);
    const resultado = await adminDb.runTransaction(async (tx) => {
      // Las subidas pendientes se cuentan con una CONSULTA dentro de la transacción (sin contador): una abandonada no decrementa nada, solo deja de contar al expirar.
      const q = await tx.get(col.where("estado", "in", ["pendiente", "registrando"]) as never);
      const activas = (q as unknown as { docs: { data: () => SubidaPendiente }[] }).docs.map((d) => d.data());
      const d = decidirSolicitud(activas, session.uid, ahoraMs);
      if (!d.ok) return d;
      const s = nuevaSubida(session.uid, nombre, b.bytes as number, ahoraMs);
      tx.create(col.doc(subidaId) as never, s);
      return { ok: true as const, expiraEnMs: s.expiraEnMs };
    });

    if (!resultado.ok) {
      const seg = Math.max(1, Math.ceil(resultado.liberaEnMs / 1000));
      return rechazo(resultado.motivo, 429, { reintentarEnSegundos: seg }, { "Retry-After": String(seg) });
    }

    // Barrido de expiradas DESPUÉS de responder: no alarga la ruta y sus errores nunca llegan a la persona.
    after(async () => {
      await barrerSubidasExpiradas({ db: adminDb as never, bucket: () => adminStorage.bucket() as never, proyectoId: projectId });
    });

    return NextResponse.json({ subidaId, ruta: rutaSubida(session.uid, projectId, subidaId), expiraEn: new Date(resultado.expiraEnMs).toISOString() });
  } catch (e) {
    console.error(`[documentos] solicitar-subida error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
    return rechazo("error_interno", 500);
  }
}
