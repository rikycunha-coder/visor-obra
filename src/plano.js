// Convierte el archivo del plano (PDF o imagen) en una imagen nítida sobre la que trazar.
import * as pdfjs from 'pdfjs-dist';
import { comprimirImagen } from './util.js';

// el trabajador de PDF.js va como archivo propio (.js) para que lo sirva cualquier alojamiento
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.js', document.baseURI).href;
const LADO_MAX = 4000; // píxeles del lado mayor: suficiente para trazar con precisión sin agotar la tablet

export async function paginasPdf(file) {
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  return pdf;
}

export async function renderizarPagina(pdf, n = 1) {
  const page = await pdf.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const k = Math.min(6, LADO_MAX / Math.max(v1.width, v1.height));
  const vp = page.getViewport({ scale: k });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  // PNG conserva las líneas finas del plano; si pesa mucho pasamos a JPEG de alta calidad
  let src = c.toDataURL('image/png');
  if (src.length > 6e6) src = c.toDataURL('image/jpeg', 0.9);
  return { src, w: c.width, h: c.height };
}

export async function cargarPlano(file) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdf = await paginasPdf(file);
    const r = await renderizarPagina(pdf, 1);
    return { ...r, nombreArchivo: file.name, paginas: pdf.numPages };
  }
  if (/\.(dwg|dxf|ifc)$/i.test(file.name)) {
    throw new Error('Los archivos DWG, DXF e IFC todavía no se pueden abrir aquí. Saca un PDF desde AutoCAD con «Trazar» → «DWG to PDF» y súbelo.');
  }
  if (!file.type.startsWith('image/')) throw new Error('Sube el plano en PDF o como imagen (JPG o PNG).');
  const r = await comprimirImagen(file, LADO_MAX, 0.9);
  return { ...r, nombreArchivo: file.name, paginas: 1 };
}
