// PDF «bomba» SINTÉTICO solo para pruebas: un flujo de contenido comprimido (Flate) que se expande a ~`bytesExpandidos` bytes de operadores gráficos que pdf.js tiene que
// interpretar uno por uno (más lento que unos espacios). Compresión ~1 000:1. Sin datos reales.
import { deflateSync } from "node:zlib";

export function crearPdfBomba(bytesExpandidos: number): Buffer {
  const comprimido = deflateSync(Buffer.from("q Q ".repeat(Math.ceil(bytesExpandidos / 4)), "latin1"), { level: 9 });
  const partes: Buffer[] = [];
  const offsets: number[] = [];
  let largo = 0;
  const agregar = (b: Buffer | string) => {
    const x = typeof b === "string" ? Buffer.from(b, "latin1") : b;
    partes.push(x);
    largo += x.length;
  };
  const obj = (n: number, cuerpo: Buffer | string) => {
    offsets[n] = largo;
    agregar(`${n} 0 obj\n`);
    agregar(cuerpo);
    agregar("\nendobj\n");
  };
  agregar("%PDF-1.4\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << >> >>");
  obj(4, Buffer.concat([Buffer.from(`<< /Length ${comprimido.length} /Filter /FlateDecode >>\nstream\n`, "latin1"), comprimido, Buffer.from("\nendstream", "latin1")]));
  const xref = largo;
  agregar("xref\n0 5\n0000000000 65535 f \n");
  for (let n = 1; n <= 4; n++) agregar(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  agregar(`trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(partes);
}
