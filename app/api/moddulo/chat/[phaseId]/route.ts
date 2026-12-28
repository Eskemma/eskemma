// app/api/moddulo/chat/[phaseId]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { anthropic, CLAUDE_MODEL } from "@/lib/ai/claude";
import { getPhaseSystemPrompt } from "@/lib/ai/phases/prompts";
import { appendChatMessage, getProject } from "@/lib/moddulo/project";
import { buildPhaseContext } from "@/lib/moddulo/knowledge-injector";
import { borrarAdjuntosRechazados, leerAdjuntosDelChat, rechazoPorNumero } from "@/lib/moddulo/extraerAdjuntosChat";
import { MENSAJE_REQUIERE_AUTORIZACION_ADJUNTOS, MOTIVO_ADJUNTOS, marcasDeAdjuntos } from "@/lib/moddulo/adjuntosChat";
import { autorizaIA, cuerpoRequiereAutorizacionIA } from "@/lib/moddulo/autorizacionIA";
import { LIMITE_MENSAJE_CHAT, esperarGuardado, prepararHistorialChat } from "@/lib/moddulo/chatContexto";
import { sonAdjuntosDeUsuario } from "@/lib/moddulo/storagePathAuth";
import { construirAvisoRechazo, filtrarExtraccionSinRespaldo } from "@/lib/moddulo/extractedDataGrounding";
import { adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import type { PhaseId, ChatRequest, ChatAttachment, XPCTO, PIPItem, TareaPIP } from "@/types/moddulo.types";
import { PHASE_ORDER } from "@/types/moddulo.types";
import { filtrarExtraccionChat } from "@/lib/moddulo/projectPatch";
import { eventoErrorChat, lineaFalloModeloChat, textoFalloChat } from "@/lib/moddulo/falloModeloChat";
import { descripcionError } from "@/lib/moddulo/registroModelo";
import { construirEntradasAdjuntosF2, entradasNuevasAdjuntosF2, type EntradaAdjuntoF2 } from "@/lib/moddulo/archivosAdjuntosF2";

// H-V127: la respuesta más larga (4096 tokens a ~50 tok/s) tarda ≈ 80 s. 180 s (antes 120) acota una llamada colgada a 3 minutos (el SDK espera hasta 10) y deja sitio a la
// lectura de PDF (1a-1c-3b), que puede usar hasta ~50 s ANTES del modelo: 20 s de espera del semáforo + 30 s de presupuesto de lectura. Las demás rutas que llaman al modelo
// declaran 300 porque generan documentos enteros.
export const maxDuration = 180;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ phaseId: string }> }
) {
  try {
    // Autenticación
    const session = await getSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { phaseId } = await params;

    // Validar phaseId
    if (!PHASE_ORDER.includes(phaseId as PhaseId)) {
      return NextResponse.json({ error: "Fase inválida" }, { status: 400 });
    }

    const body: ChatRequest = await request.json();
    // `chatHistory` del cuerpo ya no se usa: el contexto sale del historial PERSISTIDO (H-V127).
    const { message, projectId, currentFormData, xpctoContext, attachments, autorizarIA } = body;

    if (message === undefined || !projectId) {
      return NextResponse.json(
        { error: "message y projectId son requeridos" },
        { status: 400 }
      );
    }

    // H-V127: el tope va ANTES de toda lectura o llamada al modelo (también en F1 con archivos, que extrae con otra llamada).
    // Nunca se recorta: un mensaje más largo se rechaza y la persona lo acorta o lo divide.
    if (typeof message !== "string") {
      return NextResponse.json({ error: "message debe ser texto" }, { status: 400 });
    }
    if (message.length > LIMITE_MENSAJE_CHAT) {
      return NextResponse.json(
        {
          error: "mensaje_demasiado_largo",
          limite: LIMITE_MENSAJE_CHAT,
          longitud: message.length,
          mensaje: `El mensaje supera ${LIMITE_MENSAJE_CHAT.toLocaleString("es-MX")} caracteres por ${(message.length - LIMITE_MENSAJE_CHAT).toLocaleString("es-MX")}; acórtalo o divídelo. No se envió nada al modelo.`,
        },
        { status: 400 }
      );
    }

    // Los adjuntos llegan del cliente y extractTextPerFile los lee con Admin
    // SDK (bypasea storage.rules): cada uno debe traer un storagePath dentro
    // de moddulo/${uid}/${projectId}/. Se exige también su presencia — sin
    // storagePath, extractTextPerFile haría fetch(attachment.url).
    if (attachments && attachments.length > 0 && !sonAdjuntosDeUsuario(attachments, session.uid, projectId)) {
      return NextResponse.json({ error: "storagePath no autorizado" }, { status: 403 });
    }

    // Corte de adjuntos. Leer los archivos con el modelo ES una autorización de gasto (como enviar un mensaje): sin
    // `autorizarIA: true` se responde 409 ANTES de descargar, leer o llamar al modelo. Desde aquí cada archivo ya es del propio
    // usuario (validado arriba), así que si el envío se rechaza se BORRAN los que el cliente acababa de subir (no quedan huérfanos).
    const hayAdjuntos = Array.isArray(attachments) && attachments.length > 0;
    if (hayAdjuntos) {
      if (!autorizaIA(autorizarIA)) {
        await borrarAdjuntosRechazados(attachments!);
        return NextResponse.json(cuerpoRequiereAutorizacionIA(MENSAJE_REQUIERE_AUTORIZACION_ADJUNTOS, MOTIVO_ADJUNTOS), { status: 409 });
      }
      const porNumero = rechazoPorNumero(attachments!);
      if (porNumero && !porNumero.ok) {
        await borrarAdjuntosRechazados(attachments!);
        return NextResponse.json({ error: porNumero.codigo, mensaje: porNumero.mensaje }, { status: porNumero.status });
      }
    }

    // Fetch project to get type and phase data for knowledge injection
    const project = await getProject(projectId, session.uid);
    if (!project) {
      if (hayAdjuntos) await borrarAdjuntosRechazados(attachments!);
      return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
    }

    // KPIs confirmed in F6 — used in F7 and F8
    const kpisSeleccionados =
      (project.phases?.tactica?.data?.kpisSeleccionados as string[] | undefined) ?? undefined;

    // Knowledge context is prepended to the phase system prompt
    const knowledgeContext = await buildPhaseContext({
      phaseId: phaseId as PhaseId,
      projectType: project.type,
      maniobra:
        (project.phases?.diagnostico?.data?.maniobra as string | undefined) ?? undefined,
      kpisSeleccionados,
      pip: (project.phases?.exploracion?.dvs?.pip as PIPItem[] | undefined) ?? undefined,
      tareas: (project.phases?.investigacion?.f3TareasPIP as TareaPIP[] | undefined) ?? undefined,
    });

    // Build XPCTO context server-side from Firestore on every request.
    // Prevents stale client state from causing Claude to lose F1 project data
    // across browser sessions — same pattern as generate-m1-express/route.ts.
    const serverXpcto = project.xpcto as XPCTO | undefined;
    const mergedXpctoContext: Record<string, unknown> | undefined =
      serverXpcto || xpctoContext
        ? {
            ...(xpctoContext ?? {}),        // client extras: sefix, etc.
            tipoProyecto: project.type,     // always from Firestore
            ...(serverXpcto
              ? {
                  hito: serverXpcto.hito,
                  sujeto: serverXpcto.sujeto,
                  capacidades: serverXpcto.capacidades,
                  tiempo: serverXpcto.tiempo,
                  justificacion: serverXpcto.justificacion,
                }
              : {}),
          }
        : undefined;

    const baseSystemPrompt = getPhaseSystemPrompt(
      phaseId as PhaseId,
      currentFormData,
      mergedXpctoContext,
      // Territorio estructurado del proyecto (Firestore): NO va dentro de mergedXpctoContext, que alimenta el grounding.
      project.territorio
    );
    const systemPrompt = knowledgeContext
      ? `${knowledgeContext}\n\n${baseSystemPrompt}`
      : baseSystemPrompt;

    if (process.env.NODE_ENV === "development") {
      console.log(`=== KNOWLEDGE CONTEXT F${phaseId} ===`);
      console.log("Longitud del contexto:", knowledgeContext.length, "caracteres");
      console.log("Preview (primeros 500 chars):", knowledgeContext.substring(0, 500));
      console.log("=== FIN KNOWLEDGE CONTEXT ===");
    }

    // F1 con adjuntos → modo extracción XPCTO (A6)
    if (phaseId === "proposito" && attachments && attachments.length > 0) {
      return handleXpctoExtraction(attachments, projectId, session.uid, message);
    }

    // Preparar mensaje: si hay adjuntos, extraer texto (una sola vez) e inyectarlo
    let userMessageContent = message;
    // Texto de los adjuntos de ESTE turno — también es fuente de respaldo del
    // guard de grounding de lo que el modelo extrae (más abajo).
    let textoAdjuntos: string[] = [];
    if (attachments && attachments.length > 0) {
      const lectura = await leerAdjuntosDelChat(attachments, { uid: session.uid, fase: phaseId });
      if (!lectura.ok) {
        await borrarAdjuntosRechazados(attachments);
        return NextResponse.json({ error: lectura.codigo, mensaje: lectura.mensaje }, { status: lectura.status, ...(lectura.headers ? { headers: lectura.headers } : {}) });
      }
      const { content: attachmentTexts, failedFiles, perFileTexts } = lectura;
      textoAdjuntos = perFileTexts;
      if (attachmentTexts) {
        const failedNote = failedFiles.length > 0
          ? `[Nota del sistema: No se pudo procesar: ${failedFiles.join(", ")}]\n\n`
          : "";
        userMessageContent = failedNote + attachmentTexts + (message ? `\n\n---\n\n${message}` : "");
      }
      // Guardar refs + extracto en F2 (fire-and-forget). H-V154: solo se agrega lo que no está ya (por huella del extracto), así un
      // reintento o un reenvío del mismo archivo no lo duplica; la lectura y la escritura van en UNA transacción.
      if (phaseId === "exploracion") {
        const candidatas = construirEntradasAdjuntosF2(attachments, perFileTexts, new Date().toISOString());
        const ref = adminDb.collection("moddulo_projects").doc(projectId);
        adminDb
          .runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const existentes =
              ((snap.data() as { phases?: { exploracion?: { archivosAdjuntos?: EntradaAdjuntoF2[] } } } | undefined)?.phases?.exploracion
                ?.archivosAdjuntos) ?? [];
            const nuevas = entradasNuevasAdjuntosF2(existentes, candidatas);
            if (nuevas.length === 0) return;
            tx.update(ref, {
              "phases.exploracion.archivosAdjuntos": [...existentes, ...nuevas],
              updatedAt: FieldValue.serverTimestamp(),
            });
          })
          // Solo clase y estado: el objeto del error puede citar el cuerpo del proveedor o datos del proyecto (H-V155).
          .catch((err) => console.error(`[chat/route] error_guardando_adjuntos_f2 ${descripcionError(err)}`));
      }
    }

    const messages: { role: "user" | "assistant"; content: string }[] = [
      // Historial PERSISTIDO (leído con `getProject` ANTES de guardar el mensaje actual: no se duplica), normalizado y con
      // ventana (H-V127). Nunca el que manda el cliente.
      ...prepararHistorialChat(project.phases?.[phaseId as PhaseId]?.chatHistory),
      // Mensaje actual del usuario (con texto de adjuntos si los hay)
      { role: "user" as const, content: userMessageContent },
    ];

    // Documentos que el usuario compartió en turnos ANTERIORES: su texto no se
    // guarda en el historial, pero sí (a) el borrador XPCTO extraído del
    // documento en F1 y (b) el texto extraído de los adjuntos de F2. Son
    // respaldo legítimo para el guard de grounding cuando el usuario dice
    // "toma los datos del documento" en un turno posterior.
    const fasesRaw = project.phases as unknown as Record<string, Record<string, unknown> | undefined> | undefined;
    const textosDeDocumentosPersistidos: string[] = [];
    if (phaseId === "proposito" && fasesRaw?.proposito?.xpctoBorrador) {
      textosDeDocumentosPersistidos.push(JSON.stringify(fasesRaw.proposito.xpctoBorrador));
    }
    if (phaseId === "exploracion") {
      const guardados = (fasesRaw?.exploracion?.archivosAdjuntos as { textoExtraido?: string }[] | undefined) ?? [];
      for (const a of guardados) if (a.textoExtraido) textosDeDocumentosPersistidos.push(a.textoExtraido);
    }

    // H-V127: el mensaje de la persona se guarda y se ESPERA antes de llamar al modelo, para que el siguiente turno lo lea del
    // historial persistido (un guardado que falla o tarda más de 8 s no detiene el turno: se registra).
    const guardoUsuario = await esperarGuardado(
      appendChatMessage(projectId, phaseId as PhaseId, {
        id: crypto.randomUUID(),
        role: "user",
        content: message,
        timestamp: new Date().toISOString(),
        // Marca del archivo (nombre y tipo, nunca el contenido), armada AQUÍ a partir de los adjuntos validados.
        ...(hayAdjuntos ? { adjuntos: marcasDeAdjuntos(attachments!) } : {}),
      })
    );
    if (!guardoUsuario) console.error("[chat/route] No se confirmó el guardado del mensaje de usuario");

    // Streaming con Claude
    const stream = await anthropic.messages.stream({
      model: CLAUDE_MODEL,
      max_tokens: 4096,
      system: systemPrompt,
      messages,
    });

    // Crear ReadableStream para el cliente
    // H-V150: el cuerpo de `start()` lleva su PROPIO try/catch (el de la ruta ya terminó cuando esto corre). Un fallo del modelo es
    // un evento `error` + una línea de registro con la clase, nunca una excepción: el flujo SIEMPRE se cierra. Una desconexión del
    // cliente (enqueue/close lanzan) NO es un fallo del modelo: se deja de enviar y el turno sigue hasta guardarse.
    let clienteConectado = true;
    const readableStream = new ReadableStream({
      cancel() {
        clienteConectado = false;
      },
      async start(controller) {
        const encoder = new TextEncoder();
        let fullText = "";
        const enviar = (obj: unknown): void => {
          if (!clienteConectado) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
          } catch {
            clienteConectado = false;
          }
        };
        const cerrar = (): void => {
          try {
            controller.close();
          } catch {
            // el cliente ya se fue o el flujo ya estaba cerrado
          }
        };

        try {
          let falloDelModelo: { err: unknown } | null = null;
          try {
            for await (const chunk of stream) {
              if (
                chunk.type === "content_block_delta" &&
                chunk.delta.type === "text_delta"
              ) {
                const text = chunk.delta.text;
                fullText += text;
                enviar({ type: "text", content: text });
              }
            }
          } catch (err) {
            falloDelModelo = { err };
          }

          if (falloDelModelo) {
            // Solo se registra la clase, el status y la causa. La respuesta parcial NO se guarda como del asistente ni se extraen datos
            // de ella; el mensaje de la persona ya quedó guardado (H-V127) y lo que se subió se conserva.
            console.error(lineaFalloModeloChat(falloDelModelo.err, phaseId, fullText ? "tras_texto" : "antes_del_primer_chunk"));
            enviar(eventoErrorChat(falloDelModelo.err, hayAdjuntos, fullText.length > 0));
            return;
          }

          // Al terminar el stream, intentar extraer datos estructurados
          let { extractedData, reasoning } = extractDataFromResponse(fullText, phaseId as PhaseId);

          // Guard de grounding: cifras/fechas que el usuario no dio (en ninguna
          // forma equivalente) se descartan ANTES de emitirse al cliente y de
          // escribirse a Firestore — la escritura de abajo es el único efecto
          // irreversible de este chat. La fuente de "lo que el usuario dijo" es el
          // historial PERSISTIDO (no el chatHistory que manda el cliente).
          // Forense 26-09-18: "~170,000 representantes" y "2030-06-01" inventados.
          if (extractedData) {
            try {
              const historialFase = project.phases?.[phaseId as PhaseId]?.chatHistory ?? [];
              const grounding = filtrarExtraccionSinRespaldo(extractedData, {
                mensajesUsuarioPrevios: historialFase.filter((m) => m.role === "user").map((m) => m.content),
                mensajeActual: message,
                textoAdjuntos,
                textosContexto: [
                  JSON.stringify(mergedXpctoContext ?? {}),
                  JSON.stringify(currentFormData ?? {}),
                  ...textosDeDocumentosPersistidos,
                ],
                ultimoMensajeAsistente: [...historialFase].reverse().find((m) => m.role === "assistant")?.content,
              });
              if (grounding.rechazados.length > 0) {
                console.warn(
                  "[chat/route] extractedData sin respaldo descartado:",
                  phaseId,
                  grounding.rechazados.map((r) => `${r.clave} → ${r.sinRespaldo.join(" | ")}`)
                );
                // Sin este aviso el modelo habría dicho que registró un dato que
                // nunca se guardó.
                const aviso = construirAvisoRechazo(grounding.rechazados);
                fullText += aviso;
                enviar({ type: "text", content: aviso });
                extractedData = Object.keys(grounding.aceptados).length > 0 ? grounding.aceptados : null;
                if (!extractedData) reasoning = null;
              }
            } catch (err) {
              // Fail-closed: si el guard falla, NO se persiste nada de esta
              // extracción (el chat sigue). Mejor perder un dato que escribir
              // uno sin verificar.
              console.error("[chat/route] Error en guard de grounding — extracción descartada:", err);
              extractedData = null;
              reasoning = null;
            }
          }

          if (extractedData && Object.keys(extractedData).length > 0) {
            enviar({ type: "extracted-data", extractedData, reasoning });
          }

          // Guardar el mensaje de Moddulo en Firestore (sin bloquear el stream)
          // Omit optional fields when falsy — Firestore rejects undefined in arrayUnion
          const assistantMessage = {
            id: crypto.randomUUID(),
            role: "assistant" as const,
            content: fullText,
            timestamp: new Date().toISOString(),
            ...(extractedData && Object.keys(extractedData).length > 0 ? { extractedData } : {}),
            ...(reasoning ? { reasoning } : {}),
          };

          // H-V127: se espera ANTES de cerrar el flujo (el entorno puede cortar al terminar la respuesta y el siguiente turno
          // leería un historial sin esta respuesta).
          const guardados: Promise<unknown>[] = [appendChatMessage(projectId, phaseId as PhaseId, assistantMessage)];

          // Auto-persistencia de datos extraídos por fase:
          // - F1: campos xpcto.* → project.xpcto (dot-notation)
          // - F2+: campos pestl.*, semaforo.*, hipotesis.*, etc. → phases[phaseId].data (dot-notation)
          if (extractedData && Object.keys(extractedData).length > 0) {
            // H-M5 (26-10-07): el sufijo de estas claves lo controla el MODELO (y, vía inyección en
            // el mensaje del usuario, el usuario): solo se persisten las 8 rutas de XPCTO y, en F2,
            // las hojas del formulario real. Lo demás se descarta (se registra solo el NOMBRE).
            const { xpctoUpdates, phaseDataUpdates, descartadas } = filtrarExtraccionChat(
              extractedData,
              phaseId as PhaseId
            );
            if (descartadas.length > 0) {
              console.warn("[chat/route] claves extraídas descartadas por no ser rutas válidas:", descartadas);
            }

            const combinedUpdates = { ...xpctoUpdates, ...phaseDataUpdates };
            if (Object.keys(combinedUpdates).length > 0) {
              guardados.push(
                adminDb
                  .collection("moddulo_projects")
                  .doc(projectId)
                  .update({ ...combinedUpdates, updatedAt: FieldValue.serverTimestamp() })
              );
            }
          }

          const confirmados = await Promise.all(guardados.map((g) => esperarGuardado(g)));
          if (confirmados.some((ok) => !ok)) console.error("[chat/route] No se confirmó el guardado de la respuesta o de sus datos");

          enviar({ type: "done" });
        } catch (err) {
          // Un error DESPUÉS de la respuesta (no del modelo): se registra la clase y la persona recibe el aviso genérico.
          console.error(`[chat/route] error_interno ${descripcionError(err)} fase=${phaseId}`);
          enviar({ type: "error", causa: "otro", mensaje: textoFalloChat("otro", hayAdjuntos), parcial: fullText.length > 0 });
        } finally {
          cerrar();
        }
      },
    });

    return new Response(readableStream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("[chat/route] Error:", error);
    return NextResponse.json(
      { error: "Error al procesar el mensaje" },
      { status: 500 }
    );
  }
}

