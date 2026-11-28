// C4c-1 — siembra para las pruebas de `POST /api/moddulo/f2/m1/volver` (no es una prueba). Arma historias de `f2M1` con el
// REGISTRADOR REAL (`registrarVigenteF2`) sobre el mock de Firestore y ofrece los pequeños helpers que repiten las pruebas.
import type { createMockAdminDb } from "./adminMocks";
import { aprobacionDe, docProyectoM1, mapaM1 } from "./m1Siembra";
import { docProyectoT22 } from "./m1SiembraT22";
import { clonar, registrarVigenteF2 } from "./siembraHistorialF2";

type Db = ReturnType<typeof createMockAdminDb>;
type Doc = Record<string, unknown>;

export const P = "moddulo_projects/p1";

/** Mapa con la narrativa de P cambiada (distinto contenido → distinta huella). */
export function mapaConTexto(texto: string) {
  const m = mapaM1() as unknown as Record<string, { narrativa: string }>;
  m.P.narrativa = texto;
  return m as never;
}

/** Borrador con la forma de `DVSF2`, relleno hasta pesar ≈ `bytes` (JSON UTF-8). */
export function borradorDe(bytes: number, marca = "TEXTO-DEL-BORRADOR-SECRETO") {
  const base = { hei: { tensionCentral: marca }, contrasteXPCTO: [], semaforo: [], incertidumbres: [], pip: [] };
  const falta = Math.max(0, bytes - Buffer.byteLength(JSON.stringify(base), "utf8") - 20);
  return { ...base, relleno: "x".repeat(falta) };
}

export function sembrar(db: Db, doc: unknown) {
  db.reset({ [P]: clonar(doc) });
  db.rechazarUndefined(true);
  db.atomico(true);
}

/** Edita `phases.exploracion` del documento actual SIN registrar nada en el historial (como un escritor sin historial). */
export function editarExp(db: Db, fn: (e: Doc) => void) {
  const doc = clonar(db.snapshot()[P]) as { phases: { exploracion: Doc } };
  fn(doc.phases.exploracion);
  db.seed(P, doc);
}

/**
 * Express: v1 = borrador (mapa «base»), v2 = mapa «v2», v3 = mapa «v3» APROBADO. El vivo queda en v3.
 * Con `motores`, el borrador/aprobaciones se agregan al vivo antes de v3 (no se versionan).
 */
export async function historiaExpress(db: Db, opciones: { draft?: unknown; generacionHuella?: string; dvs?: unknown } = {}) {
  sembrar(db, docProyectoM1({ m1: { creadoEn: "t" }, ...(opciones.dvs ? { dvs: opciones.dvs } : {}) }));
  await registrarVigenteF2(db, P); // f2M1__000001: borrador, mapa base
  editarExp(db, (e) => { (e.linkedSource as Doc).payload = mapaConTexto("v2"); });
  await registrarVigenteF2(db, P); // f2M1__000002
  editarExp(db, (e) => {
    const m = mapaConTexto("v3");
    (e.linkedSource as Doc).payload = m;
    (e.m1 as Doc).aprobacion = aprobacionDe(m);
    if (opciones.draft) {
      e.draftDVS = opciones.draft;
      e.motorAprobaciones = { M2: true, M3: true };
      if (opciones.generacionHuella) (e.m1 as Doc).generacion = { huella: opciones.generacionHuella, en: "t" };
    }
  });
  await registrarVigenteF2(db, P); // f2M1__000003: aprobado
}

/** T22 con `origen`: v1 = sin aprobar, v2 = mapa «v2» aprobado. */
export async function historiaT22(db: Db, opciones: { sourceId?: string } = {}) {
  const doc = docProyectoT22({ sinAprobacion: true, ...(opciones.sourceId ? { sourceId: opciones.sourceId } : {}) });
  sembrar(db, doc);
  await registrarVigenteF2(db, P); // f2M1__000001
  editarExp(db, (e) => {
    (e.linkedSource as Doc).payload = mapaConTexto("v2");
    (e.m1 as Doc).aprobacion = aprobacionDe(mapaConTexto("v2"));
  });
  await registrarVigenteF2(db, P); // f2M1__000002
}
