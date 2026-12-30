// lib/moddulo/documentos/textos.ts
// Textos en español cotidiano de CADA rechazo y aviso de la ingesta de documentos (1a-0b). Puro: se puede importar desde el cliente.
// TODOS PROVISIONALES hasta que Raúl los apruebe. Reglas: sin jerga, sin códigos ni nombres de archivo, y siempre dicen qué puede hacer la persona.
// La prueba `textos.test.ts` exige un texto para CADA código que producen los lectores (rechazos) y para cada código de aviso.
import { FORMATOS_LARGOS } from "./formatos";
import type { AvisoCodigo } from "./tipos";

const DANADO = "El archivo parece estar dañado y no se pudo abrir. Prueba a guardarlo de nuevo desde el programa donde lo creaste y vuelve a subirlo.";
const COMPLEJO = "El archivo es demasiado grande o complejo para leerlo. Prueba a guardarlo de nuevo, o súbelo dividido en partes más pequeñas.";
const NO_ADMITIDO = `Este tipo de archivo no se puede leer. Puedes subir ${FORMATOS_LARGOS}.`;

/** Rechazos: el archivo NO se guardó. */
export const TEXTOS_RECHAZO = {
  vacio: "El archivo está vacío.",
  tope_bytes: "El archivo pesa demasiado (el máximo es de 50 MB). Prueba a dividirlo en partes más pequeñas.",
  formato_no_admitido: NO_ADMITIDO,
  formato_antiguo: "Este es un formato antiguo de Word o Excel (.doc o .xls) que no se puede leer. Ábrelo y guárdalo como .docx o .xlsx, y vuelve a subirlo.",
  formato_xlsb: "Este es un libro de Excel en formato binario (.xlsb) que no se puede leer. Ábrelo en Excel, guárdalo como .xlsx y vuelve a subirlo.",
  protegido: "El archivo está protegido con contraseña. Quítale la protección y vuelve a subirlo.",
  zip64: COMPLEJO,
  zip_ambiguo: DANADO,
  zip_cantidad_falsa: DANADO,
  zip_danado: DANADO,
  zip_demasiadas_entradas: COMPLEJO,
  zip_descomprimido_excede: COMPLEJO,
  zip_directorio_truncado: DANADO,
  zip_local_distinta: DANADO,
  zip_local_invalida: DANADO,
  zip_metodo: DANADO,
  zip_nombres_duplicados: DANADO,
  zip_razon_excede: COMPLEJO,
  zip_superpuesto: DANADO,
  zip_varios_discos: DANADO,
  zip_crc_invalido: DANADO,
  zip_inconsistente: DANADO,
  xml_doctype: "El archivo contiene instrucciones que no se admiten por seguridad. Guárdalo de nuevo desde el programa donde lo creaste y vuelve a subirlo.",
  xml_token_excede: COMPLEJO,
  xml_no_admitido: DANADO,
  parte_xml_excede: COMPLEJO,
  tiempo_excedido: "Leer el archivo tomó demasiado tiempo. Prueba a dividirlo en partes más pequeñas.",
  tope_caracteres: "El documento es demasiado largo (el máximo es de unas 300 páginas de texto). Súbelo dividido en partes, por ejemplo por capítulos.",
  sin_texto: "No se encontró texto en el archivo.",
  escaneo_largo: "Este PDF parece un escaneo (son imágenes de páginas, sin texto) y tiene más de 20 páginas, así que todavía no se puede leer. Sube una versión con texto o divídelo en partes de hasta 20 páginas.",
  pdf_excede_limites: "No pudimos leer este PDF: es demasiado pesado o complejo para procesarlo con seguridad. Prueba a guardarlo de nuevo desde su programa original, exportarlo como PDF optimizado o dividirlo en partes más pequeñas.",
  pdf_pausado: "Por ahora no se pueden subir más PDF desde tu cuenta: varios de los últimos no se pudieron procesar. Vuelve a intentarlo más tarde o sube el documento en Word, Excel o texto.", // aprobado por Raúl (26-12-30, B3b)
  // Respuesta (410), NO motivo guardado: la subida ya había quedado rechazada por `pdf_pausado` y la pausa ya terminó. PROVISIONAL (aprobado por Raúl, 26-12-27).
  pdf_pausa_terminada: "Ya puedes volver a intentarlo. Sube el archivo otra vez.",
  pdf_danado: "El archivo no es un PDF válido o está dañado. Guárdalo de nuevo como PDF desde el programa donde lo creaste y vuelve a subirlo.",
  ocupado: "Estamos leyendo otros documentos en este momento. Inténtalo de nuevo en un momento.",
  error_interno: "No pudimos leer el archivo por un problema de nuestra parte. Inténtalo de nuevo en unos minutos.",
  subidas_pendientes: "Este proyecto ya tiene demasiadas subidas en curso. Espera a que terminen o venzan (tardan 30 minutos) e inténtalo de nuevo.",
  subidas_pendientes_persona: "Ya tienes varias subidas en curso en este proyecto. Espera a que terminen o venzan (tardan 30 minutos) e inténtalo de nuevo.",
  solicitud_invalida: "No se pudo entender la solicitud. Vuelve a intentarlo.",
  pdf_apagado: "Por ahora los PDF no se pueden subir como documentos del proyecto. Sube el documento en Word, Excel o texto.",
  subida_expirada: "La subida venció (dura 30 minutos). Vuelve a subir el archivo.",
  subida_en_curso: "Este archivo ya se está procesando. Espera un momento.",
  archivo_distinto: "El archivo subido no coincide con lo que se anunció. Vuelve a subirlo.",
  archivo_no_subido: "Todavía no se encontró el archivo subido. Espera a que termine de subir e inténtalo de nuevo.",
  tope_visibles: "Ya tienes el máximo de documentos en este proyecto (40). Quita alguno que ya no necesites para poder subir otro.",
  tope_versiones: "Este documento ya tiene el máximo de versiones (10). Quita alguna que ya no necesites para poder subir otra.",
  tope_total: "Este proyecto llegó al máximo de documentos guardados (120, contando versiones anteriores y quitados). Para subir otro, el dueño del proyecto tiene que eliminar definitivamente alguno de los quitados.",
} as const;
export type MotivoRechazo = keyof typeof TEXTOS_RECHAZO;

