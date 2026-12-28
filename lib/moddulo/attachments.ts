// lib/moddulo/attachments.ts
// Shared text extraction for chat attachments.
// Consumers (6): app/api/moddulo/chat/[phaseId], import-moddulo-attachments,
// f3/confirm, f3/canal1/entregar, f3/canal3/vincular, and
// app/api/fontana/sesion/[sesionId]/adjunto.
// extractTextPerFile() resolves the bytes from Storage/URL; the Fontana
// attachment route already has the bytes in memory and calls
// extractTextFromBuffer() directly (it never persists a binary anywhere).

import { anthropic } from "@/lib/ai/claude";
import { adminStorage } from "@/lib/firebase-admin";
import { esUrlDeDescargaDelBucket } from "@/lib/moddulo/storagePathAuth";
import type { ChatAttachment } from "@/types/moddulo.types";

const CLAUDE_MODEL = "claude-sonnet-4-6";

/** Un PDF con menos texto que esto (en total) se considera sin capa de texto y se analiza por visión. Una sola definición. */
export const UMBRAL_TEXTO_PDF = 120;

// Los textos de error del extractor viven en `extractionError.ts` (módulo puro); aquí se reexportan para no cambiar a los importadores.
export { EXTRACTION_ERROR_PREFIXES, isExtractionError } from "./extractionError";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Resolve the effective MIME type. Some browsers send
 * application/octet-stream for Office files, so fall back to the extension.
 */
export function resolveEffectiveMime(tipo: string, nombre: string): string {
  if (tipo && tipo !== "application/octet-stream") return tipo;
  const ext = nombre.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "docx" || ext === "doc") return DOCX_MIME;
  if (ext === "xlsx" || ext === "xls") return XLSX_MIME;
  if (ext === "pdf") return "application/pdf";
  if (ext === "csv") return "text/csv";
  if (ext === "json") return "application/json";
  if (ext === "md" || ext === "txt") return "text/plain";
  return tipo;
}

/** Llamada de visión sobre un PDF sin capa de texto (UNA llamada al modelo, `max_tokens` 2048). */
async function visionPdf(buffer: Buffer, nombre: string): Promise<string> {
  const base64 = buffer.toString("base64");
  const msg = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 2048,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "document",
            source: { type: "base64", media_type: "application/pdf", data: base64 },
          },
          {
            type: "text",
            text: "Extrae toda la información relevante de este documento de forma estructurada.",
          },
        ],
      },
    ],
  });
  const block = msg.content[0];
  return `[Archivo: ${nombre}]\n${block.type === "text" ? block.text : ""}`;
}

/** Llamada de visión sobre una imagen (UNA llamada al modelo, `max_tokens` 1024). */
async function visionImagen(buffer: Buffer, mimeType: string, nombre: string): Promise<string> {
  const validImageTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
  type ImageMediaType = typeof validImageTypes[number];
  const mediaType: ImageMediaType = validImageTypes.includes(mimeType as ImageMediaType)
    ? (mimeType as ImageMediaType)
    : "image/jpeg";
  const base64 = buffer.toString("base64");
  const msg = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
          {
            type: "text",
            text: "Describe el contenido de esta imagen. Si hay texto, transcríbelo. Si hay datos o tablas, descríbelos con precisión.",
          },
        ],
      },
    ],
  });
  const block = msg.content[0];
  return `[Imagen: ${nombre}]\n${block.type === "text" ? block.text : ""}`;
}

/**
 * Extract readable text from an in-memory file buffer. Pure function over
 * (buffer, mime, name) — no network fetch of the file itself, no persistence.
 * PDF/image branches still call Claude for OCR/vision fallback.
 */
export async function extractTextFromBuffer(
  buffer: Buffer,
  mimeType: string,
  nombre: string
): Promise<string> {
  if (mimeType === "application/pdf") {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const pdfParse = require("pdf-parse") as (
        buf: Buffer
      ) => Promise<{ text: string }>;
      const result = await pdfParse(buffer);
      const text = result.text.trim();
      if (text.length >= UMBRAL_TEXTO_PDF) return `[Archivo: ${nombre}]\n${text}`;
    } catch {
      /* fall through to Claude Vision */
    }
    return visionPdf(buffer, nombre);
  }

  if (mimeType.includes("wordprocessingml") || mimeType === "application/msword") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    return `[Archivo: ${nombre}]\n${result.value}`;
  }

  // XLSX / XLS (2026-09-01) — el usuario suele traer su lista de preguntas
  // de indicadores en hoja de cálculo. exceljs (no SheetJS: el paquete npm
  // `xlsx` está desactualizado con advisories). Cada hoja se vuelca a texto
  // tabular (filas separadas por \n, celdas por \t).
  if (
    mimeType === XLSX_MIME ||
    mimeType === "application/vnd.ms-excel" ||
    mimeType.includes("spreadsheetml")
  ) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    // exceljs empaqueta un @types/node viejo cuyo `Buffer` no cuadra con el
    // del proyecto; el Buffer real de Node funciona en runtime.
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const partes: string[] = [];
    wb.eachSheet((sheet) => {
      const filas: string[] = [];
      sheet.eachRow({ includeEmpty: false }, (row) => {
        const celdas = (row.values as unknown[])
          .slice(1) // exceljs indexa desde 1; values[0] siempre es undefined
          .map((v) => {
            if (v === null || v === undefined) return "";
            if (typeof v === "object" && "text" in (v as Record<string, unknown>)) {
              return String((v as { text: unknown }).text ?? "");
            }
            if (typeof v === "object" && "result" in (v as Record<string, unknown>)) {
              return String((v as { result: unknown }).result ?? "");
            }
            return String(v);
          });
        if (celdas.some((c) => c.trim() !== "")) filas.push(celdas.join("\t"));
      });
      if (filas.length > 0) partes.push(`# ${sheet.name}\n${filas.join("\n")}`);
    });
    return `[Archivo: ${nombre}]\n${partes.join("\n\n")}`;
  }

  if (
    mimeType.startsWith("text/") ||
    mimeType === "text/csv" ||
    mimeType === "application/json"
  ) {
    return `[Archivo: ${nombre}]\n${buffer.toString("utf-8")}`;
  }

  if (mimeType.startsWith("image/")) {
    return visionImagen(buffer, mimeType, nombre);
  }

  return `[Archivo no soportado: ${nombre}]`;
}

