// lib/moddulo/documentos/pdf/configNucleo.ts
// La ÚNICA traducción de las constantes de la ingesta a la configuración que recibe el núcleo de lectura de PDF (en proceso o en el hijo). El hijo no tiene números propios.
import { BYTES_MAX, CAPACIDAD_CARACTERES, ESCANEO_PAGINAS_MAX, HOLGURA_CONTEO, LOTE_PAGINAS_PDF, UMBRAL_TEXTO_PAGINA_PDF, UMBRAL_TEXTO_PDF } from "../constantes";
import type { ConfigNucleoPdf } from "./protocoloPdf.mjs";

export function configNucleoPdf(sobre: Partial<ConfigNucleoPdf> = {}): ConfigNucleoPdf {
  return {
    capacidad: CAPACIDAD_CARACTERES,
    holgura: HOLGURA_CONTEO,
    lote: LOTE_PAGINAS_PDF,
    umbralTexto: UMBRAL_TEXTO_PDF,
    umbralPagina: UMBRAL_TEXTO_PAGINA_PDF,
    escaneoMax: ESCANEO_PAGINAS_MAX,
    bytesMax: BYTES_MAX,
    ...sobre,
  };
}
