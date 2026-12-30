// lib/moddulo/documentos/registrarDocumento.ts
// docs-1a-1b — EL RECORRIDO de `registrar` (la ruta solo traduce {status, body}). SOLO SERVIDOR. Todo lo externo entra por `deps` (Firestore, almacén, semáforo,
// ingesta, reloj), así que cada punto de caída se prueba sin red.
//
//  rol → subida (la de la persona) → semáforo → T1 reclama (`registrando`, lease) → metadatos (tamaño contra lo declarado) → PDF: apagado o FRENADO por persona (rango, sin descargar)
//  → descarga UNA vez con la generación fijada → sha-256 → docId (anotado en la subida) → ¿ya existe? → `ingerir` (con el turno ya tomado) → `original` y
//  `texto.txt` (ifGenerationMatch: 0) bajo la ruta DEFINITIVA → T2 (árbitro: resumen + documentos del mismo nombre + `tx.create` + subida `consumida`, TODO en una
//  transacción) → borra el provisional. El semáforo se suelta cuando los bytes ya se soltaron.
// Nada queda a medias a la vista: el documento y el resumen se escriben SOLO en T2, atómicos; antes de T2 solo hay objetos sin documento (los recoge el barrido).
import type { Firestore } from "firebase-admin/firestore";
import { BYTES_INICIO_OBJETO, BYTES_MAX, LEASE_REGISTRO_MS, PDF_HABILITADO } from "./constantes";
import type { AlmacenDocumentos } from "./almacen";
import { pareceFirmaPdf } from "./detectar";
import { ingerir as ingerirReal, lineaDeIngesta, RESULTADOS_INGESTA_BASE, type ResultadoIngesta } from "./ingerir";
import { esNombreMarkdown, tipoContenidoOriginal } from "./formatos";
import { nombreClave } from "./nombres";
import { duenoDeProyecto, puedeSubirDocumentos, rolDeColaborador } from "./permisos";
import { COLECCION_DOCUMENTOS, COLECCION_ELIMINADOS, COLECCION_RESUMEN, COLECCION_SUBIDAS, DOC_RESUMEN, ESTADO_ELIMINANDO, rutaDefinitiva, rutaSubida, subidaVigente, type SubidaPendiente } from "./subidas";
import { COLECCION_FRENO, conGolpe, estadoFreno, leerMarcasFreno, segundosParaReintentar, type DocFreno } from "./freno";
import { decidirVersionConResumen, RESUMEN_VACIO, type ResumenDocumentos } from "./resumen";
import { Ocupado, semaforoDeInstancia, type Semaforo } from "./semaforo";
import { TEXTOS_RECHAZO, textoRechazo } from "./textos";
import { TEXTO_REGISTRAR_ELIMINANDO } from "./textosGestion";
import { docIdDeHuella, huellaDeBytes, type DocumentoExistente, type EstadoDocumento } from "./versiones";

export interface DepsRegistrar {
  db: Firestore;
  almacen: AlmacenDocumentos;
  semaforo?: Semaforo;
  ingerir?: typeof ingerirReal;
  ahora?: () => number;
  registrar?: (linea: string) => void;
  rssMB?: () => number;
  pdfHabilitado?: boolean;
  /** Solo para pruebas: se llama en cada punto del recorrido (permite simular una caída justo ahí). */
  punto?: (nombre: PuntoDeCaida) => Promise<void> | void;
}
export type PuntoDeCaida = "reclamada" | "metadatos" | "descargada" | "docid_anotado" | "ingerida" | "original_escrito" | "texto_escrito" | "tx2_hecha" | "provisional_borrado";
export interface Peticion {
  proyectoId: string;
  uid: string;
  subidaId: string;
}
export interface Respuesta {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
}

/** Error NUESTRO de la ingesta (no del archivo): la subida vuelve a `pendiente` y la ruta responde 500. */
const ERROR_INGESTA = "ingesta_interna";
const NO_ENCONTRADO: Respuesta = { status: 404, body: { error: "Proyecto no encontrado" } };
const cuerpoRechazo = (codigo: string, status: number, extra: Record<string, unknown> = {}, headers?: Record<string, string>): Respuesta => ({
  status,
  body: { error: codigo, texto: textoRechazo(codigo), ...extra },
  ...(headers ? { headers } : {}),
});

