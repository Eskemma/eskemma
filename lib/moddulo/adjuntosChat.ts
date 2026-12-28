// lib/moddulo/adjuntosChat.ts
// Corte de adjuntos (chat de Moddulo, F1/F2/F3) — PURE (cliente y servidor). Adjuntar un archivo para que el modelo lo lea ES una
// autorización de gasto, igual que enviar un mensaje: el control lo declara ANTES de subir, el servidor exige la autorización
// (mismo patrón y mismo 409 que «Nuevo análisis»: `autorizacionIA.ts`, con `motivo: "adjuntos"`) y hay topes que RECHAZAN, nunca
// recortan en silencio. Textos PROVISIONALES hasta que Raúl los apruebe.

/** Topes por mensaje. Un solo objeto: moverlos es cambiar un número. */
export const LIMITES_ADJUNTOS = {
  maxArchivos: 3,
  maxBytesArchivo: 10 * 1024 * 1024,
  /** PDF sin capa de texto (se analiza por imagen): páginas máximas. */
  maxPaginasVision: 20,
  /** Texto extraído por archivo y entre todos los archivos de UN mensaje. */
  maxCaracteresArchivo: 30_000,
  maxCaracteresTotal: 60_000,
} as const;

/** `motivo` del 409 `requiere_autorizacion_ia` cuando falta la autorización de los adjuntos. */
export const MOTIVO_ADJUNTOS = "adjuntos";

export interface MarcaAdjunto {
  nombre: string;
  tipo: string;
}

const NOMBRE_MAX = 120;
const TIPO_MAX = 100;
const fmt = (n: number) => n.toLocaleString("es-MX");
const mb = (bytes: number) => (bytes / (1024 * 1024)).toLocaleString("es-MX", { maximumFractionDigits: 1 });

// ── Topes al ELEGIR el archivo (pantalla) ────────────────────────────────────────────────────────────────────────────────

export interface ArchivoElegido {
  name: string;
  size: number;
}

/** Decide qué archivos recién elegidos se aceptan (número y tamaño) y dice por qué se rechaza el resto. Nada se sube todavía. */
export function validarArchivosElegidos<T extends ArchivoElegido>(
  pendientes: ArchivoElegido[],
  nuevos: T[]
): { aceptados: T[]; avisos: string[] } {
  const aceptados: T[] = [];
  const avisos: string[] = [];
  let cupo = LIMITES_ADJUNTOS.maxArchivos - pendientes.length;
  for (const f of nuevos) {
    if (f.size > LIMITES_ADJUNTOS.maxBytesArchivo) {
      avisos.push(`«${f.name}» pesa ${mb(f.size)} MB y el máximo es ${mb(LIMITES_ADJUNTOS.maxBytesArchivo)} MB por archivo. No se adjuntó.`);
    } else if (cupo <= 0) {
      avisos.push(`Solo puedes adjuntar hasta ${LIMITES_ADJUNTOS.maxArchivos} archivos por mensaje. «${f.name}» no se adjuntó.`);
    } else {
      aceptados.push(f);
      cupo--;
    }
  }
  return { aceptados, avisos };
}

// ── Aviso de autorización (antes de subir) ──────────────────────────────────────────────────────────────────────────────

export interface ArchivoPendiente {
  name: string;
  type: string;
}
const esImagen = (f: ArchivoPendiente) => /^image\//.test(f.type) || /\.(png|jpe?g)$/i.test(f.name);
const esPdf = (f: ArchivoPendiente) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

/** Texto del aviso junto a los archivos pendientes. Incluye lo que Moddulo recuerda después (solo que adjuntaste el archivo). */
export function textoAvisoAdjuntos(archivos: ArchivoPendiente[]): string {
  const n = archivos.length;
  const partes = [
    `Al enviar, Moddulo leerá ${n === 1 ? "el archivo" : `los ${n} archivos`} con inteligencia artificial y usará su contenido para responderte. Esto tiene un costo, normalmente de unos centavos de dólar por mensaje.`,
  ];
  if (archivos.some(esImagen)) {
    partes.push("Las imágenes se analizan una por una y cuestan más (hasta unos 2 centavos de dólar cada una).");
  }
  if (archivos.some(esPdf)) {
    partes.push("Si un PDF está escaneado (sin texto), se analiza por imagen, página por página, y puede costar hasta 12 centavos de dólar por cada 10 páginas.");
  }
  partes.push(
    "Moddulo usa el contenido solo para responder este mensaje: en los siguientes recordará que adjuntaste el archivo, pero no lo que decía. Si lo necesitas de nuevo, vuelve a adjuntarlo."
  );
  partes.push(`Máximo ${LIMITES_ADJUNTOS.maxArchivos} archivos de ${mb(LIMITES_ADJUNTOS.maxBytesArchivo)} MB cada uno. Si no quieres que se lean, quítalos antes de enviar.`);
  return partes.join(" ");
}

