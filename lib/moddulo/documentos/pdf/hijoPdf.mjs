// lib/moddulo/documentos/pdf/hijoPdf.mjs
// El HIJO: lee UN PDF en un proceso aparte que el padre vigila y mata por tiempo y memoria (H-V161). JavaScript plano: se lanza con `node`, sin compilar.
// NO tiene números de dominio (llegan en el primer mensaje) y NO ejecuta nada que venga del PDF (`isEvalSupported: false`). Su entorno no lleva secretos.
// La salida estándar es SOLO el canal del protocolo: se silencia `console` para que ningún aviso de una librería la ensucie.
import { leerPdf, motivoDeError, opcionesDeParser } from "./nucleoPdf.mjs";
import { FALLOS_HIJO, MENSAJE, SALTO_DE_LINEA, validarConfig } from "./protocoloPdf.mjs";

for (const k of ["log", "info", "warn", "error", "debug"]) console[k] = () => undefined;

const emitir = (obj) =>
  new Promise((resolve) => {
    process.stdout.write(`${JSON.stringify(obj)}\n`, () => resolve());
  });
const salir = async (codigo) => {
  // Se espera a que lo escrito se vacíe: con una salida grande por un pipe, salir antes la cortaría.
  await new Promise((resolve) => process.stdout.write("", () => resolve()));
  process.exit(codigo);
};

/** Lee la cabecera (una línea JSON con la configuración y el largo) y exactamente ese número de bytes. */
function leerEntrada() {
  return new Promise((resolve, reject) => {
    const trozos = [];
    let acumulado = 0;
    let cabecera = null;
    let resto = null;
    const intentar = () => {
      if (cabecera === null) {
        const junto = Buffer.concat(trozos);
        const i = junto.indexOf(SALTO_DE_LINEA);
        if (i < 0) return;
        try {
          cabecera = JSON.parse(junto.subarray(0, i).toString("utf8"));
          validarConfig(cabecera?.config);
          if (!Number.isSafeInteger(cabecera.bytes) || cabecera.bytes < 0 || cabecera.bytes > cabecera.config.bytesMax) throw new TypeError("entrada_invalida");
        } catch (e) {
          reject(e);
          return;
        }
        resto = junto.subarray(i + 1);
        trozos.length = 0;
        trozos.push(resto);
        acumulado = resto.length;
      }
      if (cabecera !== null && acumulado >= cabecera.bytes) {
        process.stdin.removeAllListeners("data");
        resolve({ config: cabecera.config, datos: Buffer.concat(trozos).subarray(0, cabecera.bytes) });
      }
    };
    process.stdin.on("data", (c) => {
      if (cabecera === null) trozos.push(c);
      else {
        trozos.push(c);
        acumulado += c.length;
      }
      intentar();
    });
    process.stdin.on("error", reject);
    process.stdin.on("end", () => reject(new TypeError("entrada_incompleta")));
  });
}

async function principal() {
  let PDFParse;
  try {
    ({ PDFParse } = await import("pdf-parse"));
  } catch {
    await emitir({ t: MENSAJE.NO_DISPONIBLE });
    return 1;
  }
  await emitir({ t: MENSAJE.LISTO });
  let entrada;
  try {
    entrada = await leerEntrada();
  } catch {
    return 1;
  }
  const parser = new PDFParse(opcionesDeParser(entrada.datos));
  try {
    const r = await leerPdf(parser, entrada.config);
    await emitir({ t: MENSAJE.RESULTADO, r });
    return 0;
  } catch (e) {
    const m = motivoDeError(e);
    if (m.tipo === "memoria") await emitir({ t: MENSAJE.FALLO, clase: FALLOS_HIJO.MEMORIA });
    else await emitir({ t: MENSAJE.RESULTADO, r: { ok: false, motivo: m.motivo } });
    return 0;
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

principal().then(salir, () => salir(1));
