// app/components/shared/documentos/estilos.ts
// docs-1b-A — Clases de la pantalla de documentos. NO introduce colores nuevos: son las MISMAS cadenas ya medidas de `app/moddulo/components/estilosPanel.ts` (una prueba lo fija).
export const FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bluegreen-eske dark:focus-visible:outline-blue-eske-30";
export const BOTON = `inline-flex min-h-[44px] items-center justify-center rounded-lg border border-bluegreen-eske px-3 text-sm font-medium text-bluegreen-eske transition-colors hover:bg-bluegreen-eske/10 disabled:opacity-50 sm:min-h-[36px] dark:border-blue-eske-30 dark:text-blue-eske-30 dark:hover:bg-blue-eske-30/10 ${FOCO}`;
/** Botones de la SUBIDA: al menos 44 px de alto en TODOS los anchos (BOTON baja a 36 px desde `sm`, igual que el panel de historial; aquí no: la verificación en navegador midió 36 px). */
export const BOTON_44 = BOTON.replace(" sm:min-h-[36px]", "");
export const CAJA_AVISO = "rounded-lg border border-yellow-eske/40 bg-yellow-eske/10 px-3 py-2 text-sm text-brown-eske-60 dark:text-yellow-eske";
export const CAJA_ERROR = "rounded-lg bg-red-eske/10 px-3 py-2 text-sm text-red-eske-60 dark:text-red-eske-10";
export const SECUNDARIO = "text-black-eske-20 dark:text-[#9AAEBE]";
export const TARJETA = "rounded-xl border border-gray-eske-20 bg-white-eske dark:border-white/10 dark:bg-[#18324A]";
export const TEXTO_PRINCIPAL = "text-black-eske dark:text-[#EAF2F8]";
