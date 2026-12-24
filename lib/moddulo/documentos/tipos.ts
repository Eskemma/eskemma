// lib/moddulo/documentos/tipos.ts
// Tipos compartidos de la ingesta de documentos (1a-0a). Puro.
export type Tipo = "pdf" | "docx" | "xlsx" | "texto";

/** Rechazo con un código fijo (nunca un mensaje del proveedor ni del contenido). El texto en español lo asigna otra capa. */
export interface Rechazo {
  ok: false;
  motivo: string;
}

/** Algo del documento que NO se leyó y que la persona debe saber (nunca un descarte en silencio). `texto` ya viene en español, sin jerga. */
export interface Aviso {
  codigo: AvisoCodigo;
  texto: string;
  cantidad?: number;
}
export type AvisoCodigo =
  | "notas_al_pie"
  | "notas_al_final"
  | "encabezados_pies"
  | "comentarios"
  | "graficos_diagramas"
  | "cuadros_de_texto"
  | "hojas_ocultas"
  | "paginas_sin_texto";

export type ResultadoExtraccion = { ok: true; texto: string; avisos: Aviso[] } | Rechazo;

/** Estado con el que queda un documento ingerido: «listo» (con texto) o «escaneo_pendiente» (se guarda sin texto hasta el corte de visión). */
export type EstadoIngesta = "listo" | "escaneo_pendiente";
