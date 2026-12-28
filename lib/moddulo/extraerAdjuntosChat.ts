// lib/moddulo/extraerAdjuntosChat.ts
// Corte de adjuntos — SOLO SERVIDOR. Orquesta la lectura de los archivos de UN mensaje del chat de Moddulo con los topes de
// `adjuntosChat.ts`, en el orden que gasta lo menos posible:
//   1) número de archivos y tamaño (metadatos de Storage, SIN descargar);
//   2) todo lo que NO usa el modelo (texto de DOCX/TXT/CSV, PDF con texto, número de páginas de un PDF sin texto);
//   3) topes de páginas y de texto (rechazo, nunca recorte);
//   4) solo entonces la visión (imágenes y PDF sin texto), y los topes de texto se revisan otra vez con su resultado.
// Cualquier rechazo ocurre ANTES de la llamada al modelo del chat y, salvo las visiones del paso 4, antes de todo gasto.

import { adminDb, adminStorage } from "@/lib/firebase-admin";
import { completarConVision, isExtractionError, prepararAdjunto, type AdjuntoPreparado } from "@/lib/moddulo/attachments";
import {
  CODIGO_ADJUNTOS_DEMASIADOS,
  CODIGO_ADJUNTO_GRANDE,
  CODIGO_ADJUNTO_ILEGIBLE,
  CODIGO_ADJUNTO_PAGINAS,
  LIMITES_ADJUNTOS,
  evaluarTopesTexto,
  textoAdjuntoGrande,
  textoAdjuntoIlegible,
  textoAdjuntoPaginas,
  textoAdjuntosDemasiados,
  textoAdjuntosTextoTotalConVision,
  reservaDeVision,
  CODIGO_ADJUNTOS_TEXTO,
} from "@/lib/moddulo/adjuntosChat";
import { leerPdfsDeMensaje, type DepsLecturaMensaje } from "@/lib/moddulo/documentos/pdf/lecturaCompartida";
import type { ChatAttachment } from "@/types/moddulo.types";

export type ResultadoAdjuntosChat =
  | { ok: true; content: string; failedFiles: string[]; perFileTexts: string[] }
  | { ok: false; status: 400 | 429 | 503; codigo: string; mensaje: string; headers?: Record<string, string> };

/** Quién lee (el freno es por persona) y en qué fase; `deps` solo para pruebas. */
export interface ContextoLecturaChat {
  uid: string;
  fase?: string;
  deps?: Partial<DepsLecturaMensaje>;
}

const ERROR_ARCHIVO = "[Error procesando archivo]";

/** Rechazo por número de archivos (no necesita Storage). */
export function rechazoPorNumero(attachments: ChatAttachment[]): ResultadoAdjuntosChat | null {
  if (attachments.length > LIMITES_ADJUNTOS.maxArchivos) {
    return { ok: false, status: 400, codigo: CODIGO_ADJUNTOS_DEMASIADOS, mensaje: textoAdjuntosDemasiados(attachments.length) };
  }
  return null;
}

/** Rutas de Storage válidas (texto no vacío) de una lista de adjuntos; lo demás se ignora (nunca llega a `file()`). */
function rutasDeStorage(attachments: ChatAttachment[]): string[] {
  return attachments.map((a) => a?.storagePath).filter((r): r is string => typeof r === "string" && r.length > 0);
}

async function rechazoPorTamano(attachments: ChatAttachment[]): Promise<ResultadoAdjuntosChat | null> {
  for (const a of attachments) {
    if (typeof a?.storagePath !== "string" || a.storagePath.length === 0) continue; // sin ruta no hay metadatos que leer
    try {
      const [meta] = await adminStorage.bucket().file(a.storagePath).getMetadata();
      const bytes = Number((meta as { size?: unknown }).size);
      if (Number.isFinite(bytes) && bytes > LIMITES_ADJUNTOS.maxBytesArchivo) {
        return { ok: false, status: 400, codigo: CODIGO_ADJUNTO_GRANDE, mensaje: textoAdjuntoGrande(a.nombre, bytes) };
      }
    } catch {
      /* sin metadatos (no existe o no se pudo leer): la lectura del paso 2 lo dirá («No se pudo acceder») */
    }
  }
  return null;
}

