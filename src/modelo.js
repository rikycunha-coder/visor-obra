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
    fotos: [],
    visitas: [],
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
  id: uid('h'), tipo: 'hueco', nombre: '', muroId, t0, clase, codigo: '', persiana: false,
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

// Pilar: rectángulo centrado en un punto (medidas en metros), de suelo a techo
export const nuevoPilar = (centro, ancho, fondo, altura) => ({
  id: uid('pi'), tipo: 'pilar', nombre: '', centro, ancho, fondo, altura,
  capitulo: 'estructura', fase: 'Estructura', caras: { sup: null }
});
// Barandilla: línea quebrada (metros lineales)
export const nuevaBarandilla = (puntos, altura = 1.0) => ({
  id: uid('ba'), tipo: 'barandilla', nombre: '', puntos, altura,
  capitulo: 'carpinteria', fase: 'Acabados', caras: { sup: null }
});
// Escalera de un tramo: de «a» (arranque) a «b» (desembarco), con su ancho; sube la altura de la planta
export const nuevaEscalera = (a, b, ancho, altura) => ({
  id: uid('es'), tipo: 'escalera', nombre: '', a, b, ancho, altura,
  capitulo: 'estructura', fase: 'Estructura', caras: { sup: null }
});

export const etiquetaTipo = { muro: 'Muro', hueco: 'Hueco', zona: 'Zona', forjado: 'Forjado', pilar: 'Pilar', barandilla: 'Barandilla', escalera: 'Escalera' };
export const etiquetaCara = { A: 'cara A', B: 'cara B', marco: 'carpintería', sup: 'superficie', rodapie: 'rodapié', persiana: 'persiana' };

export function nombreElemento(el, planta) {
  if (el.nombre) return el.nombre;
  const mismos = planta.elementos.filter((e) => e.tipo === el.tipo);
  const n = mismos.indexOf(el) + 1;
  if (el.tipo === 'hueco') return el.codigo ? `${el.codigo} (${el.clase === 'puerta' ? 'puerta' : 'ventana'})` : `${el.clase === 'puerta' ? 'Puerta' : 'Ventana'} ${n}`;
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
  if (el.tipo === 'hueco') return { largo: el.ancho, alto: el.alto, superficie: el.ancho * el.alto, ml: el.ancho, ud: 1, texto: `${fmtM(el.ancho)} × ${fmtM(el.alto)}` };
  if (el.tipo === 'pilar') return { superficie: 2 * (el.ancho + el.fondo) * el.altura, ud: 1, ml: el.altura, volumen: el.ancho * el.fondo * el.altura, texto: `${fmtCm(el.ancho)} × ${fmtCm(el.fondo)} · h = ${fmtM(el.altura)}` };
  if (el.tipo === 'barandilla') {
    const L = el.puntos.reduce((s, p, i) => (i ? s + dist(el.puntos[i - 1], p) : 0), 0) * esc;
    return { largo: L, ml: L, superficie: L * el.altura, ud: 1, texto: `${fmtM(L)} · h = ${fmtM(el.altura)}` };
  }
  if (el.tipo === 'escalera') {
    const L = dist(el.a, el.b) * esc, n = peldanos(el);
    return { largo: L, superficie: L * el.ancho, ud: 1, ml: L, peldanos: n, texto: `${n} peldaños · ${fmtM(L)} × ${fmtM(el.ancho)}` };
  }
  const a = areaPoligono(el.puntos) * esc * esc;
  const per = el.puntos.reduce((s, p, i) => s + dist(p, el.puntos[(i + 1) % el.puntos.length]), 0) * esc;
  return { superficie: a, perimetro: per, ml: per, ud: 1, texto: `perímetro ${fmtM(per)}` };
}
// peldaños: contrahuella de unos 17,5 cm
export const peldanos = (el) => Math.max(2, Math.round(el.altura / 0.175));
const fmtM = (v) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m';
const fmtCm = (v) => Math.round(v * 100) + ' cm';