/** Resuelve los bytes del adjunto (Storage con Admin SDK, o la url del bucket sin seguir redirects). `null` = no se pudo acceder. */
async function descargarAdjunto(attachment: ChatAttachment): Promise<Buffer | null> {
  if (attachment.storagePath) {
    // Admin SDK download — bypasses Storage rules and GCP uniform bucket-level access
    try {
      const [data] = await adminStorage.bucket().file(attachment.storagePath).download();
      return data as Buffer;
    } catch {
      return null;
    }
  }
  // La url puede venir persistida del cliente: solo se descarga si es una
  // url de descarga de nuestro bucket (anti-SSRF, ver storagePathAuth.ts) y
  // sin seguir redirects (una url válida no debe poder saltar a otro host).
  if (!esUrlDeDescargaDelBucket(attachment.url, process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET)) {
    console.warn(`[attachments] url de adjunto rechazada (fuera del bucket): ${attachment.nombre}`);
    return null;
  }
  let res: Response;
  try {
    res = await fetch(attachment.url, { redirect: "error" });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

export async function extractTextPerFile(attachment: ChatAttachment): Promise<string> {
  const buffer = await descargarAdjunto(attachment);
  if (!buffer) return `[No se pudo acceder a ${attachment.nombre}]`;
  const mimeType = resolveEffectiveMime(attachment.tipo, attachment.nombre);
  return extractTextFromBuffer(buffer, mimeType, attachment.nombre);
}

// ── Extracción en DOS tiempos (chat de Moddulo, corte de adjuntos) ───────────────────────────────────────────────────────
// 1) `prepararAdjunto`: todo lo que NO usa el modelo (descarga, texto de DOCX/TXT/CSV/XLSX; el PDF solo se descarga, lo lee el lector aislado). Los archivos que necesitan visión (imágenes y PDF sin texto) se devuelven SIN analizar.
// 2) `completarConVision`: la llamada de visión de esos archivos, que quien llama hace solo si los topes de texto y de páginas
//    ya pasaron. `extractTextPerFile` no cambia (lo siguen usando las demás rutas, sin esos topes).

export type AdjuntoPreparado =
  | { tipo: "texto"; texto: string }
  /** PDF descargado y SIN leer: lo lee `leerPdfsDeMensaje` (lector aislado + semáforo, una sola toma por mensaje; 1a-1c-3b). Este módulo NO abre PDF en proceso. */
  | { tipo: "pdf"; nombre: string; mimeType: string; buffer: Buffer }
  | { tipo: "vision"; nombre: string; mimeType: string; buffer: Buffer; paginas: number | null };

export async function prepararAdjunto(attachment: ChatAttachment): Promise<AdjuntoPreparado> {
  const buffer = await descargarAdjunto(attachment);
  if (!buffer) return { tipo: "texto", texto: `[No se pudo acceder a ${attachment.nombre}]` };
  const mimeType = resolveEffectiveMime(attachment.tipo, attachment.nombre);
  if (mimeType === "application/pdf") {
    // 1a-1c-3b: el PDF NO se abre aquí (antes se abría con pdf-parse EN PROCESO, sin límites: H-V171). Se devuelve descargado y lo lee, junto con los demás PDF del
    // mensaje, `leerPdfsDeMensaje` (lector aislado + semáforo + freno). OJO: `extractTextFromBuffer` (que usan las demás rutas) sigue llamando a pdf-parse con la API v1 (H-V147).
    return { tipo: "pdf", nombre: attachment.nombre, mimeType, buffer };
  }
  if (mimeType.startsWith("image/")) {
    return { tipo: "vision", nombre: attachment.nombre, mimeType, buffer, paginas: null };
  }
  return { tipo: "texto", texto: await extractTextFromBuffer(buffer, mimeType, attachment.nombre) };
}

export async function completarConVision(p: Extract<AdjuntoPreparado, { tipo: "vision" }>): Promise<string> {
  return p.mimeType === "application/pdf" ? visionPdf(p.buffer, p.nombre) : visionImagen(p.buffer, p.mimeType, p.nombre);
}
