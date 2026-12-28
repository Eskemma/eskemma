// RUTA TEMPORAL (vista-previa-diag; se elimina en el corte que registre las mediciones). PDF sintéticos generados en memoria para medir el lector aislado dentro de una vista previa de
// Vercel. Sin archivos del repo ni de nadie, sin datos reales, determinísticos. SOLO SERVIDOR (usa node:zlib).
import { deflateSync } from "node:zlib";

/** Arma un PDF mínimo válido (tabla xref incluida) con los objetos numerados desde 1. */
function armarPdf(objetos: (Buffer | string)[], raiz = 1): Buffer {
  const partes: Buffer[] = [];
  const offsets: number[] = [];
  let largo = 0;
  const agregar = (b: Buffer | string) => {
    const x = typeof b === "string" ? Buffer.from(b, "latin1") : b;
    partes.push(x);
    largo += x.length;
  };
  agregar("%PDF-1.4\n");
  objetos.forEach((o, i) => {
    offsets[i + 1] = largo;
    agregar(`${i + 1} 0 obj\n`);
    agregar(o);
    agregar("\nendobj\n");
  });
  const xref = largo;
  agregar(`xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`);
  for (let n = 1; n <= objetos.length; n++) agregar(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  agregar(`trailer\n<< /Size ${objetos.length + 1} /Root ${raiz} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(partes);
}

const flujo = (dic: string, datos: Buffer): Buffer => Buffer.concat([Buffer.from(`<< ${dic} /Length ${datos.length} >>\nstream\n`, "latin1"), datos, Buffer.from("\nendstream", "latin1")]);

const PALABRAS = ["territorio", "analisis", "campana", "municipio", "estrategia", "presupuesto", "agenda", "diagnostico", "indicador", "periodo"];
const lineaDeTexto = (pagina: number, linea: number): string => {
  let s = "";
  for (let i = 0; s.length < 85; i++) s += `${PALABRAS[(pagina * 7 + linea * 3 + i) % PALABRAS.length]} `;
  return s.trim();
};

/** PDF con `paginas` páginas de texto (40 líneas de ~85 caracteres cada una). */
export function crearPdfTexto(paginas: number): Buffer {
  const n = Math.max(1, Math.floor(paginas));
  // 1 catálogo, 2 páginas, 3 fuente, luego por página: objeto de página y su contenido.
  const kids = Array.from({ length: n }, (_, i) => `${4 + i * 2} 0 R`).join(" ");
  const objetos: (Buffer | string)[] = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (let p = 0; p < n; p++) {
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + p * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    const lineas = Array.from({ length: 40 }, (_, l) => `(${lineaDeTexto(p, l)}) Tj T*`).join("\n");
    objetos.push(flujo("", Buffer.from(`BT /F1 10 Tf 12 TL 40 760 Td\n${lineas}\nET`, "latin1")));
  }
  return armarPdf(objetos);
}

/** Bytes pseudoaleatorios deterministas (generador congruencial): una «foto» que casi no se comprime, como un escaneo real. */
function ruido(n: number, semilla: number): Buffer {
  const b = Buffer.alloc(n);
  let x = (semilla * 2654435761) >>> 0;
  for (let i = 0; i < n; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    b[i] = x >>> 24;
  }
  return b;
}

/** PDF «escaneado»: `paginas` páginas que son solo una imagen (sin capa de texto), una imagen distinta por página. */
export function crearPdfEscaneado(paginas: number, ancho = 600, alto = 800): Buffer {
  const n = Math.max(1, Math.floor(paginas));
  const kids = Array.from({ length: n }, (_, i) => `${3 + i * 3} 0 R`).join(" ");
  const objetos: (Buffer | string)[] = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`];
  for (let p = 0; p < n; p++) {
    // página (3+3p), contenido (4+3p), imagen (5+3p)
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + p * 3} 0 R /Resources << /XObject << /Im0 ${5 + p * 3} 0 R >> >> >>`);
    objetos.push(flujo("", Buffer.from("q 612 0 0 792 0 0 cm /Im0 Do Q", "latin1")));
    objetos.push(flujo(`/Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, deflateSync(ruido(ancho * alto, p + 1))));
  }
  return armarPdf(objetos);
}
