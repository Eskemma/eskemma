/**
 * scripts/desbloquear-freno-pdf.ts
 * 1a-1c-2 (H-V170): levanta A MANO el freno por persona a los PDF (`documentosFreno/{uid}`) cuando una persona legítima quedó bloqueada y no se quiere esperar a que el más viejo de sus
 * 3 golpes cumpla 24 horas. Usa Firebase REAL (Admin SDK): léelo antes de correrlo.
 *
 * SOLO LISTA POR DEFECTO (no escribe nada). Los identificadores se muestran SIEMPRE ENMASCARADOS (2 primeros y 2 últimos caracteres).
 *   npx tsx scripts/desbloquear-freno-pdf.ts                       lista quién tiene golpes y quién está bloqueada
 *   npx tsx scripts/desbloquear-freno-pdf.ts --desbloquear=2       elige la fila 2 de la lista (o `--uid={uid}` con el id completo) y PIDE ESCRIBIR la frase exacta
 *   --simular     con --desbloquear/--uid: muestra qué escribiría, sin escribir ni pedir confirmación
 *
 * Escribe SOLO `{ golpes: [], desbloqueadoEnMs }` en ESE documento (no lo borra). Relee el documento y escribe en UNA transacción: aborta (sin escribir) si cambió desde que se listó. Sin frase exacta, no hace nada.
 */
import * as dotenv from "dotenv";
import * as path from "path";
import * as readline from "readline";
dotenv.config({ path: path.resolve(__dirname, "../.env") });

import { COLECCION_FRENO, confirmacionValida, desbloquearEnTransaccion, elegirObjetivo, formatearFilaFreno, resumirFreno, type FrenoLeido } from "../lib/moddulo/documentos/frenoAdmin";

const arg = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const tieneFlag = (n: string) => process.argv.includes(`--${n}`);
const salir = (code: number) => new Promise<never>(() => process.stdout.write("", () => process.exit(code)));
const preguntar = (texto: string) =>
  new Promise<string>((res) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(texto, (r) => {
      rl.close();
      res(r);
    });
  });

async function main(): Promise<void> {
  const { adminDb } = await import("../lib/firebase-admin");
  const leer = async (): Promise<FrenoLeido[]> => (await adminDb.collection(COLECCION_FRENO).limit(500).get()).docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as FrenoLeido);
  const ahora = Date.now();
  const docs = await leer();
  const filas = resumirFreno(docs, ahora);
  console.log(`documentosFreno: ${docs.length} documento(s) con marcas (se muestran ids enmascarados)`);
  for (const f of filas) console.log(formatearFilaFreno(f));

  const n = arg("desbloquear");
  const uid = arg("uid");
  if (n === undefined && uid === undefined) {
    console.log("Solo se listó: no se escribió nada. Para desbloquear a alguien: --desbloquear=<n> (o --uid={uid}).");
    await salir(0);
  }
  const plan = elegirObjetivo(docs, uid !== undefined ? { uid } : { n: Number(n) });
  if (!plan.ok) {
    console.log(`No se puede elegir a quién desbloquear (${plan.razon}). No se escribió nada.`);
    await salir(1);
    return;
  }
  console.log(`\nSe desbloquearía a: id=${plan.idEnmascarado}`);
  console.log(`Se escribiría: ${JSON.stringify({ golpes: [], desbloqueadoEnMs: "<ahora>" })} (el documento NO se borra)`);
  if (tieneFlag("simular")) {
    console.log("SIMULACIÓN: no se escribió nada.");
    await salir(0);
  }
  if (!process.stdin.isTTY) {
    console.log("Se necesita una terminal interactiva para pedir la confirmación escrita. No se escribió nada.");
    await salir(1);
  }
  const escrito = await preguntar(`Para confirmar, escribe EXACTAMENTE esto y pulsa Enter:\n${plan.frase}\n> `);
  if (!confirmacionValida(escrito, plan.frase)) {
    console.log("La frase no coincide. No se escribió nada.");
    await salir(1);
  }
  // UNA transacción: relee, compara la huella con lo que se listó y solo entonces escribe (nada se pisa entre la lectura y la escritura).
  const antes = docs.find((d) => d.id === plan.id);
  const r = await desbloquearEnTransaccion(adminDb as never, plan.id, antes?.golpes, Date.now());
  if (r !== "desbloqueado") {
    console.log("El documento cambió desde que se listó (o ya no existe). No se escribió nada: vuelve a listar.");
    await salir(1);
  }
  console.log(`Listo: id=${plan.idEnmascarado} desbloqueada.`);
  await salir(0);
}
main().catch(async (e) => {
  console.log(`error clase=${(e as { name?: string } | null)?.name ?? "desconocida"}`);
  await salir(1);
});