export const ETIQUETA_ENVIAR_CON_ARCHIVOS = "Enviar y analizar archivos";

export const MENSAJE_REQUIERE_AUTORIZACION_ADJUNTOS =
  "Para leer los archivos adjuntos necesito tu autorización. No se leyó ni se envió nada al modelo; recarga la página y vuelve a enviar.";

// ── Rechazos del servidor (todos ANTES de llamar al modelo) ─────────────────────────────────────────────────────────────

export const CODIGO_ADJUNTOS_DEMASIADOS = "adjuntos_demasiados";
export const CODIGO_ADJUNTO_GRANDE = "adjunto_demasiado_grande";
export const CODIGO_ADJUNTO_PAGINAS = "adjunto_demasiadas_paginas";
export const CODIGO_ADJUNTO_ILEGIBLE = "adjunto_no_legible";
export const CODIGO_ADJUNTOS_TEXTO = "adjuntos_texto_excedido";

// ── PDF del chat por la lectura AISLADA (1a-1c-3b) ───────────────────────────────────────────────────────────────────────────────
// Los textos «ocupado», «demasiados PDF pesados» y «problema de nuestra parte» los aprobó Raúl (26-12-27); los demás son PROVISIONALES. Ninguno afirma algo que el servidor no hizo: un rechazo
// ocurre ANTES de llamar al modelo, no consume autorización y no escribe en el historial del chat.
export const CODIGO_PDF_OCUPADO = "pdf_ocupado";
export const CODIGO_PDF_DEMASIADOS_PESADOS = "pdf_demasiados_pesados";
export const CODIGO_PDF_PROBLEMA_NUESTRO = "pdf_problema_nuestro";
export const CODIGO_PDF_PROTEGIDO = "pdf_protegido";
export const CODIGO_PDF_DANADO = "pdf_danado";
export const CODIGO_PDF_PESADO = "pdf_excede_limites";
export const CODIGO_PDF_TEXTO_LARGO = "pdf_texto_demasiado_largo";
export const CODIGO_PDF_ESCANEO_LARGO = "pdf_escaneo_largo";
export const textoPdfOcupado = () => "Estamos leyendo otros documentos en este momento y no alcanzamos a leer el tuyo. Vuelve a enviar tu mensaje en unos segundos.";
export const textoPdfDemasiadosPesados = () => "Tu mensaje trae demasiados PDF pesados. Envíalos en mensajes separados.";
export const textoPdfProblemaNuestro = () => "Hubo un problema de nuestra parte. Inténtalo en unos minutos.";
export const textoPdfProtegido = (nombre: string) => `«${nombre}» está protegido con contraseña, así que no se puede leer. Quítale la contraseña y vuelve a adjuntarlo.`;
export const textoPdfDanado = (nombre: string) => `«${nombre}» no es un PDF válido o está dañado. Guárdalo de nuevo como PDF y vuelve a adjuntarlo.`;
export const textoPdfPesado = (nombre: string) => `«${nombre}» es demasiado pesado o complejo para leerlo con seguridad. Prueba a guardarlo de nuevo desde su programa original o adjunta una versión más ligera.`;
export const textoPdfTextoLargo = (nombre: string) => `El texto de «${nombre}» es demasiado largo para leerlo. Divide el archivo en partes (por ejemplo, por capítulos) y adjunta una por mensaje.`;
export const textoPdfEscaneoLargo = (nombre: string) => `«${nombre}» es un escaneo de más de ${LIMITES_ADJUNTOS.maxPaginasVision} páginas, así que no se puede leer. Divídelo en partes de hasta ${LIMITES_ADJUNTOS.maxPaginasVision} páginas.`;

export const textoAdjuntosDemasiados = (n: number) =>
  `Puedes adjuntar hasta ${LIMITES_ADJUNTOS.maxArchivos} archivos por mensaje; este traía ${n}. No se leyó ni se envió nada al modelo.`;
export const textoAdjuntoGrande = (nombre: string, bytes: number) =>
  `«${nombre}» pesa ${mb(bytes)} MB y el máximo es ${mb(LIMITES_ADJUNTOS.maxBytesArchivo)} MB por archivo. No se envió nada al modelo.`;
export const textoAdjuntoPaginas = (nombre: string, paginas: number) =>
  `«${nombre}» no tiene texto, así que se analizaría por imagen, pero tiene ${paginas} páginas y el máximo para ese análisis es ${LIMITES_ADJUNTOS.maxPaginasVision}. Divídelo en partes de hasta ${LIMITES_ADJUNTOS.maxPaginasVision} páginas y adjunta una por mensaje. No se envió nada al modelo.`;
