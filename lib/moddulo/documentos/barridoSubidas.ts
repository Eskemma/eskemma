// lib/moddulo/documentos/barridoSubidas.ts
// Barrido OPORTUNISTA de subidas EXPIRADAS (1a-1a): borra el registro y su objeto provisional. SOLO SERVIDOR. Sin cron: lo dispara `solicitar-subida`
// DESPUÉS de responder (`after()`), así no alarga la ruta. Acotado (a lo más N elementos y un presupuesto de tiempo) y NUNCA lanza: cada error se traga y
// solo se registra su CLASE (nunca nombres, ids ni rutas). No toca nada vigente ni una subida con un `registrar` trabajando (lease vigente).
// El barrido de objetos sin registro y de carpetas `{docId}/` sin documento es de 1a-1b.
import { BARRIDO_MAX_ELEMENTOS, BARRIDO_PRESUPUESTO_MS } from "./constantes";
import { COLECCION_SUBIDAS, rutaSubida, subidaBarrible, type SubidaPendiente } from "./subidas";

interface DocSnap {
  id: string;
  data: () => unknown;
  ref: { delete: () => Promise<unknown> };
}
export interface DepsBarrido {
  db: { collection: (ruta: string) => { where: (campo: string, op: "<", valor: number) => { limit: (n: number) => { get: () => Promise<{ docs: DocSnap[] }> } } } };
  bucket: () => { file: (ruta: string) => { delete: (op?: { ignoreNotFound?: boolean }) => Promise<unknown> } };
  proyectoId: string;
  ahora?: () => number;
  maxElementos?: number;
  presupuestoMs?: number;
  registrar?: (linea: string) => void;
}
export interface ResultadoBarrido {
  borradas: number;
  omitidas: number;
  errores: number;
}

export async function barrerSubidasExpiradas(d: DepsBarrido): Promise<ResultadoBarrido> {
  const ahora = d.ahora ?? (() => Date.now());
  const registrar = d.registrar ?? ((l: string) => console.warn(l));
  const r: ResultadoBarrido = { borradas: 0, omitidas: 0, errores: 0 };
  const inicio = ahora();
  const presupuesto = d.presupuestoMs ?? BARRIDO_PRESUPUESTO_MS;
  try {
    const consulta = await d.db
      .collection(`moddulo_projects/${d.proyectoId}/${COLECCION_SUBIDAS}`)
      .where("expiraEnMs", "<", inicio)
      .limit(d.maxElementos ?? BARRIDO_MAX_ELEMENTOS)
      .get();
    for (const doc of consulta.docs) {
      if (ahora() - inicio > presupuesto) break;
      try {
        const s = doc.data() as SubidaPendiente | undefined;
        if (!s || typeof s.uid !== "string" || !subidaBarrible(s, ahora())) {
          r.omitidas++;
          continue;
        }
        // Primero el objeto, después el registro: una expirada es terminal (`registrar` la rechaza), así que no hay carrera; si falla el objeto, el
        // registro se conserva y se reintenta en el próximo barrido.
        await d.bucket().file(rutaSubida(s.uid, d.proyectoId, doc.id)).delete({ ignoreNotFound: true });
        await doc.ref.delete();
        r.borradas++;
      } catch (e) {
        r.errores++;
        registrar(`[documentos] barrido error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
      }
    }
  } catch (e) {
    r.errores++;
    registrar(`[documentos] barrido error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
  }
  return r;
}
