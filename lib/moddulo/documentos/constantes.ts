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
/** Extensiones que la pantalla ofrece al elegir archivos (docs-1b-B). Solo una AYUDA del selector: el servidor decide por el CONTENIDO, nunca por la extensión. */
export const EXTENSIONES_ADMITIDAS = [".pdf", ".docx", ".xlsx", ".txt", ".csv"] as const;
export const ACCEPT_DOCUMENTOS = EXTENSIONES_ADMITIDAS.join(",");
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
 * INTERRUPTOR ÚNICO del PDF en la ruta `registrar`. ENCENDIDO desde 1a-1c-4 (26-12-28): un PDF se reconoce por sus primeros bytes (rango, ANTES de descargar hasta 50 MB), pasa por
 * el freno por persona y se lee SOLO con la lectura aislada (`leerPdfAislado`: proceso aparte vigilado por tiempo y memoria; nunca en proceso). Apagado, `registrar` rechazaría un
 * PDF con `pdf_apagado` sin descargarlo; ese camino sigue en el código (y en las pruebas) como interruptor de emergencia, y `pdf_apagado` sigue siendo un motivo válido en
 * `textos.ts` porque puede haber subidas ya rechazadas con él.
 */
export const PDF_HABILITADO = true;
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

// ── Defensa de PDF: proceso hijo (1a-1c-1; H-V161) ─────────────────────────────────────────────────────────────────
// TODO PROVISIONAL: son el PUNTO DE PARTIDA aprobado por Raúl; los fija el spike S (medición local con archivos sintéticos) y los confirma V (Vercel).
// Cifras de las que salen (CLAUDE.md, H-V161; medidas EN PROCESO bajo tsx): base de la librería ~520–560 MB; bomba Flate 1 000:1 → 50 MB: 7,6 s y 739 MB; 200 MB: 24,9 s y 1 058 MB;
// 600 MB: 73 s y 2 640 MB. Vercel Hobby: 2 GB y 300 s. MEDIDO el 26-12-25 con el HIJO real (node plano, Mac Intel, Node 22, `/usr/bin/time -l`): un PDF normal pico ~87 MB;
// 60 MB de operadores gráficos sintéticos, 7,4 s y ~221 MB. O sea que la base del hijo SOLO es mucho menor que la medida dentro de tsx; el spike S mide los peores casos legítimos.
/** Tiempo MÁXIMO de lectura del documento dentro del hijo (sin contar el arranque). Muy por debajo de los ~20 s y de la bomba de 200 MB (24,9 s). */
export const PDF_HIJO_TIEMPO_MAX_MS = 12_000;
/** Tiempo máximo para que el hijo cargue la librería y diga «listo». Pasarse es un problema de infraestructura, no del archivo. */
export const PDF_HIJO_ARRANQUE_MAX_MS = 8_000;
/**
 * Memoria residente MÁXIMA del hijo (MB). Es un MÁXIMO, no un valor único: el tope EFECTIVO se calcula al lanzar (`resolverTopeMemoriaMb`) como
 * min(este máximo, límite de memoria de la función − memoria actual del padre − `PDF_HIJO_MARGEN_MB`). Deja más de 1 GB al resto de la instancia de 2 GB y corta una bomba
 * mucho antes de los 2 640 MB; con el hijo en ~90–220 MB observados es un tope holgado, que S puede bajar.
 */
export const PDF_HIJO_RSS_MAX_MB = 900;
/**
 * Por debajo de este tope efectivo NO se lanza el hijo: un tope menor mataría PDF legítimos (y los contaría contra la persona). 400 = unas 4 veces la base medida del hijo (~87–111 MB)
 * y ~2 veces el pico visto con un PDF pesado (~221 MB). PROVISIONAL: S mide el peor caso legítimo realista.
 */
export const PDF_HIJO_RSS_PISO_MB = 400;
/** Margen que se reserva al resto de la instancia al calcular el tope efectivo. */
export const PDF_HIJO_MARGEN_MB = 150;
/** Cada cuánto el padre mide la memoria del hijo. A los ~36 MB/s medidos en la bomba, 100 ms son ~4 MB de crecimiento entre dos sondeos. */
export const PDF_HIJO_SONDEO_MS = 100;
/** Tope de heap de V8 del hijo (segunda red: solo cubre el heap, no los ArrayBuffers). */
export const PDF_HIJO_HEAP_MB = 512;
/**
 * Salida máxima del hijo (bytes), DERIVADA: el texto cabe en `CAPACIDAD_CARACTERES` y un carácter se escapa en JSON como mucho a 6 bytes (`\uXXXX`);
 * más 64 KB para el resto del mensaje. Un hijo que escriba más se mata (causa `salida`).
 */
export const PDF_HIJO_SALIDA_MAX_BYTES = Math.ceil(CAPACIDAD_CARACTERES * 6) + 64 * 1024;
/** Lo que se conserva del stderr del hijo: la MITAD del principio y la MITAD del final (2 KB + 2 KB). Solo para reconocer «sin memoria» de V8, cuya frase puede quedar al principio de un rastro largo; nunca se registra el contenido. */
export const PDF_HIJO_STDERR_MAX_BYTES = 4 * 1024;
/** Veces que se repite UNA lectura cuya muerte no se debe a nuestro vigilante (señal ajena, código ≠ 0 sin respuesta): 1 reintento con un hijo nuevo. */
export const PDF_HIJO_REINTENTOS_OTRO = 1;
/** Sondeos seguidos sin poder medir la memoria del hijo antes de matarlo y tratarlo como infraestructura (se falla CERRADO, nunca a ciegas). */
export const PDF_HIJO_FALLOS_MEDICION_MAX = 3;
/** Espera máxima a que el proceso muera tras matarlo (o tras su respuesta) antes de seguir. */
export const PDF_HIJO_ESPERA_CIERRE_MS = 2_000;
/** Ruta (desde la raíz del proyecto) del script del hijo. */
export const PDF_HIJO_SCRIPT = "lib/moddulo/documentos/pdf/hijoPdf.mjs";
/**
 * Modelo de permisos de Node para el hijo (sin red, sin procesos, solo lectura de lo necesario). APAGADO: medido el 26-12-25 en Node 22.16, con el modelo activo
 * pdf.js no arranca porque su dependencia opcional nativa (`@napi-rs/canvas`) no puede cargarse (`DOMMatrix is not defined`), y la bandera que lo permite
 * (`--allow-addons`) debilita justo lo que se quiere. Lo reevalúa el spike S. La bandera depende de la versión de Node (`entornoHijo.ts`).
 */
export const PDF_HIJO_USAR_PERMISOS = false;

// ── freno por persona (1a-1c-2; H-V170) ──────────────────────────────────────────────────────────────────────────────────────────────
// Cada PDF que agota el tiempo, la memoria o la salida del hijo cuesta hasta ~12 s de CPU y ~1 GB. Para que una persona no pueda encadenarlos, las últimas marcas de tiempo de ESOS
// rechazos (solo `tiempo`, `memoria` y `salida`: nunca `otro`) se guardan en `documentosFreno/{uid}` y, con `FRENO_PDF_GOLPES` dentro de `FRENO_PDF_VENTANA_MS`, esa persona no puede
// subir ni leer PDF hasta que el más viejo salga de la ventana. PROVISIONAL: en el spike S (7 PDF legítimos) ninguno se acercó al límite (≤ 969 ms y ≤ 241 MB frente a 12 s y 900 MB).
export const FRENO_PDF_GOLPES = 3;
export const FRENO_PDF_VENTANA_MS = 24 * 60 * 60_000;
