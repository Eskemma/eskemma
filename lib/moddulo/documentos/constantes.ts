// lib/moddulo/documentos/constantes.ts
// Documentos del proyecto (1a-0a). TODAS las constantes de la ingesta en un solo lugar. Los números marcados «provisional» los decide Raúl; los
// «derivados» salen de otro número de este archivo (nunca se escriben dos veces).
export const MB = 1024 * 1024;

// ── Capacidad (derivada) ─────────────────────────────────────────────────────────────────────────────────────────
/** Un documento cabe si tiene como máximo este número de páginas (el techo de capacidad por documento). */
export const PAGINAS_MAX = 300;
/** Equivalencia de presupuesto: tokens por página de texto y caracteres por token (estimaciones; se calibran en el corte del chat). */
export const TOKENS_POR_PAGINA = 880;
export const CARACTERES_POR_TOKEN = 3.5;
/** UNA sola constante derivada: 300 × 880 × 3,5 = 924 000 caracteres. La usan el rechazo, el conteo de los extractores y el indicador de presupuesto. */
export const CAPACIDAD_CARACTERES = PAGINAS_MAX * TOKENS_POR_PAGINA * CARACTERES_POR_TOKEN;
/**
 * Holgura del conteo EN CURSO: los extractores abortan cuando lo contado pasa de la capacidad + esta holgura (el recorte final de espacios y saltos
 * puede quitar unos caracteres); el rechazo preciso lo decide SIEMPRE la longitud exacta del texto final contra `CAPACIDAD_CARACTERES`.
 */
export const HOLGURA_CONTEO = 1024;
/** TXT y CSV: más bytes que esto no pueden caber en `CAPACIDAD_CARACTERES` (hasta 4 bytes por carácter): se rechaza ANTES de decodificar. */
export const TEXTO_BYTES_MAX = 4 * CAPACIDAD_CARACTERES;
/** Peso máximo de un archivo (provisional). */
export const BYTES_MAX = 50 * MB;
/** Escaneos (PDF sin texto): páginas máximas hasta el corte de visión (provisional). */
export const ESCANEO_PAGINAS_MAX = 20;
/** Un PDF con menos caracteres que esto se considera escaneo. */
export const UMBRAL_TEXTO_PDF = 120;
/**
 * PROVISIONAL (1a-0b, lo decide Raúl): una página de PDF con menos de este número de caracteres (sin espacios en los extremos) cuenta como
 * «sin texto» y se AVISA (nunca se descarta en silencio). 20 deja pasar una línea corta real y marca una página que solo trae un número,
 * un pie o una imagen. Un cambio aquí cambia cuántas páginas se avisan, nada más.
 */
export const UMBRAL_TEXTO_PAGINA_PDF = 20;
/** Páginas de PDF que se leen por bloque (entre un bloque y otro se revisan el tiempo y la capacidad). */
export const LOTE_PAGINAS_PDF = 25;
/** Tope de largo del nombre de un documento para mostrar (en caracteres). */
export const NOMBRE_MAX = 120;
/**
 * PROVISIONAL (1a-0b, decisión de producto que no está en el plan; la toma Raúl): si la extensión forma parte de la identidad de un documento
 * para las VERSIONES. true = «Informe.pdf» e «Informe.docx» son dos documentos; false = son el mismo y uno reemplaza al otro.
 * ÚNICO lugar donde se cambia.
 */
export const CLAVE_INCLUYE_EXTENSION = true;
/** Presupuesto por envío (tokens de los documentos en uso). Solo avisa: nunca recorta (la persona decide con «usar / no usar»). Provisional. */
export const PRESUPUESTO_TOKENS_ENVIO = 150_000;

// ── ZIP (provisional; calibrado con el spike del 26-12-23) ────────────────────────────────────────────────────────
export const LIM_ZIP = {
  /** Suma de lo descomprimido de todas las entradas. */
  descomprimido: 200 * MB,
  entradas: 5000,
  /** Razón descomprimido/comprimido; solo se evalúa en entradas que descomprimen a más de `razonDesde`. */
  razon: 200,
  razonDesde: 1 * MB,
} as const;
/**
 * Límite DECLARADO por parte XML (document.xml, una hoja): 48 MB. PROTEGE TIEMPO, NO MEMORIA: el spike midió que la memoria de los lectores en
 * streaming no depende del tamaño del XML (180 MB de document.xml: ~110 MB de pico), pero escanear XML sin texto cuesta ~8–10 MB/s en una Mac
 * Intel (150 MB de celdas vacías: 15–18 s). Derivación: el peor caso medido son ~12 bytes de XML por carácter de texto; 924 000 × 12 ≈ 11 MB y con
 * margen ×4 son ~44 MB, que se redondea a 48 MB. La guardia de tiempo (`TIEMPO_EXTRACCION_MAX_MS`) es la segunda red.
 */