// ==========================================
// ADJUNTOS — EXTRACCIÓN DE TEXTO
// ==========================================

/** H-V150: el mismo evento `error` del chat (causa y texto por causa, con la nota de archivos) y el flujo cerrado, sin `done`. */
function streamErrorEventoSSE(err: unknown): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(encoder.encode(`data: ${JSON.stringify(eventoErrorChat(err, true, false))}\n\n`));
      c.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
  });
}

function streamErrorSSE(message: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "text", content: message })}\n\n`));
      c.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`));
      c.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
  });
}

// ==========================================
// F1 — MODO EXTRACCIÓN XPCTO (A6)
// ==========================================

const XPCTO_EXTRACTION_SYSTEM = `Eres el asistente de extracción de variables XPCTO de Moddulo.
A partir del documento proporcionado por el usuario, extrae los valores
para las cinco variables del proyecto:
X (Hito/Meta de victoria): resultado cuantificable, ámbito, fecha, criterio de verificación
P (Sujeto/Actor principal): identidad, trayectoria, imagen, arquetipo, fronteras éticas
C (Capacidades): financiero, humano, organizacional, material
T (Tiempo): fecha inicio, fecha hito, hitos intermedios, restricciones
O (Justificación): problema público, beneficiarios, conexión P-O, criterio integridad

Para cada variable:
- Si encuentras información suficiente: extrae el valor propuesto
- Si la información es parcial: extrae lo que hay y marca los campos faltantes como "no encontrado"
- Si no encuentras información: marca confianza como "no_encontrado"

Responde ÚNICAMENTE con JSON válido:
{"x":{"resultado":"...","ambito":"...","fecha":"...","criterioVerificacion":"...","confianza":"alta|media|baja|no_encontrado"},"p":{"identidad":"...","trayectoria":"...","imagenActual":"...","arquetipoEstilo":"...","fronterasEticas":"...","confianza":"..."},"c":{"financiero":"...","humano":"...","organizacional":"...","material":"...","confianza":"..."},"t":{"fechaInicio":"...","fechaHito":"...","hitosIntermedios":"...","restricciones":"...","confianza":"..."},"o":{"problemaPublico":"...","beneficiarios":"...","conexionPO":"...","criterioIntegridad":"...","confianza":"..."}}`;

