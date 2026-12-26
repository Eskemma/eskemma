// Hijo FALSO para probar al padre con procesos REALES sin cargar pdf.js (~40 MB en vez de ~560). Solo pruebas. Habla el mismo protocolo.
// Modo: primer argumento o, si no hay, el contenido de los bytes que recibe.
import { MENSAJE, SALTO_DE_LINEA } from "../protocoloPdf.mjs";

const emitir = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const argModo = process.argv[2];
if (argModo === "muere_antes") process.exit(1);
if (argModo === "no_disponible") {
  emitir({ t: MENSAJE.NO_DISPONIBLE });
  process.exit(1);
}
if (argModo === "sin_listo_basura") {
  process.stdout.write("esto no es el protocolo\n");
  setInterval(() => undefined, 1000);
} else {
  emitir({ t: MENSAJE.LISTO });
  const trozos = [];
  let cab = null;
  let n = 0;
  process.stdin.on("data", async (c) => {
    trozos.push(c);
    const junto = Buffer.concat(trozos);
    if (cab === null) {
      const i = junto.indexOf(SALTO_DE_LINEA);
      if (i < 0) return;
      cab = JSON.parse(junto.subarray(0, i).toString("utf8"));
    }
    const i = junto.indexOf(SALTO_DE_LINEA);
    n = junto.length - i - 1;
    if (n < cab.bytes) return;
    process.stdin.removeAllListeners("data");
    const modo = argModo ?? junto.subarray(i + 1, i + 1 + cab.bytes).toString("utf8");
    await actuar(modo);
  });
}

async function actuar(modo) {
  const ok = { ok: true, estado: "listo", texto: "texto de prueba", paginas: 1, avisos: [] };
  if (modo === "ok") {
    emitir({ t: MENSAJE.RESULTADO, r: ok });
    process.exit(0);
  } else if (modo === "bucle") {
    for (;;) {
      /* bloquea el hilo, como pdf.js al descomprimir una bomba */
    }
  } else if (modo === "memoria") {
    const retenido = [];
    setInterval(() => retenido.push(Buffer.alloc(10 * 1024 * 1024, 1)), 30);
  } else if (modo === "salida") {
    const trozo = "a".repeat(64 * 1024);
    setInterval(() => process.stdout.write(trozo), 5);
  } else if (modo === "muere_despues") {
    process.exit(3);
  } else if (modo === "senal") {
    process.kill(process.pid, "SIGKILL");
  } else if (modo === "basura") {
    process.stdout.write("esto no es json\n");
    setInterval(() => undefined, 1000);
  } else if (modo === "resultado_invalido") {
    emitir({ t: MENSAJE.RESULTADO, r: { ok: true, estado: "listo", texto: 42, paginas: 1, avisos: [] } });
    setInterval(() => undefined, 1000);
  } else if (modo === "fallo_memoria") {
    emitir({ t: MENSAJE.FALLO, clase: "memoria" });
    setInterval(() => undefined, 1000);
  } else if (modo === "heap") {
    process.stderr.write("FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\n");
    process.exit(134);
  } else if (modo === "heap_cabeza" || modo === "heap_cola" || modo === "heap_en_medio") {
    // La frase de V8 al PRINCIPIO, al FINAL o en medio de un stderr largo (en la realidad V8 imprime un rastro nativo DESPUÉS de la frase).
    const frase = "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory\n";
    const ruido = "x".repeat(50_000);
    // Se espera a que el stderr se vacíe antes de salir: en un pipe la escritura es asíncrona y `exit` la cortaría.
    process.stderr.write(modo === "heap_cabeza" ? frase + ruido : modo === "heap_cola" ? ruido + frase : ruido + frase + ruido, () => process.exit(134));
  } else if (modo === "no_sale") {
    emitir({ t: MENSAJE.RESULTADO, r: ok });
    setInterval(() => undefined, 1000);
  } else if (modo === "env") {
    emitir({ t: MENSAJE.RESULTADO, r: { ...ok, texto: Object.keys(process.env).sort().join(",") } });
    process.exit(0);
  } else if (modo === "escribe_en_stderr") {
    process.stderr.write("x".repeat(200_000));
    emitir({ t: MENSAJE.RESULTADO, r: ok });
    process.exit(0);
  }
}