// Lista de superficies a las que se puede aplicar un acabado (material o RAL)
export function superficies(planta) {
  const out = [];
  for (const el of planta.elementos) {
    const m = medidas(el, planta);
    for (const cara of Object.keys(el.caras || {})) {
      // cantidad según la unidad: m² de superficie, metros lineales o unidades
      let q = { m2: m.superficie, ml: m.ml ?? 0, ud: m.ud ?? 1 };
      if (cara === 'rodapie') q = { m2: 0, ml: m.perimetro, ud: 1 };
      if (cara === 'persiana') q = { m2: m.superficie, ml: m.largo, ud: 1 };
      out.push({ id: `${el.id}:${cara}`, el, cara, nombre: `${nombreElemento(el, planta)} · ${etiquetaCara[cara]}`, ...q, acabado: el.caras[cara] });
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

// Cambiar el largo de un muro desde su inicio: el final se desplaza y los muros unidos a él le siguen
export function cambiarLargo(planta, muroId, largo) {
  const m = planta.elementos.find((e) => e.id === muroId);
  const esc = planta.escala;
  const L = dist(m.a, m.b);
  if (!m || !esc || L < 1e-6 || largo < 0.1) return;
  const viejo = [...m.b];
  const nb = [m.a[0] + (m.b[0] - m.a[0]) / L * largo / esc, m.a[1] + (m.b[1] - m.a[1]) / L * largo / esc];
  for (const e of planta.elementos) if (e.tipo === 'muro') for (const k of ['a', 'b']) {
    if (Math.abs(e[k][0] - viejo[0]) < 0.75 && Math.abs(e[k][1] - viejo[1]) < 0.75) e[k] = [...nb];
  }
  for (const h of planta.elementos) if (h.tipo === 'hueco' && h.muroId === m.id) h.t0 = Math.max(0, Math.min(h.t0, largo - h.ancho));
}

// Planta en la que se está trabajando (la obra guarda cuál es)
export const plantaActiva = (o) => o.plantas.find((p) => p.id === o.plantaActiva) || o.plantas[0];

// ----- Fase 2: estados con fecha y fotos de obra -----
export const ESTADOS = [
  { id: 'previsto', nombre: 'Previsto', color: '#9aa0a6' },
  { id: 'propuesto', nombre: 'Propuesto a la D.F.', color: '#ff8c00' },
  { id: 'aprobado', nombre: 'Aprobado', color: '#1e6fd9' },
  { id: 'pedido', nombre: 'Pedido', color: '#8e24aa' },
  { id: 'ejecucion', nombre: 'En ejecución', color: '#f2c200' },
  { id: 'terminado', nombre: 'Terminado', color: '#2e7d32' }
];
export const estadoInfo = (id) => ESTADOS.find((e) => e.id === id);
export const hoy = () => new Date().toISOString().slice(0, 10);
// Estado de una cara en una fecha: el último registrado hasta ese día (null si no hay)
export function estadoEn(el, cara, fecha) {
  const h = el?.estados?.[cara];
  if (!h?.length) return null;
  let r = null;
  for (const x of h) if (!fecha || x.fecha <= fecha) { if (!r || x.fecha >= r.fecha) r = x; }
  return r;
}
// Todas las fechas con algo (estados o fotos), ordenadas
export function fechasObra(obra) {
  const s = new Set();
  for (const p of obra.plantas) for (const e of p.elementos) for (const k in e.estados || {}) for (const x of e.estados[k]) s.add(x.fecha);
  for (const f of obra.fotos || []) s.add(f.fecha);
  return [...s].filter(Boolean).sort();
}
export const nuevaFoto = (src, w, h, fecha) => ({ id: uid('fo'), src, w, h, fecha, nota: '', plantaId: null, vista: null });

// ----- Fase 3: recintos, opciones A/B y aprobaciones -----
// Recinto (zona de pavimento) al que da una superficie, para agrupar la ficha por zonas
export function recintoDe(planta, el, cara) {
  const esc = planta.escala || 1;
  const zonas = planta.elementos.filter((e) => e.tipo === 'zona' && e.tipoZona === 'pavimento');
  const dentro = (p) => zonas.find((z) => puntoEnPoligonoM(p, z.puntos));
  if (el.tipo === 'zona') return el.tipoZona === 'pavimento' ? el : dentro(centroide(el.puntos)) || null;
  if (el.tipo === 'muro' || el.tipo === 'hueco') {
    const m = el.tipo === 'hueco' ? planta.elementos.find((x) => x.id === el.muroId) : el;
    if (!m) return null;
    const L = dist(m.a, m.b) || 1, n = [-(m.b[1] - m.a[1]) / L, (m.b[0] - m.a[0]) / L];
    const s = cara === 'B' ? -1 : 1, off = (m.espesor / 2 + 0.12) / esc;
    // en un hueco, el punto va sobre el propio hueco
    const t = el.tipo === 'hueco' ? (el.t0 + el.ancho / 2) / esc / L : 0.5;
    const c = [m.a[0] + (m.b[0] - m.a[0]) * t, m.a[1] + (m.b[1] - m.a[1]) * t];
    return dentro([c[0] + n[0] * off * s, c[1] + n[1] * off * s]) || (el.tipo === 'hueco' ? dentro([c[0] - n[0] * off, c[1] - n[1] * off]) : null) || null;
  }
  if (el.tipo === 'pilar') return dentro(el.centro) || null;
  if (el.tipo === 'escalera') return dentro([(el.a[0] + el.b[0]) / 2, (el.a[1] + el.b[1]) / 2]) || null;
  if (el.tipo === 'barandilla') return dentro(el.puntos[0]) || null;
  return null;
}
const centroide = (ps) => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
function puntoEnPoligonoM(p, ps) {
  let d = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const [xi, yi] = ps[i], [xj, yj] = ps[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}
export const APROBADOS = ['aprobado', 'pedido', 'ejecucion', 'terminado'];
// Última decisión de la D.F. sobre una superficie (en cualquier visita)
export function decisionDe(obra, elId, cara) {
  let r = null;
  for (const v of obra.visitas || []) for (const d of v.decisiones) if (d.elId === elId && d.cara === cara && (!r || d.cuando > r.cuando)) r = { ...d, visita: v };
  return r;
}
