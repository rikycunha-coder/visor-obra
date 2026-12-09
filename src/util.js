// Utilidades generales: identificadores, formato de números en español y medidas.
export const uid = (p = 'e') => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

const nf = (d) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmt = (n, d = 2) => (Number.isFinite(n) ? nf(d).format(n) : '—');
export const fm = (m) => fmt(m, 2) + ' m';
export const fm2 = (m2) => fmt(m2, 2) + ' m²';
export const parseNum = (s) => {
  if (typeof s === 'number') return s;
  const v = parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
};
export const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// Área de un polígono (fórmula del lazo), en las unidades al cuadrado de los puntos
export const areaPoligono = (pts) => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
};
export const perimetro = (pts) => pts.reduce((s, p, i) => s + dist(p, pts[(i + 1) % pts.length]), 0);

// Distancia de un punto a un segmento y parámetro t (0..1) del punto más cercano
export const proyectar = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy || 1;
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
  t = Math.max(0, Math.min(1, t));
  const q = [a[0] + t * dx, a[1] + t * dy];
  return { t, q, d: dist(p, q) };
};

export const puntoEnPoligono = (p, pts) => {
  let dentro = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
};

// Comprime una imagen (File/Blob/dataURL) a un lado máximo y calidad dadas. Devuelve dataURL.
export async function comprimirImagen(src, maxLado = 1280, calidad = 0.82, tipo = 'image/jpeg') {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    const img = await cargarImagen(url);
    const k = Math.min(1, maxLado / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d');
    if (tipo === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, 0, 0, c.width, c.height);
    return { src: c.toDataURL(tipo, calidad), w: c.width, h: c.height };
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url);
  }
}
export const cargarImagen = (url) => new Promise((res, rej) => {
  const i = new Image();
  i.onload = () => res(i);
  i.onerror = () => rej(new Error('No se pudo leer la imagen'));
  i.src = url;
});
