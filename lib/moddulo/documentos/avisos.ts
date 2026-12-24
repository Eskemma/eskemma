// lib/moddulo/documentos/avisos.ts
// Textos de los avisos de «esto no se leyó» (español cotidiano, sin jerga). PROVISIONALES hasta que Raúl los apruebe. Puro.
import type { Aviso, AvisoCodigo } from "./tipos";

const FIJOS: Record<Exclude<AvisoCodigo, "hojas_ocultas">, string> = {
  notas_al_pie: "Este documento tiene notas al pie que no se leyeron.",
  notas_al_final: "Este documento tiene notas al final que no se leyeron.",
  encabezados_pies: "Este documento tiene encabezados o pies de página que no se leyeron.",
  comentarios: "Este documento tiene comentarios que no se leyeron.",
  graficos_diagramas: "Este documento tiene gráficos o diagramas cuyo texto no se leyó.",
  cuadros_de_texto: "Este documento tiene cuadros de texto que no se leyeron.",
};

export function aviso(codigo: AvisoCodigo, cantidad?: number): Aviso {
  if (codigo === "hojas_ocultas") {
    const n = cantidad ?? 1;
    return { codigo, cantidad: n, texto: n === 1 ? "Una hoja oculta no se leyó." : `${n} hojas ocultas no se leyeron.` };
  }
  return { codigo, texto: FIJOS[codigo] };
}
