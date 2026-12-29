// lib/moddulo/documentosPantalla.ts
// docs-1b-A — INTERRUPTOR de la pantalla de documentos (misma idea que `PDF_HABILITADO`). La pantalla (la página, el enlace de la barra lateral y el botón de la cabecera) está APAGADA hasta el corte
// de consumo en el chat, cuando lo que dice sea verdad. Visible = la constante O (solo `npm run dev` Y la variable pública en «1»): en producción y en las vistas previas de Vercel `NODE_ENV` es
// «production», así que la variable NO tiene efecto. Las NEXT_PUBLIC se fijan al arrancar el servidor: hay que reiniciarlo tras cambiarla. Puro: importable desde el cliente.
export const DOCUMENTOS_PANTALLA_VISIBLE = false;

export function calcularVisibilidadDocumentos(constante: boolean, nodeEnv: string | undefined, variablePublica: string | undefined): boolean {
  return constante === true || (nodeEnv === "development" && variablePublica === "1");
}

/** Las dos lecturas de `process.env` van ESCRITAS literalmente (Next solo las sustituye en el cliente así). */
export const documentosPantallaVisible = (): boolean =>
  calcularVisibilidadDocumentos(DOCUMENTOS_PANTALLA_VISIBLE, process.env.NODE_ENV, process.env.NEXT_PUBLIC_DOCUMENTOS_PANTALLA);
