// POST /api/internal/web-context
// RETIRED (ronda ABCD, H-V130). It was an internal endpoint "for Cloud Functions" (X-Internal-Secret) that fetched the web
// economic/legal/electoral context and paid Brave + the model with no authorization from anyone. No caller exists in
// the repo or in functions/src [C]; whether an outside caller holds the secret cannot be known from here [ND].
// Now: the secret is checked first, exactly as before (wrong or missing secret = 401, nothing is written). Only a call
// with the VALID secret gets 410 and is counted in retiros_rutas/internal-web-context ({ total, ultimaLlamada }: no
// uid, no IP, no payload, no secret), so the counter measures real callers and not internet noise. The 410 does not
// read the body, calls neither Brave nor the model, and does not depend on the counter. Final deletion = a later cut,
// after the measurement (document missing or total 0 = nobody called).

import { after, type NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import {
  RETIRO_COLECCION,
  RETIRO_INTERNAL_WEB_CONTEXT,
  MENSAJE_RETIRO_INTERNAL_WEB_CONTEXT,
  camposContadorSimple,
  crearLimitador,
  cuerpoRetiro,
} from "@/lib/centinela/pestel/retiroRuta";

const limitador = crearLimitador(1000);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const secret = request.headers.get("x-internal-secret");
  if (!secret || secret !== process.env.INTERNAL_API_SECRET) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  after(async () => {
    const pendiente = limitador.registrar(false);
    if (!pendiente) return;
    try {
      await adminDb
        .collection(RETIRO_COLECCION)
        .doc(RETIRO_INTERNAL_WEB_CONTEXT)
        .set(
          camposContadorSimple(pendiente, {
            increment: (n) => FieldValue.increment(n),
            ahora: FieldValue.serverTimestamp(),
          }),
          { merge: true }
        );
    } catch {
      limitador.devolver(pendiente);
      console.warn("[retiro-ruta][internal-web-context] no se pudo actualizar el contador");
    }
  });
  return NextResponse.json(cuerpoRetiro(MENSAJE_RETIRO_INTERNAL_WEB_CONTEXT), { status: 410 });
}
