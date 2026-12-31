// docs-1b-C1 — Adaptador de Moddulo para las operaciones sobre un documento: UN `POST` por documento. Sin lógica propia (todo lo decide `lib/documentos-cliente/`). Si el cuerpo no es JSON, `cuerpo` es `null`
// (la capa genérica lo trata como respuesta que no se entiende, es decir AMBIGUA). Un fallo de red o un tiempo vencido (`senal` abortada) lanza: la capa genérica lo trata como ambiguo.
import type { AdaptadorOperaciones } from "@/lib/documentos-cliente/operaciones";

export const adaptadorOperacionesModdulo = (projectId: string): AdaptadorOperaciones => ({
  async operar(docId, peticion, senal) {
    const r = await fetch(`/api/moddulo/projects/${encodeURIComponent(projectId)}/documentos/${encodeURIComponent(docId)}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(peticion.accion === "usar" ? { accion: "usar", usar: peticion.usar } : peticion.accion === "eliminar" ? { accion: "eliminar", confirmar: true } : { accion: peticion.accion }),
      signal: senal,
    });
    let cuerpo: unknown = null;
    try {
      cuerpo = await r.json();
    } catch {
      cuerpo = null;
    }
    return { status: r.status, cuerpo };
  },
});
