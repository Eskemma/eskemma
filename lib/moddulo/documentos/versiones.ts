// lib/moddulo/documentos/versiones.ts
// Reglas de versiones y topes de los documentos de un proyecto (1a-0b). PURO y SIN E/S: recibe el estado y decide; quien llama lee y escribe.
import { createHash } from "node:crypto";
import { TOPES_PROYECTO } from "./constantes";

/** `vigente` = el que se ve en la lista; `anterior` = reemplazado por una versión nueva; `quitado` = la persona lo quitó (se puede restaurar). */
export type EstadoDocumento = "vigente" | "anterior" | "quitado";

export interface DocumentoExistente {
  docId: string;
  nombreClave: string;
  estado: EstadoDocumento;
  /** Número de versión dentro de su nombre-clave (1, 2, 3…). */
  version: number;
}
export interface IngestaNueva {
  docId: string;
  nombreClave: string;
}

export type DecisionVersion =
  | { decision: "nuevo" }
  /** Mismo contenido (misma huella → mismo `docId`): no se guarda otra vez; se devuelve lo que ya existe. */
  | { decision: "duplicado"; docId: string; estado: EstadoDocumento }
  /** Mismo nombre-clave y otro contenido: pasa a ser la versión n+1 y reemplaza a la vigente. */
  | { decision: "version_nueva"; version: number }
  | { decision: "rechazo"; motivo: "tope_visibles" | "tope_versiones" | "tope_total" };

/** Huella completa (sha-256 en hexadecimal) de los bytes del archivo. */
export const huellaDeBytes = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
/** `docId` = «d_» + los primeros 24 hexadecimales de la huella: el mismo contenido siempre da el mismo documento. */
export const docIdDeHuella = (huella: string): string => "d_" + huella.slice(0, 24);

export function decidirVersion(existentes: ReadonlyArray<DocumentoExistente>, nueva: IngestaNueva, topes: { visibles: number; versionesPorNombre: number; total: number } = TOPES_PROYECTO): DecisionVersion {
  // 1. Mismo contenido: no cuesta nada ni choca con ningún tope (nada se agrega).
  const igual = existentes.find((d) => d.docId === nueva.docId);
  if (igual) return { decision: "duplicado", docId: igual.docId, estado: igual.estado };
  // 2. Tope total (cuenta TODO: versiones anteriores y quitados también).
  if (existentes.length >= topes.total) return { decision: "rechazo", motivo: "tope_total" };
  const mismoNombre = existentes.filter((d) => d.nombreClave === nueva.nombreClave);
  if (mismoNombre.length > 0) {
    if (mismoNombre.length >= topes.versionesPorNombre) return { decision: "rechazo", motivo: "tope_versiones" };
    // Una versión nueva reemplaza a la vigente (no suma a las visibles) SALVO que no hubiera ninguna vigente (todas quitadas): entonces vuelve a ser visible.
    const habiaVigente = mismoNombre.some((d) => d.estado === "vigente");
    if (!habiaVigente && visibles(existentes) >= topes.visibles) return { decision: "rechazo", motivo: "tope_visibles" };
    return { decision: "version_nueva", version: Math.max(...mismoNombre.map((d) => d.version)) + 1 };
  }
  if (visibles(existentes) >= topes.visibles) return { decision: "rechazo", motivo: "tope_visibles" };
  return { decision: "nuevo" };
}

const visibles = (existentes: ReadonlyArray<DocumentoExistente>) => existentes.filter((d) => d.estado === "vigente").length;
