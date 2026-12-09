// Modelo de datos de la obra. Todo lo que el usuario traza se guarda en píxeles del plano;
// la escala calibrada (metros por píxel) convierte a metros. Si se recalibra, todo se ajusta solo.
import { uid, dist, areaPoligono } from './util.js';

export const CAPITULOS = [
  { id: 'estructura', nombre: 'Estructura' },
  { id: 'cerramientos', nombre: 'Cerramientos' },
  { id: 'tabiqueria', nombre: 'Tabiquería' },
  { id: 'pavimentos', nombre: 'Pavimentos' },
  { id: 'revestimientos', nombre: 'Revestimientos' },
  { id: 'falsos_techos', nombre: 'Falsos techos' },
  { id: 'carpinteria', nombre: 'Carpintería' },
  { id: 'instalaciones', nombre: 'Instalaciones' },
  { id: 'pintura', nombre: 'Pintura' }
];
export const nombreCapitulo = (id) => CAPITULOS.find((c) => c.id === id)?.nombre || id;

export const FASES_DEFECTO = ['Estructura', 'Cerramientos y tabiquería', 'Instalaciones', 'Acabados'];

// Tipos de muro que ofrece la herramienta (espesor en metros)
export const TIPOS_MURO = [
  { id: 'cerramiento', nombre: 'Cerramiento', espesor: 0.30, capitulo: 'cerramientos', fase: 'Cerramientos y tabiquería' },
  { id: 'tabique', nombre: 'Tabique', espesor: 0.10, capitulo: 'tabiqueria', fase: 'Cerramientos y tabiquería' },
  { id: 'estructural', nombre: 'Muro estructural', espesor: 0.25, capitulo: 'estructura', fase: 'Estructura' }
];
export const TIPOS_ZONA = [
  { id: 'pavimento', nombre: 'Pavimento', capitulo: 'pavimentos', cota: 0, fase: 'Acabados' },
  { id: 'falso_techo', nombre: 'Falso techo', capitulo: 'falsos_techos', cota: 2.6, fase: 'Acabados' }
];

export function nuevaObra(nombre = 'Obra nueva') {
  return {
    version: 1,
    id: uid('o'),
    nombre,
    creada: new Date().toISOString(),
    fases: [...FASES_DEFECTO],
    materiales: [],
    ralFavoritos: ['9010', '9016', '7016', '1013', '7035'],
    plantas: [nuevaPlanta('Planta baja')]
  };
}
export function nuevaPlanta(nombre) {
  return { id: uid('p'), nombre, cota: 0, altura: 2.7, plano: null, escala: null, calibracion: null, elementos: [] };
}

export const nuevoMuro = (a, b, tipo, altura) => ({
  id: uid('m'), tipo: 'muro', nombre: '', a, b,
  espesor: tipo.espesor, altura, capitulo: tipo.capitulo, fase: tipo.fase, tipoMuro: tipo.id,
  caras: { A: null, B: null }
});
export const nuevoHueco = (muroId, t0, clase) => ({
  id: uid('h'), tipo: 'hueco', nombre: '', muroId, t0, clase,
  ancho: clase === 'puerta' ? 0.82 : 1.2, alto: clase === 'puerta' ? 2.1 : 1.2, alfeizar: clase === 'puerta' ? 0 : 0.9,
  capitulo: 'carpinteria', fase: 'Acabados', caras: { marco: null }
});
export const nuevaZona = (puntos, tz, n) => ({
  id: uid('z'), tipo: 'zona', nombre: `${tz.nombre} ${n}`, puntos, tipoZona: tz.id,
  cota: tz.cota, capitulo: tz.capitulo, fase: tz.fase, caras: { sup: null }
});
export const nuevoForjado = (puntos, n) => ({
  id: uid('f'), tipo: 'forjado', nombre: `Forjado ${n}`, puntos, canto: 0.3,
  capitulo: 'estructura', fase: 'Estructura', caras: { sup: null }
});