const FIJOS_AVISO: Record<Exclude<AvisoCodigo, "hojas_ocultas" | "paginas_sin_texto">, string> = {
  notas_al_pie: "Este documento tiene notas al pie que no se leyeron.",
  notas_al_final: "Este documento tiene notas al final que no se leyeron.",
  encabezados_pies: "Este documento tiene encabezados o pies de página que no se leyeron.",
  comentarios: "Este documento tiene comentarios que no se leyeron.",
  graficos_diagramas: "Este documento tiene gráficos o diagramas cuyo texto no se leyó.",
  cuadros_de_texto: "Este documento tiene cuadros de texto que no se leyeron.",
};

/** ¿Es un código de aviso que esta fuente conoce? (Lo usa la lista para no mostrar nunca un código ajeno ni un texto guardado.) */
export const esCodigoAviso = (x: unknown): x is AvisoCodigo => typeof x === "string" && (x === "hojas_ocultas" || x === "paginas_sin_texto" || Object.prototype.hasOwnProperty.call(FIJOS_AVISO, x));

/** Texto de un aviso (algo del documento que NO se leyó). `cantidad` solo importa en los que cuentan cosas. */
export function textoAviso(codigo: AvisoCodigo, cantidad?: number): string {
  if (codigo === "hojas_ocultas") {
    const n = cantidad ?? 1;
    return n === 1 ? "Una hoja oculta no se leyó." : `${n} hojas ocultas no se leyeron.`;
  }
  if (codigo === "paginas_sin_texto") {
    const n = cantidad ?? 1;
    return n === 1
      ? "Una página no tiene texto que se pueda leer (puede ser una imagen o un escaneo), así que no se incluyó."
      : `${n} páginas no tienen texto que se pueda leer (pueden ser imágenes o escaneos), así que no se incluyeron.`;
  }
  return FIJOS_AVISO[codigo];
}

/** Lo que se dice de un documento que se guardó pero todavía no se puede usar. */
export const TEXTO_ESCANEO_PENDIENTE =
  "Este PDF parece un escaneo (son imágenes de páginas, sin texto). Se guardó, pero todavía no se puede leer: por ahora no se usa en el análisis.";

/** Texto de un rechazo por su código. Un código que no conocemos NUNCA se muestra tal cual: se usa el texto genérico. */
export function textoRechazo(motivo: string): string {
  return Object.prototype.hasOwnProperty.call(TEXTOS_RECHAZO, motivo) ? TEXTOS_RECHAZO[motivo as MotivoRechazo] : TEXTOS_RECHAZO.error_interno;
}
