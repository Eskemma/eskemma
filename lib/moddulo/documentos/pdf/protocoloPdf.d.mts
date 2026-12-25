export declare const SALTO_DE_LINEA: number;
export declare const MENSAJE: Readonly<{ LISTO: "listo"; NO_DISPONIBLE: "no_disponible"; RESULTADO: "resultado"; FALLO: "fallo" }>;
export declare const FALLOS_HIJO: Readonly<{ MEMORIA: "memoria" }>;
export declare const CAUSAS_MUERTE: readonly ["tiempo", "memoria", "salida", "otro"];
export declare const MOTIVOS_INFRA: readonly ["no_lanzado", "antes_de_listo", "sin_medicion", "lector_no_disponible", "arranque_lento", "sin_memoria"];
export declare const MOTIVOS_NUCLEO: readonly ["protegido", "pdf_danado", "tope_caracteres", "escaneo_largo"];
export declare const AVISOS_NUCLEO: readonly ["paginas_sin_texto"];
export declare const ESTADOS_NUCLEO: readonly ["listo", "escaneo_pendiente"];
export declare const CAMPOS_CONFIG: readonly ["capacidad", "holgura", "lote", "umbralTexto", "umbralPagina", "escaneoMax", "bytesMax"];
export interface ConfigNucleoPdf {
  capacidad: number;
  holgura: number;
  lote: number;
  umbralTexto: number;
  umbralPagina: number;
  escaneoMax: number;
  bytesMax: number;
}
export declare function validarConfig(cfg: unknown): ConfigNucleoPdf;
