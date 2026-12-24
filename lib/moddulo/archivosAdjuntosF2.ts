// lib/moddulo/archivosAdjuntosF2.ts
// H-V154. `phases.exploracion.archivosAdjuntos` guarda un extracto (4 000 caracteres) de cada archivo que se adjunta en el chat de F2; lo
// leen la vía Express (`generate-m1-express`), `import-moddulo-attachments` de PESTEL y el respaldo del guard de grounding del chat.
// Antes, cada envío con archivos agregaba sus entradas con `arrayUnion` ANTES de llamar al modelo y cada entrada traía `url` y `cargadoEn`
// distintos, así que un reintento (o un reenvío del mismo archivo) dejaba el archivo REPETIDO y esos consumidores recibían el duplicado.
// Ahora cada entrada nueva lleva una `huella` (sha-256 del extracto ya recortado) y solo se agrega lo que no está.
// SOLO SERVIDOR (node:crypto).
import { createHash } from "node:crypto";
import { nombreClave } from "@/lib/moddulo/documentos/nombres";
import { isExtractionError } from "@/lib/moddulo/extractionError";

/** Recorte del texto extraído que se guarda por archivo. La huella se calcula SIEMPRE sobre este mismo recorte. */
export const RECORTE_EXTRACTO_F2 = 4000;

export interface EntradaAdjuntoF2 {
  nombre: string;
  url: string;
  tipo: string;
  cargadoEn: string;
  textoExtraido?: string;
  /** Presente en las entradas nuevas; las anteriores a H-V154 no la tienen y se comparan calculándola de su `textoExtraido`. */
  huella?: string;
}

export const recortarExtracto = (texto: string): string => texto.substring(0, RECORTE_EXTRACTO_F2);

/** Prefijo de la huella de un archivo que NO se pudo leer (H-V157): el contenido no existe, así que la identidad es el nombre. */
export const PREFIJO_HUELLA_FALLO = "fallo|";

/**
 * Huella del extracto. Un extracto vacío o de solo espacios NO tiene huella (`null`): varios archivos sin texto no son «el mismo»
 * archivo, así que nunca se deduplican (límite declarado: ahí el duplicado persiste).
 * H-V157: un TEXTO DE FALLO («[Error procesando archivo]», «[No se pudo acceder a …]»…) no es contenido del archivo: varios archivos ilegibles
 * distintos comparten ese texto y se descartaban como «duplicados». Con `nombre`, su huella es el prefijo de fallo + el nombre normalizado
 * (con extensión, sin importar la constante provisional de versiones), así dos archivos ilegibles DISTINTOS no se confunden y el MISMO reintentado sí.
 */
export function huellaDeExtracto(extracto: string, nombre?: string): string | null {
  if (extracto.trim() === "") return null;
  if (nombre !== undefined && isExtractionError(extracto)) {
    return createHash("sha256").update(PREFIJO_HUELLA_FALLO + nombreClave(nombre, true), "utf8").digest("hex");
  }
  return createHash("sha256").update(extracto, "utf8").digest("hex");
}

/** Huella de una entrada ya guardada: la suya o, si es anterior a H-V154, la de su `textoExtraido` (que ya era el mismo recorte). */
function huellaDeEntrada(e: Pick<EntradaAdjuntoF2, "huella" | "textoExtraido"> & { nombre?: string }): string | null {
  if (typeof e.huella === "string" && e.huella !== "") return e.huella;
  return typeof e.textoExtraido === "string" ? huellaDeExtracto(e.textoExtraido, e.nombre) : null;
}

/** Arma las entradas candidatas de un envío: extracto recortado y su huella (la clave se omite si no hay texto; Firestore rechaza `undefined`). */
export function construirEntradasAdjuntosF2(
  adjuntos: ReadonlyArray<{ nombre: string; url: string; tipo: string }>,
  textos: ReadonlyArray<string>,
  ahoraIso: string
): EntradaAdjuntoF2[] {
  return adjuntos.map((a, i) => {
    const extracto = recortarExtracto(textos[i] ?? "");
    const huella = huellaDeExtracto(extracto, a.nombre);
    return {
      nombre: a.nombre,
      url: a.url,
      tipo: a.tipo,
      cargadoEn: ahoraIso,
      textoExtraido: extracto,
      ...(huella ? { huella } : {}),
    };
  });
}

/**
 * De las candidatas, solo las que NO están ya (por huella) en `existentes`, y sin repetirse entre ellas (el mismo archivo dos veces en
 * un mismo mensaje). Las candidatas sin huella (sin texto) se agregan siempre.
 */
export function entradasNuevasAdjuntosF2(
  existentes: ReadonlyArray<Pick<EntradaAdjuntoF2, "huella" | "textoExtraido"> & { nombre?: string }>,
  candidatas: ReadonlyArray<EntradaAdjuntoF2>
): EntradaAdjuntoF2[] {
  const vistas = new Set<string>();
  for (const e of existentes) {
    const h = huellaDeEntrada(e);
    if (h) vistas.add(h);
  }
  const nuevas: EntradaAdjuntoF2[] = [];
  for (const c of candidatas) {
    const h = huellaDeEntrada(c);
    if (h) {
      if (vistas.has(h)) continue;
      vistas.add(h);
    }
    nuevas.push(c);
  }
  return nuevas;
}
