// app/components/shared/TerritorySelector.estatico.test.ts — ronda ABCD. Sin pruebas de DOM en el repo: se fija por
// lectura del código que NINGUNA llamada de pago sale sola (el efecto de montaje no hace `fetch`) y que cada una sale
// SOLO del «Autorizar y …» de su modal.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const fuente = readFileSync(join(__dirname, "TerritorySelector.tsx"), "utf8");
const sinComentarios = fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/** Body of a function or hook callback that starts at `inicio` (balanced braces). */
function cuerpo(desde: string): string {
  const i = sinComentarios.indexOf(desde);
  expect(i, desde).toBeGreaterThan(-1);
  const a = sinComentarios.indexOf("{", i);
  let n = 0;
  for (let k = a; k < sinComentarios.length; k++) {
    if (sinComentarios[k] === "{") n++;
    if (sinComentarios[k] === "}" && --n === 0) return sinComentarios.slice(a, k + 1);
  }
  throw new Error("llaves sin cerrar");
}

describe("TerritorySelector — las llamadas de pago solo salen del modal de autorización", () => {
  it("el efecto de montaje ya no llama al modelo: ningún `fetch` dentro de él", () => {
    const efecto = cuerpo("useEffect(() => {\n    if (territorio) return;");
    expect(efecto).not.toMatch(/fetch\(/);
    expect(efecto).toMatch(/detectarSenalesTexto/); // el piso gratuito sigue automático
    expect(efecto).toMatch(/setSugerenciaDisponible\(true\)/);
  });
  it("hay exactamente un `fetch` a cada ruta de pago y cada uno vive en su función", () => {
    expect((sinComentarios.match(/\/api\/moddulo\/sugerir-territorio/g) ?? []).length).toBe(1);
    expect((sinComentarios.match(/\/api\/moddulo\/verificar-territorio-libre/g) ?? []).length).toBe(1);
    expect(cuerpo("async function sugerirConIA")).toContain("/api/moddulo/sugerir-territorio");
    expect(cuerpo("async function handleVerificarAsistente")).toContain("/api/moddulo/verificar-territorio-libre");
  });
  it("`autorizarIA: true` aparece solo dos veces, cada una dentro del `onConfirmar` de su modal", () => {
    const valores = [...sinComentarios.matchAll(/autorizarIA:\s*true/g)];
    expect(valores).toHaveLength(2);
    const previos = valores.map((m) => sinComentarios.slice(Math.max(0, (m.index ?? 0) - 120), m.index));
    expect(previos[0]).toMatch(/onConfirmar=\{\(\) => void sugerirConIA\(\{\s*$/);
    expect(previos[1]).toMatch(/onConfirmar=\{\(\) => void handleVerificarAsistente\(\{\s*$/);
  });
  it("los botones solo abren el modal (no llaman a la función de pago)", () => {
    expect(fuente).toMatch(/onClick=\{\(\) => setModalSugerir\(true\)\}/);
    expect(fuente).toMatch(/onClick=\{\(\) => setModalVerificar\(true\)\}/);
    expect(sinComentarios).not.toMatch(/onClick=\{(?:\(\) => )?(?:void )?(?:sugerirConIA|handleVerificarAsistente)/);
  });
  it("el botón «Sugerir con IA» solo aparece si el piso gratuito no dio señal; el recorte lo dice el modal", () => {
    expect(fuente).toContain("Sugerir con IA");
    expect(sinComentarios).toMatch(/prepararEntradaSugerencia\(nombreProyecto \?\? "", descripcionProyecto \?\? ""\)\.avisos/);
    // nunca sobrescribe un país ya elegido
    expect(sinComentarios).toMatch(/setPais\(\(p\) => p \|\| "México"\)/);
  });
  it("la sugerencia no pisa una elección manual: el selector de nivel cuenta sus cambios y sugerirConIA los compara antes y después de esperar", () => {
    expect(sinComentarios).toMatch(/const edicionesNivel = useRef\(0\)/);
    const select = sinComentarios.slice(sinComentarios.indexOf('id="nivel"'));
    expect(select.slice(0, 400)).toMatch(/onChange=\{\(e\) => \{\s*edicionesNivel\.current \+= 1;/);
    const f = cuerpo("async function sugerirConIA");
    expect(f.indexOf("const edicionesAlPedir = edicionesNivel.current")).toBeGreaterThan(-1);
    expect(f.indexOf("const edicionesAlPedir")).toBeLessThan(f.indexOf("await leerRespuestaGuardado"));
    expect(f).toMatch(/resolverAplicacionSugerencia\(vistaTrasSugerencia\(resp, datos\), edicionesAlPedir, edicionesNivel\.current\)/);
    // y solo la fase «aplicar» cambia el formulario
    expect(f).toMatch(/if \(vista\.fase === "aplicar"\) \{[\s\S]*setNivel\(vista\.nivel\)/);
  });
});