type XpctoConfianza = "alta" | "media" | "baja" | "no_encontrado";
interface XpctoExtraido {
  x: { resultado: string; ambito: string; fecha: string; criterioVerificacion: string; confianza: XpctoConfianza };
  p: { identidad: string; trayectoria: string; imagenActual: string; arquetipoEstilo: string; fronterasEticas: string; confianza: XpctoConfianza };
  c: { financiero: string; humano: string; organizacional: string; material: string; confianza: XpctoConfianza };
  t: { fechaInicio: string; fechaHito: string; hitosIntermedios: string; restricciones: string; confianza: XpctoConfianza };
  o: { problemaPublico: string; beneficiarios: string; conexionPO: string; criterioIntegridad: string; confianza: XpctoConfianza };
}

function construirMensajeConfirmacion(xpcto: XpctoExtraido): string {
  const lines = [
    "He analizado el documento que compartiste. A partir de él propongo los siguientes valores para las variables XPCTO. Revisa cada uno y confirma, corrige o complementa:\n",
  ];

  const varMap: [string, string, XpctoConfianza][] = [
    ["X — Hito", xpcto.x.resultado !== "no encontrado" ? xpcto.x.resultado : "No encontré información suficiente para esta variable", xpcto.x.confianza],
    ["P — Sujeto", xpcto.p.identidad !== "no encontrado" ? xpcto.p.identidad : "No encontré información suficiente para esta variable", xpcto.p.confianza],
    ["C — Capacidades", xpcto.c.financiero !== "no encontrado" ? xpcto.c.financiero : "No encontré información suficiente para esta variable", xpcto.c.confianza],
    ["T — Tiempo", xpcto.t.fechaInicio !== "no encontrado" ? xpcto.t.fechaInicio : "No encontré información suficiente para esta variable", xpcto.t.confianza],
    ["O — Justificación", xpcto.o.problemaPublico !== "no encontrado" ? xpcto.o.problemaPublico : "No encontré información suficiente para esta variable", xpcto.o.confianza],
  ];

  for (const [label, value, confianza] of varMap) {
    const nota = confianza === "no_encontrado" ? " _(sin datos)_" : confianza === "baja" ? " _(confianza baja — verificar)_" : "";
    lines.push(`**${label}:** ${value}${nota}`);
  }

  lines.push("\n¿Qué ajustes necesita esta propuesta?");
  return lines.join("\n");
}

