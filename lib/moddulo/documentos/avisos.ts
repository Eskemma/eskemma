// lib/moddulo/documentos/avisos.ts
// Construye los avisos de «esto no se leyó». Los TEXTOS viven en `textos.ts` (una sola fuente, PROVISIONALES hasta que Raúl los apruebe). Puro.
import { textoAviso } from "./textos";
import type { Aviso, AvisoCodigo } from "./tipos";

export function aviso(codigo: AvisoCodigo, cantidad?: number): Aviso {
  if (codigo === "hojas_ocultas" || codigo === "paginas_sin_texto") {
    const n = cantidad ?? 1;
    return { codigo, cantidad: n, texto: textoAviso(codigo, n) };
  }
  return { codigo, texto: textoAviso(codigo) };
}
