// docs-1b-B — ADAPTADOR de Moddulo para la subida de documentos: el ÚNICO lugar con `fetch` de escritura y con Firebase Storage de esta pantalla.
// Sube con `uploadBytesResumable` a la ruta que devuelve el servidor: SIN `getDownloadURL` (las reglas no dejan leer ahí) y sin mostrar ni registrar la ruta. No llama a ningún modelo.
import { ref, uploadBytesResumable } from "firebase/storage";
import { storage } from "@/firebase/firebaseConfig";
import type { AdaptadorSubida } from "@/lib/documentos-cliente/procesarSubida";

async function post(url: string, cuerpo: unknown) {
  const r = await fetch(url, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  let c: unknown = null;
  try {
    c = await r.json();
  } catch {
    c = null;
  }
  return { status: r.status, cuerpo: c };
}

export function crearAdaptadorModdulo(projectId: string): AdaptadorSubida<File> {
  const base = `/api/moddulo/projects/${encodeURIComponent(projectId)}/documentos`;
  return {
    solicitar: (nombre, bytes) => post(`${base}/solicitar-subida`, { nombre, bytes }),
    registrar: (subidaId) => post(`${base}/registrar`, { subidaId }),
    subir: (archivo, ruta, onProgreso, signal) =>
      new Promise<void>((resolver, rechazar) => {
        const tarea = uploadBytesResumable(ref(storage, ruta), archivo);
        const cancelar = () => tarea.cancel();
        signal.addEventListener("abort", cancelar, { once: true });
        tarea.on(
          "state_changed",
          (s) => onProgreso(s.totalBytes > 0 ? (100 * s.bytesTransferred) / s.totalBytes : 0),
          (e) => {
            signal.removeEventListener("abort", cancelar);
            rechazar(e);
          },
          () => {
            signal.removeEventListener("abort", cancelar);
            resolver();
          },
        );
      }),
  };
}