export const textoAdjuntoIlegible = (nombre: string) =>
  `No se pudo leer «${nombre}» para contar sus páginas. Revisa que el PDF no esté dañado. No se envió nada al modelo.`;
export const textoAdjuntoTextoExcedido = (nombre: string, caracteres: number) =>
  `El texto de «${nombre}» tiene ${fmt(caracteres)} caracteres y el máximo es ${fmt(LIMITES_ADJUNTOS.maxCaracteresArchivo)} por archivo. Divide el archivo en partes (por ejemplo, por capítulos o por páginas) y adjunta una parte por mensaje. No se envió nada al modelo.`;
/** Lo que como máximo puede devolver la visión de un archivo (cota por `max_tokens` × ~4 caracteres): PDF 2 048 tokens, imagen 1 024. */
export const RESERVA_CARACTERES_VISION = { pdf: 8_192, imagen: 4_096 } as const;
export const reservaDeVision = (mimeType: string): number => (mimeType === "application/pdf" ? RESERVA_CARACTERES_VISION.pdf : RESERVA_CARACTERES_VISION.imagen);
export const textoAdjuntosTextoTotalConVision = (leido: number, reservado: number) =>
  `Los archivos de texto ya suman ${fmt(leido)} caracteres y las imágenes o los PDF escaneados necesitan reservar hasta ${fmt(reservado)} más, y el máximo por mensaje es ${fmt(LIMITES_ADJUNTOS.maxCaracteresTotal)}. Adjunta menos archivos por mensaje, o divide los más largos en partes. No se envió nada al modelo.`;
export const textoAdjuntosTextoTotal = (caracteres: number) =>
  `Entre todos los archivos suman ${fmt(caracteres)} caracteres de texto y el máximo por mensaje es ${fmt(LIMITES_ADJUNTOS.maxCaracteresTotal)}. Adjunta menos archivos por mensaje, o divide los más largos en partes. No se envió nada al modelo.`;

/** Primer tope de TEXTO que se excede (por archivo y luego el total), o null. Los textos de error de extracción no cuentan. */
export function evaluarTopesTexto(
  archivos: { nombre: string; texto: string; valido: boolean }[]
): { codigo: string; mensaje: string } | null {
  let total = 0;
  for (const a of archivos) {
    if (!a.valido) continue;
    if (a.texto.length > LIMITES_ADJUNTOS.maxCaracteresArchivo) {
      return { codigo: CODIGO_ADJUNTOS_TEXTO, mensaje: textoAdjuntoTextoExcedido(a.nombre, a.texto.length) };
    }
    total += a.texto.length;
  }
  if (total > LIMITES_ADJUNTOS.maxCaracteresTotal) {
    return { codigo: CODIGO_ADJUNTOS_TEXTO, mensaje: textoAdjuntosTextoTotal(total) };
  }
  return null;
}

// ── Marca de adjunto en el historial (nombre y tipo; NUNCA contenido, ruta ni URL) ──────────────────────────────────────

/** Marcas que se guardan con el mensaje del usuario. Se arman en el servidor a partir de los adjuntos ya validados. */
export function marcasDeAdjuntos(adjuntos: { nombre?: unknown; tipo?: unknown }[]): MarcaAdjunto[] {
  return adjuntos.slice(0, LIMITES_ADJUNTOS.maxArchivos).map((a) => ({
    nombre: String(typeof a.nombre === "string" ? a.nombre : "archivo").slice(0, NOMBRE_MAX),
    tipo: String(typeof a.tipo === "string" ? a.tipo : "").slice(0, TIPO_MAX),
  }));
}

/** Lo que lee una marca guardada, o [] si no es una lista de marcas bien formadas (los mal formados se omiten). */
export function leerMarcasAdjuntos(valor: unknown): MarcaAdjunto[] {
  if (!Array.isArray(valor)) return [];
  const salida: MarcaAdjunto[] = [];
  for (const m of valor) {
    if (m === null || typeof m !== "object") continue;
    const { nombre, tipo } = m as Record<string, unknown>;
    if (typeof nombre !== "string" || nombre.length === 0) continue;
    salida.push({ nombre: nombre.slice(0, NOMBRE_MAX), tipo: typeof tipo === "string" ? tipo.slice(0, TIPO_MAX) : "" });
  }
  return salida.slice(0, LIMITES_ADJUNTOS.maxArchivos);
}

/** Líneas «📎 nombre» (las mismas que se ven en vivo al enviar). */
export const lineasAdjuntos = (marcas: MarcaAdjunto[]): string[] => marcas.map((m) => `📎 ${m.nombre}`);

/** Lo que el modelo ve de un mensaje con archivos en los turnos SIGUIENTES: que existieron, no su contenido. */
export const notaAdjuntoParaModelo = (marcas: MarcaAdjunto[]): string => `[Adjuntó: ${marcas.map((m) => m.nombre).join(", ")}]`;