export type DocumentoGuardado = {
  docId: string;
  nombre: string;
  nombreClave: string;
  version: number;
  estado: EstadoDocumento;
  huella: string;
  tipo: string;
  bytes: number;
  chars: number;
  tokens: number;
  paginas?: number;
  avisos: Array<{ codigo: string; texto: string; cantidad?: number }>;
  estadoIngesta: string;
  tieneTexto: boolean;
  creadoEnMs: number;
  creadoPor: string;
};

/**
 * VOCABULARIO CERRADO de `resultado=` en la línea de `registrar` (H-V169): el de la ingesta, las etiquetas de quien no llegó a procesar (perdió la carrera sobre la
 * MISMA subida, subida vencida o inexistente), `archivo_no_subido`, y los motivos de rechazo de `textos.ts`; más `error:<Clase>` para fallos reales.
 * «error» solo se usa para fallos reales; ningún camino que responde un código esperado (200, 4xx) debe terminar con él.
 */
export const RESULTADOS_REGISTRO: readonly string[] = [...new Set<string>([
  ...RESULTADOS_INGESTA_BASE,
  "perdio_carrera_consumida",
  "perdio_carrera_en_curso",
  "subida_expirada",
  "no_encontrada",
  "archivo_no_subido",
  "se_esta_eliminando",
  ...Object.keys(TEXTOS_RECHAZO),
])];
export const esResultadoRegistro = (r: string): boolean => RESULTADOS_REGISTRO.includes(r) || /^error:[A-Za-z0-9_]+$/.test(r);
/** Un motivo guardado en la subida: solo si pertenece a la lista cerrada (nunca se interpola nada ajeno en el registro). */
const motivoParaLog = (m: string): string => (Object.prototype.hasOwnProperty.call(TEXTOS_RECHAZO, m) ? m : "error_interno");

const claseDe = (e: unknown) => (e as { name?: string } | null)?.name ?? "desconocida";