async function handleXpctoExtraction(
  attachments: ChatAttachment[],
  projectId: string,
  userId: string,
  message: string
): Promise<Response> {
  const SSE_HEADERS = {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  };

  const encoder = new TextEncoder();

  try {
    const lectura = await leerAdjuntosDelChat(attachments, { uid: userId, fase: "proposito" });
    if (!lectura.ok) {
      await borrarAdjuntosRechazados(attachments);
      return NextResponse.json({ error: lectura.codigo, mensaje: lectura.mensaje }, { status: lectura.status, ...(lectura.headers ? { headers: lectura.headers } : {}) });
    }
    const { content, failedFiles } = lectura;

    if (!content.trim()) {
      return streamErrorSSE(
        "No se pudo leer ningún archivo adjunto. Verifica que sean PDF, Word o TXT válidos y vuelve a intentarlo."
      );
    }

    // H-V141: el mensaje de la persona se guarda (con la marca de sus archivos) y su texto viaja con los documentos; antes se ignoraba.
    // Se espera el guardado ANTES de llamar al modelo, como en F2 y F3.
    const guardoUsuario = await esperarGuardado(
      appendChatMessage(projectId, "proposito", {
        id: crypto.randomUUID(),
        role: "user",
        content: message,
        timestamp: new Date().toISOString(),
        adjuntos: marcasDeAdjuntos(attachments),
      })
    );
    if (!guardoUsuario) console.error("[chat/route] No se confirmó el guardado del mensaje de usuario (extracción)");

    const base = failedFiles.length > 0
      ? `[Nota del sistema: No se pudo procesar: ${failedFiles.join(", ")}. Extrae XPCTO solo del contenido disponible.]\n\n${content}`
      : content;
    const contenidoParaClaude = message.trim()
      ? `${base}\n\n---\n\nNota de la persona al enviar los archivos (úsala como contexto; los datos salen de los documentos):\n${message.trim()}`
      : base;

    if (process.env.NODE_ENV === "development") {
      console.log("[XPCTO extraction] contenido enviado a Claude (primeros 500 chars):", contenidoParaClaude.substring(0, 500));
      if (failedFiles.length > 0) console.log("[XPCTO extraction] archivos fallidos:", failedFiles);
    }

    // H-V150: SOLO la llamada al modelo produce el evento de error del servicio de IA; descarga, lectura, guardado y
    // parseo conservan el texto de siempre (catch de abajo), para no decir «problema con la IA» de algo que no lo fue.
    let extraction: Awaited<ReturnType<typeof anthropic.messages.create>>;
    try {
      extraction = await anthropic.messages.create({
        model: CLAUDE_MODEL,
        max_tokens: 2000,
        system: XPCTO_EXTRACTION_SYSTEM,
        messages: [{ role: "user", content: contenidoParaClaude }],
      });
    } catch (errModelo) {
      console.error(lineaFalloModeloChat(errModelo, "proposito", "antes_del_primer_chunk", "fallo_extraccion_xpcto"));
      return streamErrorEventoSSE(errModelo);
    }

    let rawText = extraction.content[0].type === "text" ? extraction.content[0].text : "{}";

    // Strip markdown fences — Claude may wrap JSON despite explicit instructions
    const fence = rawText.trim().match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/i);
    if (fence) {
      rawText = fence[1].trim();
    } else {
      // Second pass: extract first { ... last } (covers preamble text before the block)
      const firstBrace = rawText.indexOf("{");
      const lastBrace = rawText.lastIndexOf("}");
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        rawText = rawText.slice(firstBrace, lastBrace + 1);
      }
    }

    let xpctoExtraido: XpctoExtraido;
    try {
      xpctoExtraido = JSON.parse(rawText) as XpctoExtraido;
    } catch {
      return streamErrorSSE(
        "No se pudo extraer el JSON del documento. Por favor, intenta de nuevo con un archivo diferente."
      );
    }

    // Guardar borrador en Firestore
    adminDb
      .collection("moddulo_projects")
      .doc(projectId)
      .update({
        "phases.proposito.xpctoBorrador": xpctoExtraido,
        updatedAt: FieldValue.serverTimestamp(),
      })
      .catch((err) => console.error("[chat/route] Error guardando xpctoBorrador:", err));

    const respuesta = construirMensajeConfirmacion(xpctoExtraido);

    // Guardar el mensaje del asistente en historial
    appendChatMessage(projectId, "proposito", {
      id: crypto.randomUUID(),
      role: "assistant",
      content: respuesta,
      timestamp: new Date().toISOString(),
    }).catch((err) => console.error("[chat/route] Error guardando mensaje extracción:", err));

    const readableStream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "text", content: respuesta })}\n\n`));
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "extracted-data", extractedData: { "xpcto.borrador": xpctoExtraido } })}\n\n`
          )
        );
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`));
        controller.close();
      },
    });

    return new Response(readableStream, { headers: SSE_HEADERS });
  } catch (error) {
    // H-V150: fallo que NO es la llamada al modelo (descarga, lectura, guardado, parseo): texto de siempre y registro de solo clase
    // (antes se imprimía el objeto del error completo, que puede citar el cuerpo del proveedor).
    console.error(`[chat/route] error_interno_extraccion_xpcto ${descripcionError(error)}`);
    return streamErrorSSE("Hubo un error al procesar el documento. ¿Puedes intentarlo de nuevo?");
  }
}

// ==========================================
// EXTRACCIÓN DE DATOS ESTRUCTURADOS
// ==========================================

function extractDataFromResponse(
  text: string,
  _phaseId: PhaseId
): { extractedData: Record<string, unknown> | null; reasoning: string | null } {
  const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/);
  if (!jsonMatch) return { extractedData: null, reasoning: null };

  try {
    const parsed = JSON.parse(jsonMatch[1]);
    const reasoning = typeof parsed.__reasoning === "string" ? parsed.__reasoning : null;

    // Separar __reasoning del resto de datos del formulario
    const { __reasoning: _, ...formData } = parsed;
    const extractedData = Object.keys(formData).length > 0 ? formData : null;

    return { extractedData, reasoning };
  } catch {
    return { extractedData: null, reasoning: null };
  }
}
