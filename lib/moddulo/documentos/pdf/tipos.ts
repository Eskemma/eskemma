// lib/moddulo/documentos/pdf/tipos.ts
// Tipos del lado del padre (1a-1c-1). Puro.
import type { CAUSAS_MUERTE, MOTIVOS_INFRA } from "./protocoloPdf.mjs";

export type CausaMuerte = (typeof CAUSAS_MUERTE)[number];
export type MotivoInfra = (typeof MOTIVOS_INFRA)[number];
