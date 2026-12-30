"use client";

// docs-1b-B — Hook DELGADO de la subida: conecta el almacén de la cola y el ejecutor (que viven en `lib/documentos-cliente/`, sin React) con React y con el adaptador de Moddulo.
// El bucle NO vive en un efecto: el hook solo lo ARRANCA al agregar o reintentar archivos. Ningún `console.*` escribe nombres, rutas ni ids.
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { crearAlmacenCola } from "@/lib/documentos-cliente/almacenCola";
import { esDescartable, lugaresLibres } from "@/lib/documentos-cliente/cola";
import { crearEjecutor } from "@/lib/documentos-cliente/ejecutorCola";
import type { AdaptadorSubida } from "@/lib/documentos-cliente/procesarSubida";
import { nombreParaMostrar } from "@/lib/moddulo/documentos/nombres";
import { vistaDeSubida } from "@/lib/documentos-cliente/vistaSubida";
import { hayTrabajoPendiente } from "@/lib/documentos-cliente/cola";
import type { RespuestaLista } from "@/lib/documentos-cliente/tipos";
import { ACCEPT_DOCUMENTOS } from "@/lib/moddulo/documentos/constantes";
import { crearAdaptadorModdulo } from "./adaptadorSubida";
import { textoServidor } from "./textoServidor";

const FORMATOS = "PDF, Word, Excel, texto o CSV";

export function useSubidaDocumentos(projectId: string, lista: RespuestaLista | null, recargar: () => Promise<number | null>, adaptadorExterno?: AdaptadorSubida<File>) {
  const adaptador = useMemo(() => adaptadorExterno ?? crearAdaptadorModdulo(projectId), [adaptadorExterno, projectId]);
  const almacen = useRef(crearAlmacenCola()).current;
  const cola = useSyncExternalStore(almacen.suscribir, almacen.leer, almacen.leer);
  const archivos = useRef(new Map<string, File>());
  const contador = useRef(0);
  const aborto = useRef<AbortController>(new AbortController());
  const listaRef = useRef(lista);
  const recargarRef = useRef(recargar);
  useEffect(() => {
    listaRef.current = lista;
    recargarRef.current = recargar;
  });

  useEffect(() => {
    // En modo estricto de React el efecto se monta, se desmonta y se vuelve a montar: el controlador se crea en cada montaje.
    aborto.current = new AbortController();
    const mia = aborto.current;
    return () => mia.abort();
  }, []);

  const ejecutor = useMemo(
    () =>
      crearEjecutor<File>({
        almacen,
        archivo: (id) => archivos.current.get(id),
        soltar: (id) => void archivos.current.delete(id),
        adaptador,
        recargar: () => recargarRef.current(),
        totalInicial: () => listaRef.current?.resumen.total ?? null,
        signal: () => aborto.current.signal,
        alFallar: (clase) => console.warn(`[documentos] cola fallo clase=${clase}`),
      }),
    [almacen, adaptador],
  );

  const elegir = useCallback(
    (lote: File[]) => {
      const libres = lugaresLibres(almacen.leer());
      const items = lote.map((f) => ({ id: `a${++contador.current}`, nombre: f.name, f }));
      for (const it of items.slice(0, libres)) archivos.current.set(it.id, it.f);
      almacen.despachar({ t: "agregar", archivos: items.map((i) => ({ id: i.id, nombre: i.nombre })) });
      ejecutor.arrancar();
    },
    [almacen, ejecutor],
  );

  return {
    vista: vistaDeSubida(lista, cola, textoServidor, FORMATOS, (n) => nombreParaMostrar(n)),
    accept: ACCEPT_DOCUMENTOS,
    hayTrabajo: hayTrabajoPendiente(cola),
    elegir,
    quitar: (id: string) => {
      almacen.despachar({ t: "quitar", id });
      if (!almacen.leer().items.some((i) => i.id === id)) archivos.current.delete(id);
    },
    descartar: (id: string) => {
      almacen.despachar({ t: "descartar", id });
      // Solo se suelta el archivo si la fila de verdad se quitó (el reductor ignora un descarte que no corresponde).
      if (!almacen.leer().items.some((i) => i.id === id)) archivos.current.delete(id);
    },
    reintentar: (id: string) => {
      almacen.despachar({ t: "reintentar", id });
      ejecutor.arrancar();
    },
    limpiar: () => {
      for (const i of almacen.leer().items) if (i.estado === "listo" || esDescartable(i)) archivos.current.delete(i.id);
      almacen.despachar({ t: "limpiar_terminados" });
    },
  };
}
