// Texturas de materiales con el despiece a escala real: formato de pieza, junta y aparejo.
// La maqueta usa coordenadas de textura en metros, así que una pieza de 60 × 30 cm se ve de 60 × 30 cm.
import * as THREE from 'three';

export const APAREJOS = [
  { id: 'recto', nombre: 'A junta corrida' },
  { id: 'medio', nombre: 'Trabado a 1/2' },
  { id: 'tercio', nombre: 'Trabado a 1/3' },
  { id: 'continuo', nombre: 'Continuo (sin juntas)' }
];

const cacheImg = new Map();
function imagen(src) {
  if (!src) return null;
  if (cacheImg.has(src)) return cacheImg.get(src);
  const img = new Image();
  img.src = src;
  cacheImg.set(src, img);
  return img;
}

// Dibuja una celda que se repite (una o varias hiladas) y devuelve { canvas, anchoM, altoM }
export function dibujarCelda(mat, img) {
  const w = Math.max(1, mat.piezaAncho || 60) / 100; // m
  const h = Math.max(1, mat.piezaAlto || 60) / 100;  // m
  const j = Math.max(0, mat.junta ?? 2) / 1000;      // m
  const continuo = mat.aparejo === 'continuo';
  const filas = mat.aparejo === 'medio' ? 2 : mat.aparejo === 'tercio' ? 3 : 1;
  const cw = continuo ? w : w + j, ch = continuo ? h : (h + j) * filas;
  const pxm = Math.min(512 / cw, 512 / ch, 1024); // píxeles por metro (máx. 512 px por lado)
  const W = Math.max(8, Math.round(cw * pxm)), H = Math.max(8, Math.round(ch * pxm));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = continuo ? mat.color || '#cccccc' : mat.colorJunta || '#9a9a96';
  g.fillRect(0, 0, W, H);
  const pieza = (x, y, pw, ph, k) => {
    if (img && img.complete && img.naturalWidth) {
      // recorte "tipo cubrir" de la foto para cada pieza, con un pequeño desplazamiento para que no se repita igual
      const ar = pw / ph, iar = img.naturalWidth / img.naturalHeight;
      let sw = img.naturalWidth, sh = img.naturalHeight;
      if (iar > ar) sw = sh * ar; else sh = sw / ar;
      const sx = ((img.naturalWidth - sw) * ((k * 0.37) % 1)), sy = ((img.naturalHeight - sh) * ((k * 0.61) % 1));
      g.drawImage(img, sx, sy, sw, sh, x, y, pw, ph);
    } else {
      g.fillStyle = mat.color || '#d8d2c4';
      g.fillRect(x, y, pw, ph);
      // ligera variación de tono entre piezas para que se lea el despiece
      g.fillStyle = `rgba(${k % 2 ? 255 : 0},${k % 2 ? 255 : 0},${k % 2 ? 255 : 0},0.04)`;
      g.fillRect(x, y, pw, ph);
    }
  };
  if (continuo) {
    pieza(0, 0, W, H, 0);
  } else {
    const pw = w * pxm, ph = h * pxm, jp = j * pxm;
    let k = 0;
    for (let f = 0; f < filas; f++) {
      const off = filas === 1 ? 0 : (f * (cw * pxm)) / filas;
      const y = f * (ph + jp) + jp / 2;
      for (let x = -cw * pxm + off + jp / 2; x < W; x += pw + jp) pieza(x, y, pw, ph, k++);
    }
  }
  return { canvas: c, anchoM: cw, altoM: ch };
}

const cacheTex = new Map();
export function texturaMaterial(mat, alCargar) {
  const clave = [mat.id, mat.piezaAncho, mat.piezaAlto, mat.junta, mat.aparejo, mat.color, mat.colorJunta, mat.textura?.length, mat.textura?.slice(-40)].join('|');
  if (cacheTex.has(clave)) return cacheTex.get(clave);
  const img = imagen(mat.textura);
  const { canvas, anchoM, altoM } = dibujarCelda(mat, img);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / anchoM, 1 / altoM);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cacheTex.set(clave, tex);
  // Carga diferida: si la foto aún no está, se redibuja cuando llegue
  if (img && !img.complete) {
    img.addEventListener('load', () => {
      const r = dibujarCelda(mat, img);
      tex.image = r.canvas;
      tex.needsUpdate = true;
      alCargar?.();
    }, { once: true });
  }
  return tex;
}
