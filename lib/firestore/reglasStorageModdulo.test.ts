// lib/firestore/reglasStorageModdulo.test.ts
// Guarda ESTÁTICA (sin emulador) de la regla de Storage de Moddulo. Comprueba el TEXTO de `storage.rules`: NO ejecuta la regla, así que
// no prueba su efecto (eso solo se verifica al desplegar: bloque R de la guía de `eskemma-local/reglas-storage/`).
// Por qué existe: las reglas `allow` que se traslapan se combinan con OR y no hay «deny». Con la regla anterior
// `match /moddulo/{userId}/{allPaths=**} { allow read, write }` cualquier regla más estricta debajo de `documentos/` habría sido letra
// muerta (el dueño seguía pudiendo leer, sobrescribir y borrar). Aquí se fija que la regla amplia EXCLUYE `documentos`, que esa carpeta
// solo permite CREAR objetos NUEVOS provisionales bajo `documentos/subidas/` con tope de 50 MB (`resource == null`: sobrescribir el contenido
// de un objeto existente también cuenta como `create`, lo que mostró el bloque R en producción), que no hay un comodín global que traslape con
// `moddulo/**` y que el resto de las reglas no cambió. Además, el cliente nunca debe pedir la dirección de descarga en `documentos/`
// (el SDK la pide con un permiso de LECTURA que esa carpeta no da).
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** Quita los comentarios (de línea y de bloque) y conserva el resto del texto tal cual. */
export function sinComentarios(texto: string): string {
  return texto.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
}
/** Además elimina TODO el espacio en blanco (así `if false` y `iffalse` son lo mismo para la comparación). */
export function normalizar(texto: string): string {
  return sinComentarios(texto).replace(/\s+/g, "");
}
/** Rutas de todos los `match <ruta> {` (sin el `match /b/{bucket}/o` ni `service`). */
export function rutasDeMatch(texto: string): string[] {
  return [...sinComentarios(texto).matchAll(/^\s*match\s+(\S+)\s*\{/gm)].map((m) => m[1]).filter((r) => !r.startsWith("/b/"));
}

const REGLAS = readFileSync(join(process.cwd(), "storage.rules"), "utf8");

const AMPLIA =
  "match/moddulo/{userId}/{proyecto}/{carpeta}/{resto=**}{allowread,write:ifrequest.auth!=null&&request.auth.uid==userId&&carpeta!='documentos';}";
const SUBIDAS =
  "match/moddulo/{userId}/{proyecto}/documentos/subidas/{subidaId}{allowcreate:ifrequest.auth!=null&&request.auth.uid==userId&&resource==null&&request.resource.size<=50*1024*1024;}";
// Las reglas que NO cambian en este corte, fijadas tal cual estaban.
const SIN_CAMBIO = [
  'match/sefix/{allPaths=**}{allowread:iftrue;allowwrite:ifrequest.auth!=null&&(request.auth.token.role=="admin"||request.auth.token.admin==true);}',
  "match/avatars/{userId}/{fileName}{allowread,write:ifrequest.auth!=null&&request.auth.uid==userId;}",
  'match/post-images/{postId}/{fileName}{allowread:iftrue;allowwrite:ifrequest.auth!=null&&request.auth.token.role=="admin";}',
  'match/post-images/{postId}/secondary/{fileName}{allowread:iftrue;allowwrite:ifrequest.auth!=null&&request.auth.token.role=="admin";}',
];

describe("storage.rules — Moddulo", () => {
  const n = normalizar(REGLAS);

  it("el texto completo es exactamente: 4 reglas sin cambio + la regla amplia que excluye `documentos` + la de subidas", () => {
    const esperado = `rules_version='2';servicefirebase.storage{match/b/{bucket}/o{${[...SIN_CAMBIO, AMPLIA, SUBIDAS].join("")}}}`;
    expect(n).toBe(esperado);
  });

  it("ya NO existe la regla amplia anterior `moddulo/{userId}/{allPaths=**}` (con ella, cualquier regla de `documentos` sería letra muerta)", () => {
    expect(n).not.toContain("match/moddulo/{userId}/{allPaths=**}");
  });

  it("la regla amplia excluye `documentos`", () => {
    expect(n).toContain("carpeta!='documentos'");
  });

  it("`create` exige que el objeto NO exista (`resource == null`): sobrescribir contenido también es `create` y con «solo create» se dejaba sobrescribir", () => {
    const bloque = n.slice(n.indexOf("match/moddulo/{userId}/{proyecto}/documentos/"));
    expect(bloque).toContain("allowcreate:");
    expect(bloque).toContain("&&resource==null&&");
    // Y la condición está DENTRO de la regla de `create` (no en un comentario ni en otra regla).
    const regla = bloque.slice(bloque.indexOf("allowcreate:"), bloque.indexOf(";", bloque.indexOf("allowcreate:")));
    expect(regla).toContain("resource==null");
  });

  it("la carpeta `documentos` solo permite CREAR bajo `subidas/`: sin read, update ni delete, con tope de 50 MB", () => {
    const i = n.indexOf("match/moddulo/{userId}/{proyecto}/documentos/");
    expect(i).toBeGreaterThan(-1);
    const bloque = n.slice(i);
    expect(bloque).toContain("allowcreate:");
    expect(bloque).toContain("request.resource.size<=50*1024*1024");
    for (const prohibido of ["allowread", "allowwrite", "allowupdate", "allowdelete", "allowget", "allowlist"]) {
      expect(bloque.includes(prohibido), `no debe haber «${prohibido}» en la regla de documentos`).toBe(false);
    }
  });

  it("no hay ningún comodín global ni regla que traslape con `moddulo/**` fuera de las dos esperadas", () => {
    const rutas = rutasDeMatch(REGLAS);
    expect(rutas.every((r) => r.startsWith("/") && !r.startsWith("/{"))).toBe(true);
    const deModdulo = rutas.filter((r) => r.startsWith("/moddulo"));
    expect(deModdulo.sort()).toEqual(
      ["/moddulo/{userId}/{proyecto}/documentos/subidas/{subidaId}", "/moddulo/{userId}/{proyecto}/{carpeta}/{resto=**}"].sort()
    );
    // Ninguna otra regla puede alcanzar `moddulo/`: las demás empiezan por su propio segmento literal.
    const otras = rutas.filter((r) => !r.startsWith("/moddulo"));
    expect(otras.sort()).toEqual(["/avatars/{userId}/{fileName}", "/post-images/{postId}/secondary/{fileName}", "/post-images/{postId}/{fileName}", "/sefix/{allPaths=**}"].sort());
  });

  it("el escáner de rutas funciona: detecta un comodín global, un `moddulo` extra y no confunde comentarios", () => {
    const malo = `match /b/{bucket}/o {\n match /{allPaths=**} { allow read: if true; }\n // match /moddulo/{x}/{y} {\n match /moddulo/{userId}/{allPaths=**} { allow read: if true; }\n}`;
    expect(rutasDeMatch(malo)).toEqual(["/{allPaths=**}", "/moddulo/{userId}/{allPaths=**}"]);
    expect(normalizar("allow  read :\n if /* x */ true; // y")).toBe("allowread:iftrue;");
  });
});

// ── El cliente nunca pide la dirección de descarga en `documentos/` ─────────────────────────────────────────────────────────
// `uploadMedia` (firebase/storageUtils.ts) sube y luego llama a `getDownloadURL`, que el SDK resuelve con un permiso de LECTURA. La regla de
// `documentos/subidas/` solo da CREATE, así que subir un documento con `uploadMedia` fallaría DESPUÉS de haber subido el objeto. Los
// documentos se suben con una función que NO pide la dirección (corte 1b). Este guard impide que reaparezca el uso equivocado.
const RUTA_DOCUMENTOS = /documentos\/|\/documentos\b|subidas\b/;

export function usosIndebidosDeDireccionDeDescarga(archivos: Array<{ ruta: string; texto: string }>): string[] {
  const malos: string[] = [];
  for (const { ruta, texto } of archivos) {
    const limpio = sinComentarios(texto);
    if (/\buploadMedia\s*\(/.test(limpio) && RUTA_DOCUMENTOS.test(limpio)) malos.push(`${ruta}: llama a uploadMedia y menciona la ruta de documentos`);
    if (/from\s+["']firebase\/storage["']/.test(limpio) && RUTA_DOCUMENTOS.test(limpio) && /\bgetDownloadURL\b/.test(limpio)) {
      malos.push(`${ruta}: usa firebase/storage con getDownloadURL y menciona la ruta de documentos`);
    }
  }
  return malos;
}

function archivosDeCliente(): Array<{ ruta: string; texto: string }> {
  const out: Array<{ ruta: string; texto: string }> = [];
  const recorre = (dir: string) => {
    for (const nombre of readdirSync(dir)) {
      if (nombre === "node_modules" || nombre.startsWith(".")) continue;
      const p = join(dir, nombre);
      if (statSync(p).isDirectory()) recorre(p);
      else if (/\.(ts|tsx)$/.test(nombre) && !/\.test\.(ts|tsx)$/.test(nombre)) out.push({ ruta: p.replace(process.cwd() + "/", ""), texto: readFileSync(p, "utf8") });
    }
  };
  for (const d of ["app", "lib", "firebase", "context"]) recorre(join(process.cwd(), d));
  return out;
}

describe("el cliente no pide la dirección de descarga en `documentos/`", () => {
  it("ningún archivo del cliente sube a la ruta de documentos con uploadMedia ni usa getDownloadURL junto a ella", () => {
    expect(usosIndebidosDeDireccionDeDescarga(archivosDeCliente())).toEqual([]);
  });
  it("el escáner detecta los dos usos indebidos y no marca los usos legítimos de fases/ y f3/", () => {
    const m1 = { ruta: "a.tsx", texto: 'await uploadMedia(file, `moddulo/${u}/${p}/documentos/subidas/${id}`);' };
    const m2 = { ruta: "b.ts", texto: 'import { getDownloadURL } from "firebase/storage";\nconst r = `moddulo/${u}/${p}/documentos/subidas/x`; getDownloadURL(r);' };
    const bien = { ruta: "c.tsx", texto: "await uploadMedia(file, `moddulo/${u}/${p}/fases/${f}/attachments/x`);" };
    const comentario = { ruta: "d.tsx", texto: "// nunca uploadMedia( en documentos/subidas\nconst x = 1;" };
    expect(usosIndebidosDeDireccionDeDescarga([m1, m2, bien, comentario])).toHaveLength(2);
  });
});