export const etiquetaTipo = { muro: 'Muro', hueco: 'Hueco', zona: 'Zona', forjado: 'Forjado' };
export const etiquetaCara = { A: 'cara A', B: 'cara B', marco: 'carpintería', sup: 'superficie' };

export function nombreElemento(el, planta) {
  if (el.nombre) return el.nombre;
  const mismos = planta.elementos.filter((e) => e.tipo === el.tipo);
  const n = mismos.indexOf(el) + 1;
  if (el.tipo === 'hueco') return `${el.clase === 'puerta' ? 'Puerta' : 'Ventana'} ${n}`;
  if (el.tipo === 'muro') return `${TIPOS_MURO.find((t) => t.id === el.tipoMuro)?.nombre || 'Muro'} ${n}`;
  return `${etiquetaTipo[el.tipo]} ${n}`;
}

// ----- Medidas (en metros) -----
export const largoMuro = (m, esc) => dist(m.a, m.b) * esc;
export const huecosDe = (planta, muroId) => planta.elementos.filter((e) => e.tipo === 'hueco' && e.muroId === muroId);

export function medidas(el, planta) {
  const esc = planta.escala || 0;
  if (el.tipo === 'muro') {
    const L = largoMuro(el, esc);
    const huecos = huecosDe(planta, el.id).reduce((s, h) => s + h.ancho * h.alto, 0);
    const cara = Math.max(0, L * el.altura - huecos);
    return { largo: L, alto: el.altura, espesor: el.espesor, superficie: cara, texto: `${fmtM(L)} × ${fmtM(el.altura)} · e = ${fmtCm(el.espesor)}` };
  }
  if (el.tipo === 'hueco') return { largo: el.ancho, alto: el.alto, superficie: el.ancho * el.alto, texto: `${fmtM(el.ancho)} × ${fmtM(el.alto)}` };
  const a = areaPoligono(el.puntos) * esc * esc;
  const per = el.puntos.reduce((s, p, i) => s + dist(p, el.puntos[(i + 1) % el.puntos.length]), 0) * esc;
  return { superficie: a, texto: `perímetro ${fmtM(per)}` };
}
const fmtM = (v) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m';
const fmtCm = (v) => Math.round(v * 100) + ' cm';

// Lista de superficies a las que se puede aplicar un acabado (material o RAL)
export function superficies(planta) {
  const out = [];
  for (const el of planta.elementos) {
    const m = medidas(el, planta);
    for (const cara of Object.keys(el.caras || {})) {
      out.push({ id: `${el.id}:${cara}`, el, cara, nombre: `${nombreElemento(el, planta)} · ${etiquetaCara[cara]}`, m2: m.superficie, acabado: el.caras[cara] });
    }
  }
  return out;
}

// Parte un muro en dos por un punto (cuando otro muro acomete en T). Los huecos pasan al tramo que les toca.
export function partirMuro(planta, muroId, punto) {
  const i = planta.elementos.findIndex((e) => e.id === muroId);
  const m = planta.elementos[i];
  const esc = planta.escala;
  const L = dist(m.a, m.b);
  const t = ((punto[0] - m.a[0]) * (m.b[0] - m.a[0]) + (punto[1] - m.a[1]) * (m.b[1] - m.a[1])) / (L * L);
  if (t * L * esc < 0.2 || (1 - t) * L * esc < 0.2) return;
  const q = [m.a[0] + (m.b[0] - m.a[0]) * t, m.a[1] + (m.b[1] - m.a[1]) * t];
  const m2 = { ...m, id: uid('m'), nombre: '', a: q, caras: { ...m.caras } };
  planta.elementos.splice(i + 1, 0, m2);
  m.b = q;
  const corte = t * L * esc;
  for (const h of planta.elementos) if (h.tipo === 'hueco' && h.muroId === m.id && h.t0 >= corte - 0.01) { h.muroId = m2.id; h.t0 = Math.round((h.t0 - corte) * 100) / 100; }
}
