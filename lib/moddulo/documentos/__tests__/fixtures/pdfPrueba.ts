// lib/moddulo/documentos/__tests__/fixtures/pdfPrueba.ts
// Escritor de PDF SOLO PARA PRUEBAS (sintético; sin red ni disco): páginas con texto o en blanco (como un escaneo sin capa de texto) y, opcionalmente,
// cifrado estándar RC4 de 40 bits (R=2) con contraseña de usuario y/o de propietario, para ejercitar los dos casos de «protegido».
import { createHash } from "node:crypto";

const PAD = Buffer.from("28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A", "hex");

function rc4(llave: Buffer, datos: Buffer): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + llave[i % llave.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = Buffer.alloc(datos.length);
  for (let k = 0, i = 0, j = 0; k < datos.length; k++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    out[k] = datos[k] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}
const md5 = (...b: Buffer[]) => createHash("md5").update(Buffer.concat(b)).digest();
const rellenar = (pw: string) => Buffer.concat([Buffer.from(pw, "latin1"), PAD]).subarray(0, 32);

export interface OpcionesPdfPrueba {
  /** Una cadena por página; "" = página en blanco (sin texto). */
  paginas: string[];
  /** Con `usuario` el PDF pide contraseña para abrirse; con solo `propietario` se abre solo y la contraseña solo cambia permisos. */
  cifrado?: { usuario?: string; propietario: string };
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

function contenido(texto: string): Buffer {
  if (texto === "") return Buffer.from("q Q\n", "latin1"); // sin operadores de texto, como una imagen que no se dibuja
  const lineas = texto.match(/[\s\S]{1,90}/g) ?? [texto];
  const ops = lineas.map((l) => `(${esc(l)}) Tj T*`).join("\n");
  return Buffer.from(`BT /F1 10 Tf 40 750 Td 12 TL\n${ops}\nET\n`, "latin1");
}

export function crearPdf(op: OpcionesPdfPrueba): Buffer {
  const n = op.paginas.length;
  const id0 = Buffer.from("0123456789abcdef0123456789abcdef", "hex");
  let llave: Buffer | null = null;
  let objEncrypt = "";
  if (op.cifrado) {
    const usuario = op.cifrado.usuario ?? "";
    const O = rc4(md5(rellenar(op.cifrado.propietario || usuario)).subarray(0, 5), rellenar(usuario));
    const P = Buffer.from([0xfc, 0xff, 0xff, 0xff]); // -4: todos los permisos
    llave = md5(rellenar(usuario), O, P, id0).subarray(0, 5);
    const U = rc4(llave, PAD);
    objEncrypt = `<< /Filter /Standard /V 1 /R 2 /O <${O.toString("hex")}> /U <${U.toString("hex")}> /P -4 >>`;
  }
  const claveObj = (num: number) => md5(llave!, Buffer.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, 0, 0])).subarray(0, Math.min(llave!.length + 5, 16));

  const kids = op.paginas.map((_, i) => `${4 + 2 * i} 0 R`).join(" ");
  const objs: Buffer[] = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"),
    Buffer.from(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`),
    Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
  ];
  op.paginas.forEach((t, i) => {
    objs.push(Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`));
    let datos = contenido(t);
    if (llave) datos = rc4(claveObj(5 + 2 * i), datos);
    objs.push(Buffer.concat([Buffer.from(`<< /Length ${datos.length} >>\nstream\n`), datos, Buffer.from("\nendstream")]));
  });
  if (op.cifrado) objs.push(Buffer.from(objEncrypt));

  const partes: Buffer[] = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  const offsets: number[] = [];
  let pos = partes[0].length;
  objs.forEach((o, i) => {
    offsets.push(pos);
    const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from("\nendobj\n")]);
    partes.push(b);
    pos += b.length;
  });
  const xref = [`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)].join("");
  const trailer = `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R${op.cifrado ? ` /Encrypt ${objs.length} 0 R` : ""} /ID [<${id0.toString("hex")}> <${id0.toString("hex")}>] >>\nstartxref\n${pos}\n%%EOF\n`;
  partes.push(Buffer.from(xref + trailer, "latin1"));
  return Buffer.concat(partes);
}
