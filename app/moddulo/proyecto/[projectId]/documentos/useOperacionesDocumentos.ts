"use client";

// docs-1b-C1 — Hook DELGADO de las operaciones sobre los documentos de Moddulo: bloqueo por nombre SÍNCRONO (se toma en el mismo clic, antes de cualquier `await` o estado de React), reductor puro y el ejecutor genérico.
// Ningún `console.*` escribe nombres ni ids. Los nombres de los mensajes salen de `nombreParaMostrar` (recortado a 120 conservando la extensión).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { crearBloqueo, ESTADO_OPERACIONES_INICIAL, hayOperacionesEnCurso, reducirOperaciones, type AccionDocumento, type AdaptadorOperaciones, type Deshacer, type OrigenOperacion } from "@/lib/documentos-cliente/operaciones";
import { TEXTOS_OPERACIONES } from "@/lib/documentos-cliente/textosOperaciones";
import { ejecutarOperacion } from "@/lib/documentos-cliente/ejecutarOperacion";
import type { RespuestaLista } from "@/lib/documentos-cliente/tipos";
import { nombreParaMostrar } from "@/lib/moddulo/documentos/nombres";
import { TEXTOS_GESTION } from "@/lib/moddulo/documentos/textosGestion";
import { adaptadorOperacionesModdulo } from "./adaptadorOperaciones";

/** El recorte de nombres que usa la pantalla (la capa genérica no importa nada de Moddulo). */
export const formatearNombreDocumento = (nombre: string): string => nombreParaMostrar(nombre);

/** Texto del servidor para los códigos de las operaciones (se inyecta a la capa genérica), o `null`. */
export const textoServidorGestion = (codigo: string): string | null => (Object.prototype.hasOwnProperty.call(TEXTOS_GESTION, codigo) ? TEXTOS_GESTION[codigo as keyof typeof TEXTOS_GESTION] : null);

interface Pedido {
  docId: string;
  clave: string;
  /** Nombre YA recortado para mostrar. */
  nombre: string;
  origen: OrigenOperacion;
  /** Número de la versión (solo «Poner como actual»). */
  version?: number;
}

export function useOperacionesDocumentos(projectId: string, recargarLista: () => Promise<RespuestaLista | null>, adaptador?: AdaptadorOperaciones) {
  const [estado, despachar] = useReducer(reducirOperaciones, ESTADO_OPERACIONES_INICIAL);
  const [bloqueo] = useState(() => crearBloqueo());
  const vivo = useRef(true);
  // El estado más reciente, para que «confirmar» lea el pedido que el diálogo tenía abierto sin volver a crear la función.
  const ultimo = useRef(estado);
  useEffect(() => {
    ultimo.current = estado;
  });
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  const ad = useMemo(() => adaptador ?? adaptadorOperacionesModdulo(projectId), [adaptador, projectId]);

  const ejecutar = useCallback(
    (p: Pedido, peticion: { accion: AccionDocumento; usar?: boolean }) => {
      // BLOQUEO SÍNCRONO: primero, en el mismo clic. Con el nombre ocupado no pasa nada (ni clic, ni Enter, ni Espacio).
      if (!bloqueo.tomar(p.clave)) return;
      despachar({ t: "iniciar", clave: p.clave, docId: p.docId, accion: peticion.accion });
      void ejecutarOperacion({
        adaptador: ad,
        recargar: recargarLista,
        textoServidor: textoServidorGestion,
        docId: p.docId,
        clave: p.clave,
        nombre: p.nombre,
        version: p.version,
        peticion,
        origen: p.origen,
        alRevisar: (texto) => {
          if (vivo.current) despachar({ t: "revisando", texto });
        },
      })
        .then((resultado) => {
          if (vivo.current) despachar({ t: "terminar", clave: p.clave, resultado });
        })
        .catch(() => {
          // No debería ocurrir (el ejecutor no lanza); si ocurre, el nombre no se queda «en curso» para siempre y no se afirma nada.
          if (vivo.current) despachar({ t: "terminar", clave: p.clave, resultado: { nivel: "error", texto: TEXTOS_OPERACIONES.noPudimosConfirmar, deshacer: null, foco: { tipo: "mismo_boton" } } });
        })
        .finally(() => bloqueo.soltar(p.clave));
    },
    [ad, bloqueo, recargarLista],
  );

  return {
    estado,
    usar: (p: Pedido, valor: boolean) => ejecutar(p, { accion: "usar", usar: valor }),
    quitar: (p: Pedido) => ejecutar(p, { accion: "quitar" }),
    restaurar: (p: Pedido) => ejecutar(p, { accion: "restaurar" }),
    ponerComoActual: (p: Pedido) => ejecutar(p, { accion: "poner_vigente" }),
    /** «Terminar de eliminar» (sin diálogo: la persona ya confirmó eliminar) y, con el diálogo, la confirmación. */
    eliminar: (p: Pedido) => ejecutar(p, { accion: "eliminar" }),
    pedirEliminar: (p: { docId: string; clave: string; nombre: string; versiones: number }) => despachar({ t: "pedir_eliminar", ...p }),
    cancelarEliminar: () => despachar({ t: "cancelar_eliminar" }),
    confirmarEliminar: () => {
      const c = ultimo.current.confirmando;
      if (c) ejecutar({ docId: c.docId, clave: c.clave, nombre: c.nombre, origen: "fila" }, { accion: "eliminar" });
    },
    /** Hay una operación en marcha: el diálogo de salida la cuenta. */
    hayOperaciones: hayOperacionesEnCurso(estado),
    deshacer: (d: Deshacer) => ejecutar({ docId: d.docId, clave: d.clave, nombre: d.nombre, origen: "aviso" }, { accion: "restaurar" }),
    cerrarAviso: () => despachar({ t: "cerrar_aviso" }),
    limpiarError: (clave: string) => despachar({ t: "limpiar_error", clave }),
  };
}