export async function leerAdjuntosDelChat(attachments: ChatAttachment[], ctx: ContextoLecturaChat): Promise<ResultadoAdjuntosChat> {
  const porNumero = rechazoPorNumero(attachments);
  if (porNumero) return porNumero;
  const porTamano = await rechazoPorTamano(attachments);
  if (porTamano) return porTamano;

  const preparados = await Promise.allSettled(attachments.map(prepararAdjunto));
  const listos: (AdjuntoPreparado | null)[] = preparados.map((r) => (r.status === "fulfilled" ? r.value : null));

  // PDF (1a-1c-3b): se leen TODOS juntos por el lector aislado y el semáforo compartido (una sola toma por mensaje, en serie, con presupuesto y freno por persona). Un rechazo
  // (pesado, protegido, dañado, ocupado, pausado…) ocurre ANTES de la visión y del modelo del chat: no se gasta autorización ni se escribe nada en el historial.
  const idxPdf = listos.flatMap((p, i) => (p?.tipo === "pdf" ? [i] : []));
  if (idxPdf.length > 0) {
    const lecturas = await leerPdfsDeMensaje(
      idxPdf.map((i) => ({ nombre: attachments[i].nombre, buffer: (listos[i] as Extract<AdjuntoPreparado, { tipo: "pdf" }>).buffer })),
      { uid: ctx.uid, db: adminDb as never, fase: ctx.fase, ...ctx.deps }
    );
    for (let k = 0; k < idxPdf.length; k++) {
      const l = lecturas[k];
      const i = idxPdf[k];
      const pdf = listos[i] as Extract<AdjuntoPreparado, { tipo: "pdf" }>;
      if (l.tipo === "rechazo") return { ok: false, status: l.status, codigo: l.codigo, mensaje: l.mensaje, ...(l.headers ? { headers: l.headers } : {}) };
      listos[i] = l.tipo === "texto" ? { tipo: "texto", texto: `[Archivo: ${pdf.nombre}]\n${l.texto}` } : { tipo: "vision", nombre: pdf.nombre, mimeType: pdf.mimeType, buffer: pdf.buffer, paginas: l.paginas };
    }
  }

  for (let i = 0; i < listos.length; i++) {
    const p = listos[i];
    if (p?.tipo !== "vision" || p.mimeType !== "application/pdf") continue;
    if (p.paginas === null) {
      return { ok: false, status: 400, codigo: CODIGO_ADJUNTO_ILEGIBLE, mensaje: textoAdjuntoIlegible(attachments[i].nombre) };
    }
    if (p.paginas > LIMITES_ADJUNTOS.maxPaginasVision) {
      return { ok: false, status: 400, codigo: CODIGO_ADJUNTO_PAGINAS, mensaje: textoAdjuntoPaginas(attachments[i].nombre, p.paginas) };
    }
  }

  const textosSinModelo = listos.map((p, i) => {
    const texto = p === null ? ERROR_ARCHIVO : p.tipo === "texto" ? p.texto : "";
    return { nombre: attachments[i].nombre, texto, valido: p?.tipo === "texto" && !isExtractionError(texto) };
  });
  const excedeAntes = evaluarTopesTexto(textosSinModelo);
  if (excedeAntes) return { ok: false, status: 400, ...excedeAntes };

  // Reserva para lo que devolverá la visión (cota por `max_tokens`): si el texto ya leído MÁS esa reserva pasa del tope total, se
  // rechaza ANTES de pagar la visión (sin esto se pagaba la visión y se rechazaba después por el total: hasta ≈ 0,4 $ perdidos).
  const reservada = listos.reduce((n, p) => n + (p?.tipo === "vision" ? reservaDeVision(p.mimeType) : 0), 0);
  const leido = textosSinModelo.reduce((n, a) => n + (a.valido ? a.texto.length : 0), 0);
  if (reservada > 0 && leido + reservada > LIMITES_ADJUNTOS.maxCaracteresTotal) {
    return { ok: false, status: 400, codigo: CODIGO_ADJUNTOS_TEXTO, mensaje: textoAdjuntosTextoTotalConVision(leido, reservada) };
  }

  // Paso 4: visión (única parte que gasta modelo antes de la llamada del chat), todas a la vez como antes.
  const perFileTexts = await Promise.all(
    listos.map(async (p) => {
      if (p === null) return ERROR_ARCHIVO;
      if (p.tipo === "texto") return p.texto;
      if (p.tipo === "pdf") return ERROR_ARCHIVO; // inalcanzable: todo PDF ya se resolvió arriba (texto, escaneo o rechazo)
      try {
        return await completarConVision(p);
      } catch {
        return ERROR_ARCHIVO;
      }
    })
  );
  const excedeDespues = evaluarTopesTexto(
    perFileTexts.map((texto, i) => ({ nombre: attachments[i].nombre, texto, valido: !isExtractionError(texto) }))
  );
  if (excedeDespues) return { ok: false, status: 400, ...excedeDespues };

  const failedFiles: string[] = [];
  const validos: string[] = [];
  perFileTexts.forEach((texto, i) => {
    if (isExtractionError(texto)) failedFiles.push(attachments[i].nombre);
    else validos.push(texto);
  });
  return { ok: true, content: validos.join("\n\n---\n\n"), failedFiles, perFileTexts };
}

/**
 * Borra de Storage los archivos que el cliente acaba de subir cuando el servidor RECHAZA el envío (autorización, tope, error).
 * Solo se llama después de validar que cada `storagePath` es del propio usuario y del proyecto. Mejor esfuerzo: un fallo al
 * borrar no cambia la respuesta (queda en el registro, solo con el número de archivos).
 */
export async function borrarAdjuntosRechazados(attachments: ChatAttachment[]): Promise<void> {
  // Cada borrado va en su propia función async: si `file()` lanzara de forma síncrona, el rechazo queda DENTRO de allSettled y no
  // convierte el rechazo real (409/400) en un 500. Solo cuentan los `storagePath` de texto.
  const resultados = await Promise.allSettled(
    rutasDeStorage(attachments).map(async (ruta) => {
      await adminStorage.bucket().file(ruta).delete({ ignoreNotFound: true });
    })
  );
  const fallidos = resultados.filter((r) => r.status === "rejected").length;
  if (fallidos > 0) console.error(`[chat/route] no se pudieron borrar ${fallidos} adjunto(s) de un envío rechazado`);
}
