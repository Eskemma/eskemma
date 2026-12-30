// lib/documentos-cliente/vistaSubida.ts
// docs-1b-B — MODELO DE VISTA de la subida: del estado de la cola y de la lista a lo que se pinta (control, cupo, filas por archivo). Puro y sin DOM (H-V58).
// El cupo se precomprueba solo para NO ofrecer un botón inútil; el servidor decide SIEMPRE (un archivo rechazado por tope sale con su texto del servidor).
import { esDescartable, MAX_ARCHIVOS_POR_TANDA, type EstadoCola, type ItemCola } from "./cola";
import { TEXTOS_NOTA_LISTO, TEXTOS_SUBIDA as S, textoDeFallo } from "./textosSubida";
import type { RespuestaLista } from "./tipos";

export interface ItemVista {
  clave: string;
  /** Nombre para pintar (recortado si es muy largo). */
  nombre: string;
  /** Nombre completo (va en el `title`). */
  nombreCompleto: string;
  estado: ItemCola["estado"];
  /** Texto de estado SIN porcentaje (va a la región aria-live; el porcentaje cambia demasiado y se anuncia por la barra). */
  estadoTexto: string;
  /** Solo mientras se sube. */
  progreso: number | null;
  etiquetaProgreso: string;
  puedeQuitar: boolean;
  puedeReintentar: boolean;
  puedeDescartar: boolean;
  esError: boolean;
}
export interface VistaSubida {
  /** Solo con permiso de subir (analista y demás roles: nada). */
  visible: boolean;
  desactivado: boolean;
  motivoDesactivado: string | null;
  /** Lista llena (40 de 40): el control SIGUE activo (una versión nueva de un documento que ya está no suma), pero se avisa. */
  avisoCupo: string | null;
  ayuda: string;
  avisoExcedidos: string | null;
  items: ItemVista[];
  hayTerminados: boolean;
  /** Hay archivos en cola o en marcha. */
  trabajando: boolean;
}

const ESTADO_TEXTO: Record<Exclude<ItemCola["estado"], "listo" | "fallo">, string> = { en_cola: S.enCola, solicitando: S.solicitando, subiendo: S.subiendo, procesando: S.procesando };

function itemVista(i: ItemCola, textoServidor: (c: string) => string | null, formatearNombre: (n: string) => string): ItemVista {
  const nombre = formatearNombre(i.nombre);
  let estadoTexto: string;
  if (i.estado === "listo") estadoTexto = i.nota ? TEXTOS_NOTA_LISTO[i.nota] : S.listo;
  else if (i.estado === "fallo") estadoTexto = textoDeFallo(i.ambiguo ? "ambiguo" : i.codigo, textoServidor);
  else estadoTexto = ESTADO_TEXTO[i.estado];
  return {
    clave: i.id,
    nombre,
    nombreCompleto: i.nombre,
    estado: i.estado,
    estadoTexto,
    progreso: i.estado === "subiendo" ? i.progreso : null,
    etiquetaProgreso: S.progresoDe(nombre),
    puedeQuitar: i.estado === "en_cola",
    puedeReintentar: i.estado === "fallo" && i.reintentable,
    puedeDescartar: esDescartable(i),
    esError: i.estado === "fallo",
  };
}

export function vistaDeSubida(lista: RespuestaLista | null, cola: EstadoCola, textoServidor: (c: string) => string | null, formatos: string, formatearNombre: (n: string) => string = (n) => n): VistaSubida {
  const items = cola.items.map((i) => itemVista(i, textoServidor, formatearNombre));
  const trabajando = cola.items.some((i) => i.estado === "en_cola" || i.estado === "solicitando" || i.estado === "subiendo" || i.estado === "procesando");
  const visible = lista?.permisos.subir === true;
  // El servidor acepta una versión NUEVA con la lista llena (no suma vigentes: `versiones.ts:39-48`, `resumen.ts:37-47`) y solo rechaza con el TOTAL lleno (toda subida suma un guardado).
  // Por eso el botón se desactiva únicamente con el total lleno; con la lista llena sigue activo y solo avisa. El servidor decide siempre.
  let motivoDesactivado: string | null = null;
  let avisoCupo: string | null = null;
  if (lista && visible) {
    if (lista.resumen.total >= lista.topes.total) motivoDesactivado = S.totalLleno(lista.topes.total);
    else if (lista.resumen.visibles >= lista.topes.visibles) avisoCupo = S.listaLlenaSubida(lista.topes.visibles);
  }
  return {
    visible,
    desactivado: motivoDesactivado !== null,
    motivoDesactivado,
    avisoCupo,
    ayuda: S.ayuda(MAX_ARCHIVOS_POR_TANDA, formatos),
    avisoExcedidos: cola.excedidos > 0 ? S.excedidos(MAX_ARCHIVOS_POR_TANDA, cola.excedidos) : null,
    items,
    hayTerminados: cola.items.some((i) => i.estado === "listo" || esDescartable(i)),
    trabajando,
  };
}