export const PARTE_XML_MAX = 48 * MB;
/** Tabla de cadenas compartidas de un XLSX (sí ocupa memoria: una entrada por cadena). */
export const CADENAS_XML_MAX = 32 * MB;
/** Partes auxiliares pequeñas (libro, relaciones, estilos, notas, encabezados…). */
export const PARTE_PEQUENA_MAX = 5 * MB;
/** Un solo token XML (etiqueta, comentario, CDATA) no puede pasar de esto: lo que no se cierra nunca no puede crecer sin tope. */
export const TOKEN_XML_MAX = 1 * MB;
/** Segunda red: una extracción que pasa de este tiempo se aborta como «demasiado grande o complejo» (Vercel puede ser más lento que una Mac). */
export const TIEMPO_EXTRACCION_MAX_MS = 25_000;
/** Un libro de Excel llega hasta la columna XFD (16 384); una referencia más allá es inválida. */
export const COLUMNAS_MAX = 16_384;

// ── Proyecto y subida (los usan 1a-1 y 1a-2; provisional) ─────────────────────────────────────────────────────────────
export const TOPES_PROYECTO = { visibles: 40, versionesPorNombre: 10, total: 120, subidasPendientes: 10 } as const;
export const VIGENCIA_SUBIDA_MS = 30 * 60_000;
/** Subidas pendientes por PERSONA y proyecto (se suma al tope por proyecto de `TOPES_PROYECTO.subidasPendientes`). Decisión de Raúl (1a-1). */
export const SUBIDAS_PENDIENTES_POR_PERSONA = 5;
/**
 * Lease de `registrar` sobre una subida (1a-1; lo usa 1b). 3 min, MAYOR que el `maxDuration` de la ruta (120 s): así una ruta que tarde justo el máximo
 * no permite que otro proceso reclame la misma subida. Se toma el semáforo ANTES de reclamar, de modo que el lease solo cubre trabajo real, no la espera.
 */
export const LEASE_REGISTRO_MS = 3 * 60_000;
/** Barrido oportunista de subidas expiradas dentro de `solicitar-subida`: a lo más estos elementos y este tiempo (no puede alargar ni romper la ruta). */
export const BARRIDO_MAX_ELEMENTOS = 20;
/**
 * INTERRUPTOR ÚNICO del PDF en la ruta `registrar` (1a-1b: APAGADO). Apagado, `registrar` rechaza un PDF con `pdf_apagado` leyendo solo sus primeros bytes, ANTES de
 * descargar hasta 50 MB. Se enciende en 1a-1c, cuando exista la defensa de H-V161 (leer el PDF en un proceso aparte que se mata por tiempo y memoria).
 */
export const PDF_HABILITADO = false;
/** Bytes que se leen del inicio de un objeto (por rango) para reconocer un PDF sin descargarlo. */
export const BYTES_INICIO_OBJETO = 32;
/** Un objeto o una carpeta de `documentos/` sin registro solo se barre si tiene más de esta antigüedad (1 h): da margen a un intento en curso. */
export const HUERFANO_ANTIGUEDAD_MS = 60 * 60_000;
/**
 * Objetos que el barrido de huérfanos pide por listado (UNA página): cubre el máximo de un proyecto (120 documentos × 2 archivos = 240, más las subidas pendientes). Si el
 * listado vuelve «lleno» se declara que pudo quedar cortado (`listadoCortado`).
 */
export const BARRIDO_LISTADO_MAX = 500;
export const BARRIDO_PRESUPUESTO_MS = 2_000;
/** Ingestas simultáneas por instancia; se deriva de la memoria medida (pico individual 457 MB frente a 2 GB de Hobby): ver CLAUDE.md. */
export const INGESTAS_SIMULTANEAS = 1;
export const ESPERA_SEMAFORO_MS = 20_000;