export async function registrarSubida(p: Peticion, d: DepsRegistrar): Promise<Respuesta> {
  const ahora = d.ahora ?? (() => Date.now());
  const semaforo = d.semaforo ?? semaforoDeInstancia;
  const pdfHabilitado = d.pdfHabilitado ?? PDF_HABILITADO;
  const ingerir = d.ingerir ?? ingerirReal;
  const rssMB = d.rssMB ?? (() => process.memoryUsage().rss / (1024 * 1024));
  const registrar = d.registrar ?? ((l: string) => console.info(l));
  const punto = async (n: PuntoDeCaida) => void (await d.punto?.(n));

  // 1. Rol (de la lista de colaboradores, igual que `solicitar-subida`) y subida: lo ajeno o inexistente da el MISMO 404.
  const proyRef = d.db.collection("moddulo_projects").doc(p.proyectoId);
  const proySnap = await proyRef.get();
  const proyecto = proySnap.exists ? (proySnap.data() as { deletedAt?: unknown; collaborators?: unknown; userId?: unknown }) : null;
  const rol = proyecto && !proyecto.deletedAt ? rolDeColaborador(proyecto, p.uid) : undefined;
  if (!puedeSubirDocumentos(rol)) return NO_ENCONTRADO;
  const dueno = duenoDeProyecto(proyecto);
  const subRef = proyRef.collection(COLECCION_SUBIDAS).doc(p.subidaId);
  const subSnap = await subRef.get();
  const sub0 = subSnap.exists ? (subSnap.data() as SubidaPendiente) : null;
  if (!sub0 || sub0.uid !== p.uid) return NO_ENCONTRADO;
  if (!dueno) return cuerpoRechazo("error_interno", 500);

  const docRef = (id: string) => proyRef.collection(COLECCION_DOCUMENTOS).doc(id);
  const resumenRef = proyRef.collection(COLECCION_RESUMEN).doc(DOC_RESUMEN);
  const rutaProvisional = rutaSubida(p.uid, p.proyectoId, p.subidaId);

  const duplicado = async (docId: string): Promise<Respuesta> => {
    const s = await docRef(docId).get();
    const estado = s.exists ? ((s.data() as DocumentoGuardado).estado) : undefined;
    return { status: 200, body: { duplicado: true, docId, ...(estado ? { estado } : {}), texto: "Este documento ya está en el proyecto." } };
  };

  /**
   * La respuesta de una subida ya rechazada: 422 con su texto. El freno por persona (`pdf_pausado`) contesta 429 con `Retry-After` MIENTRAS el bloqueo siga (segundos reales, hacia arriba,
   * mínimo 1); cuando el bloqueo ya terminó, repetir 429 no serviría (la subida quedó rechazada para siempre): 410 `pdf_pausa_terminada` («sube el archivo otra vez»). Un solo sitio para el
   * atajo de «ya rechazada» y para el reclamo T1 (`reclamo.razon`).
   */
  const respuestaDeRechazoGuardado = async (m: string): Promise<Respuesta> => {
    // Una subida rechazada con `pdf_apagado` cuando el PDF estaba apagado: ahora el PDF se acepta, así que repetir 422 «no se pueden subir PDF» sería falso → misma salida que la
    // pausa terminada (410, «sube el archivo otra vez»). Con el PDF apagado de nuevo (interruptor de emergencia) se conserva el 422.
    if (m === "pdf_apagado" && pdfHabilitado) return cuerpoRechazo("pdf_pausa_terminada", 410);
    if (m !== "pdf_pausado") return cuerpoRechazo(m, 422);
    const f = estadoFreno(await leerMarcasFreno(d.db, p.uid), ahora());
    if (!f.bloqueado) return cuerpoRechazo("pdf_pausa_terminada", 410);
    const seg = segundosParaReintentar(f.liberaEnMs);
    return cuerpoRechazo("pdf_pausado", 429, { reintentarEnSegundos: seg }, { "Retry-After": String(seg) });
  };

  // Subida ya cerrada por un intento anterior (la respuesta se perdió): se contesta lo mismo, sin repetir nada.
  if (sub0.estado === "consumida" && sub0.docId) return duplicado(sub0.docId);
  if (sub0.estado === "rechazada") {
    const m = sub0.motivo ?? "error_interno";
    return respuestaDeRechazoGuardado(m);
  }
  if (!subidaVigente(sub0, ahora())) return cuerpoRechazo("subida_expirada", 410);

  const inicio = ahora();
  let tipoLog = "desconocido";
  // `bytes` del registro = tamaño LEÍDO de los metadatos del objeto. El tamaño que la persona declaró al pedir la subida no se verifica hasta ese paso, así que antes
  // la línea no trae `bytes` (null).
  let bytesLog: number | null = null;
  let resultadoLog = "error";
  /** Retorno temprano que NO es un fallo: la petición no llegó a procesar nada (el tipo nunca se determinó). */
  const sinProcesar = (resultado: string) => {
    tipoLog = "ninguno";
    resultadoLog = resultado;
  };
  let ingerirLogueo = false;
  /** Verdadero cuando la subida ya quedó cerrada (consumida o rechazada): un error posterior NO debe devolverla a `pendiente`. */
  let cerrada = false;

  const cerrarRechazada = async (motivo: string, status: number, extra: Record<string, unknown> = {}, headers?: Record<string, string>): Promise<Respuesta> => {
    // Registro primero (así un reintento recibe lo mismo), objeto después (si cae aquí lo recoge el barrido).
    const cierre = { estado: "rechazada" as const, leaseHastaMs: null };
    await subRef.update({ ...cierre, motivo });
    cerrada = true;
    await d.almacen.borrar(rutaProvisional).catch(() => undefined);
    resultadoLog = motivo;
    return cuerpoRechazo(motivo, status, extra, headers);
  };
  /**
   * Rechazo TERMINAL por nuestro vigilante (tiempo, memoria o salida): cierra la subida como rechazada Y anota el golpe en `documentosFreno/{uid}` en la MISMA transacción (H-V170),
   * así nunca queda uno sin el otro. Un fallo de la transacción NO cierra la subida (vuelve a `pendiente` por el camino de errores).
   */
  const cerrarRechazadaConGolpe = async (motivo: string, status: number): Promise<Respuesta> => {
    const frenoRef = d.db.collection(COLECCION_FRENO).doc(p.uid);
    await d.db.runTransaction(async (tx) => {
      const fs = await tx.get(frenoRef);
      const previo = fs.exists ? (fs.data() as Partial<DocFreno>) : {};
      const cierre = { estado: "rechazada" as const, leaseHastaMs: null };
      tx.update(subRef, { ...cierre, motivo });
      tx.set(frenoRef, { ...previo, golpes: conGolpe(previo.golpes, ahora()) });
    });
    cerrada = true;
    await d.almacen.borrar(rutaProvisional).catch(() => undefined);
    resultadoLog = motivo;
    return cuerpoRechazo(motivo, status);
  };
  const liberarReclamo = () => subRef.update({ estado: "pendiente", leaseHastaMs: null }).catch(() => undefined);
  /**
   * 1a-2b (H-V189): el MISMO contenido está en plena eliminación (hay una lápida con ese docId). No se cierra nada: la subida vuelve a `pendiente` y el objeto provisional se conserva,
   * para que la persona reintente en un momento (cuando la eliminación termine, el contenido se registra como nuevo).
   */
  const rechazoPorEliminacion = async (): Promise<Respuesta> => {
    await liberarReclamo();
    resultadoLog = "se_esta_eliminando";
    return { status: 409, body: { error: "se_esta_eliminando", texto: TEXTO_REGISTRAR_ELIMINANDO } };
  };

  try {
    return await semaforo.ejecutar(async (): Promise<Respuesta> => {
      // 2. T1: reclama la subida (lease de 3 min; el semáforo ya está tomado, así que el lease solo cubre trabajo real).
      const reclamo = await d.db.runTransaction(async (tx) => {
        const s = await tx.get(subRef);
        const x = s.exists ? (s.data() as SubidaPendiente) : null;
        if (!x || x.uid !== p.uid) return "no_encontrada" as const;
        if (x.estado === "consumida" && x.docId) return { cerrada: "consumida" as const, docId: x.docId };
        if (x.estado === "rechazada") {
          const m = x.motivo ?? "error_interno";
          return { cerrada: "rechazada" as const, razon: m };
        }
        if (!subidaVigente(x, ahora())) return "expirada" as const;
        if (x.estado === "registrando" && (x.leaseHastaMs ?? 0) > ahora()) return "en_curso" as const;
        tx.update(subRef, { estado: "registrando", leaseHastaMs: ahora() + LEASE_REGISTRO_MS });
        return "ok" as const;
      });
      if (reclamo === "no_encontrada") {
        sinProcesar("no_encontrada");
        return NO_ENCONTRADO;
      }
      if (reclamo === "expirada") {
        sinProcesar("subida_expirada");
        return cuerpoRechazo("subida_expirada", 410);
      }
      if (reclamo === "en_curso") {
        sinProcesar("perdio_carrera_en_curso");
        return cuerpoRechazo("subida_en_curso", 409);
      }
      if (typeof reclamo === "object") {
        if (reclamo.cerrada === "consumida") {
          sinProcesar("perdio_carrera_consumida");
          return duplicado(reclamo.docId);
        }
        // 1a-1c-3b (observación a de 3a): la etiqueta se fija ANTES de resolver la respuesta. Si leer el freno lanzara, la línea de registro saldría igual con
        // `tipo=ninguno` y el motivo guardado (no `error`/`desconocido`); si el bloqueo ya terminó se corrige a `pdf_pausa_terminada`.
        sinProcesar(motivoParaLog(reclamo.razon));
        const rechazoGuardado = await respuestaDeRechazoGuardado(reclamo.razon);
        if (rechazoGuardado.status === 410) sinProcesar("pdf_pausa_terminada");
        return rechazoGuardado;
      }
      await punto("reclamada");

      try {
        // 3. Metadatos del objeto: existe y pesa lo anunciado.
        const meta = await d.almacen.metadatos(rutaProvisional);
        if (!meta) {
          await liberarReclamo();
          resultadoLog = "archivo_no_subido";
          return cuerpoRechazo("archivo_no_subido", 409);
        }
        bytesLog = meta.size;
        await punto("metadatos");
        if (meta.size < 1) return await cerrarRechazada("vacio", 400);
        if (meta.size > BYTES_MAX) return await cerrarRechazada("tope_bytes", 400);
        if (meta.size !== sub0.bytesDeclarados) return await cerrarRechazada("archivo_distinto", 400);

        // 4. PDF: se reconoce por los primeros bytes (rango), ANTES de descargar hasta 50 MB. Apagado → `pdf_apagado`. Encendido → freno por persona (H-V170): si ya tuvo
        //    `FRENO_PDF_GOLPES` rechazos de nuestro vigilante dentro de la ventana, NO se lanza el hijo (`pdf_pausado`, 429 con Retry-After, objeto borrado).
        const inicioObj = await d.almacen.leerInicio(rutaProvisional, Math.min(BYTES_INICIO_OBJETO, meta.size), meta.generation);
        if (pareceFirmaPdf(inicioObj)) {
          tipoLog = "pdf";
          if (!pdfHabilitado) return await cerrarRechazada("pdf_apagado", 422);
          const f = estadoFreno(await leerMarcasFreno(d.db, p.uid), ahora());
          if (f.bloqueado) {
            const seg = segundosParaReintentar(f.liberaEnMs);
            return await cerrarRechazada("pdf_pausado", 429, { reintentarEnSegundos: seg }, { "Retry-After": String(seg) });
          }
        }

        // 5. Descarga UNA vez (generación fijada) → hash → docId.
        const bytes = await d.almacen.descargar(rutaProvisional, meta.generation);
        if (bytes.length !== meta.size) return await cerrarRechazada("archivo_distinto", 400);
        await punto("descargada");
        const huella = huellaDeBytes(bytes);
        const docId = docIdDeHuella(huella);
        await subRef.update({ docId });
        await punto("docid_anotado");

        // 6. ¿Ya existe? Entonces no se mueve ni se extrae nada.
        const existente = await docRef(docId).get();
        if (existente.exists && (existente.data() as { estado?: string }).estado === ESTADO_ELIMINANDO) return await rechazoPorEliminacion();
        if (existente.exists) {
          tipoLog = "duplicado";
          await subRef.update({ estado: "consumida", leaseHastaMs: null });
          cerrada = true;
          await d.almacen.borrar(rutaProvisional).catch(() => undefined);
          resultadoLog = "duplicado";
          return await duplicado(docId);
        }

        // 7. Ingesta (el turno ya está tomado: no se espera dos veces).
        const r: ResultadoIngesta = await ingerir(bytes, {
          semaforo: "ya_tomado",
          markdown: esNombreMarkdown(sub0.nombre),
          rssMB,
          registrar: (l) => {
            ingerirLogueo = true;
            registrar(l);
          },
        });
        await punto("ingerida");
        if (!r.ok) {
          if (r.motivo === "error_interno") throw new Error(ERROR_INGESTA);
          // `pdf_excede_limites` es TERMINAL (422, subida rechazada); si lo causó nuestro vigilante (tiempo, memoria o salida) además cuenta para el freno.
          if (r.cuentaParaFreno) return await cerrarRechazadaConGolpe(r.motivo, 422);
          return await cerrarRechazada(r.motivo, 422);
        }
        if (r.omitido) throw new Error("ingesta_omitida");
        tipoLog = r.tipo;

        // 8. Escribe `original` y `texto.txt` desde ESTOS bytes (ifGenerationMatch: 0: no pisa nada).
        const rOriginal = rutaDefinitiva(dueno, p.proyectoId, docId, "original");
        const rTexto = rutaDefinitiva(dueno, p.proyectoId, docId, "texto.txt");
        await d.almacen.guardarSiNoExiste(rOriginal, bytes, tipoContenidoOriginal(sub0.nombre, r.tipo));
        await punto("original_escrito");
        const tieneTexto = r.estado === "listo";
        if (tieneTexto) await d.almacen.guardarSiNoExiste(rTexto, Buffer.from(r.texto, "utf8"));
        await punto("texto_escrito");

        // 9. T2, el ÁRBITRO: resumen + documentos del mismo nombre + create del documento + resumen + subida consumida, todo atómico.
        const nombre = sub0.nombre;
        const clave = nombreClave(nombre);
        const t2 = await d.db.runTransaction(async (tx) => {
          const constanciaRef = proyRef.collection(COLECCION_ELIMINADOS).doc(docId);
          const [resSnap, igualSnap, mismos, constanciaSnap] = await Promise.all([
            tx.get(resumenRef),
            tx.get(docRef(docId)),
            tx.get(proyRef.collection(COLECCION_DOCUMENTOS).where("nombreClave", "==", clave)),
            tx.get(constanciaRef),
          ]);
          if (igualSnap.exists && (igualSnap.data() as { estado?: string }).estado === ESTADO_ELIMINANDO) return { tipo: "eliminando" as const };
          if (igualSnap.exists) return { tipo: "duplicado" as const };
          const resumen: ResumenDocumentos = resSnap.exists ? (resSnap.data() as ResumenDocumentos) : RESUMEN_VACIO;
          // Las LÁPIDAS (eliminación en curso, 1a-2b) no cuentan para versiones ni topes: ya no están en la lista ni en el resumen.
          const delNombre = (mismos as unknown as { docs: { id: string; data: () => unknown }[] }).docs
            .map((s) => ({ ...(s.data() as DocumentoGuardado), docId: s.id }))
            .filter((x) => (x.estado as string) !== ESTADO_ELIMINANDO);
          const existentes: DocumentoExistente[] = delNombre.map((x) => ({ docId: x.docId, nombreClave: x.nombreClave, estado: x.estado, version: x.version }));
          const decision = decidirVersionConResumen(resumen, existentes, null, { docId, nombreClave: clave });
          if (decision.decision === "rechazo") return { tipo: "rechazo" as const, motivo: decision.motivo };
          if (decision.decision === "duplicado") return { tipo: "duplicado" as const };
          const version = decision.decision === "version_nueva" ? decision.version : 1;
          const habiaVigente = existentes.some((x) => x.estado === "vigente");
          const doc: DocumentoGuardado = {
            docId, nombre, nombreClave: clave, version, estado: "vigente", huella, tipo: r.tipo, bytes: bytes.length, chars: r.chars, tokens: r.tokens,
            ...(r.paginas !== undefined ? { paginas: r.paginas } : {}),
            avisos: r.avisos.map((a) => ({ codigo: a.codigo, texto: a.texto, ...(a.cantidad !== undefined ? { cantidad: a.cantidad } : {}) })),
            estadoIngesta: r.estado, tieneTexto, creadoEnMs: ahora(), creadoPor: p.uid,
          };
          tx.create(docRef(docId), doc);
          // Si este MISMO contenido se había eliminado, su constancia se borra aquí mismo: nunca un documento vivo y una constancia de «eliminado» a la vez (1a-2b).
          if (constanciaSnap.exists) tx.delete(constanciaRef);
          for (const x of delNombre) if (x.estado === "vigente") tx.update(docRef(x.docId), { estado: "anterior" });
          tx.set(resumenRef, { visibles: resumen.visibles + (habiaVigente ? 0 : 1), total: resumen.total + 1 });
          tx.update(subRef, { estado: "consumida", leaseHastaMs: null, docId });
          return { tipo: "ok" as const, doc };
        });
        cerrada = true; // T2 ya confirmó (consumida, o decidió duplicado/rechazo): desde aquí un error NO puede devolver la subida a `pendiente`.
        await punto("tx2_hecha");

        if (t2.tipo === "eliminando") {
          // Apareció una lápida de este contenido entre el paso 6 y T2: T2 no escribió nada, así que la subida sigue reclamada y se libera.
          cerrada = false;
          return await rechazoPorEliminacion();
        }

        if (t2.tipo === "rechazo") {
          // NO se borran `original` y `texto.txt` recién escritos: otro intento del MISMO contenido (misma carpeta `{docId}/`) puede haberlos escrito o estar por crear el
          // documento, y borrarlos lo dejaría sin archivos. Quedan sin documento y los recoge el barrido de carpetas (1 h, solo si no hay documento ni subida activa).
          return await cerrarRechazada(t2.motivo, 409);
        }
        if (t2.tipo === "duplicado") {
          cerrada = false; // aún falta consumirla
          await subRef.update({ estado: "consumida", leaseHastaMs: null, docId });
          cerrada = true;
          await d.almacen.borrar(rutaProvisional).catch(() => undefined);
          resultadoLog = "duplicado";
          return await duplicado(docId);
        }
        // 10. Borra el provisional (mejor esfuerzo: si falla, queda con la subida consumida y el barrido lo borra).
        await d.almacen.borrar(rutaProvisional).catch(() => undefined);
        await punto("provisional_borrado");
        resultadoLog = r.estado === "listo" ? "ok" : r.estado;
        const doc = t2.doc;
        return {
          status: 201,
          body: { duplicado: false, docId, nombre, version: doc.version, estado: doc.estado, tipo: doc.tipo, estadoIngesta: doc.estadoIngesta, chars: doc.chars, tokens: doc.tokens,
            ...(doc.paginas !== undefined ? { paginas: doc.paginas } : {}), avisos: doc.avisos },
        };
      } catch (e) {
        // Fallo NUESTRO (no del archivo): la subida vuelve a `pendiente` y el objeto se conserva, para que la persona reintente.
        if (!cerrada) await liberarReclamo();
        resultadoLog = `error:${claseDe(e)}`;
        throw e;
      }
    });
  } catch (e) {
    if (e instanceof Ocupado) {
      resultadoLog = "ocupado";
      tipoLog = "desconocido";
      // El semáforo no dejó pasar: no se reclamó nada, la subida sigue `pendiente` y el objeto intacto.
      return cuerpoRechazo("ocupado", 503, {}, { "Retry-After": "5" });
    }
    throw e;
  } finally {
    if (!ingerirLogueo) registrar(lineaDeIngesta({ tipo: tipoLog, bytes: bytesLog, ms: ahora() - inicio, rssMB: rssMB(), resultado: resultadoLog }));
  }
}
