// Importar partidas y materiales desde el presupuesto: formato FIEBDC-3 (.bc3, el que exportan
// Presto, Arquímedes, TCQ…) o una hoja Excel/CSV con columnas código, unidad y resumen.
import * as XLSX from 'xlsx';

const normUd = (u) => {
  const s = String(u || '').trim().toLowerCase().replace('²', '2').replace('³', '3');
  if (['m2', 'm²'].includes(s)) return 'm²';
  if (['m', 'ml', 'm.l.'].includes(s)) return 'ml';
  if (['m3'].includes(s)) return 'm³';
  if (['u', 'ud', 'uds', 'un', 'unidad'].includes(s)) return 'ud';
  return s || '';
};

// Deducir tipo y formato de pieza a partir del texto de la partida
const TIPOS = [
  [/porcel|gres|cer[aá]mic|azulej|alicat|baldos/i, 'Baldosa cerámica'],
  [/m[aá]rmol|granito|piedra|pizarra|caliza/i, 'Piedra natural'],
  [/tarima|parquet|madera|roble|haya/i, 'Madera'],
  [/laminad|vin[ií]lic|pvc|linóleo|linoleo/i, 'Laminado / vinílico'],
  [/pintura|pl[aá]stic|esmalte|temple|lacad/i, 'Pintura'],
  [/monocapa|mortero|enfoscad|revoco|microcemento|yeso|guarnecid/i, 'Mortero / continuo'],
  [/placa|pladur|cart[oó]n.yeso|panel|falso techo/i, 'Placa / panel'],
  [/ladrillo|f[aá]brica|bloque/i, 'Fábrica vista'],
  [/aluminio|pvc|carpinter|ventana|puerta/i, 'Carpintería']
];
export const TIPOS_MATERIAL = ['Baldosa cerámica', 'Piedra natural', 'Madera', 'Laminado / vinílico', 'Pintura', 'Mortero / continuo', 'Placa / panel', 'Fábrica vista', 'Carpintería', 'Otro'];
export const COLOR_TIPO = {
  'Baldosa cerámica': '#d9d3c7', 'Piedra natural': '#cfc6b6', Madera: '#b88a5a', 'Laminado / vinílico': '#a98b6d', Pintura: '#f1efe8',
  'Mortero / continuo': '#d6d2ca', 'Placa / panel': '#ecebe6', 'Fábrica vista': '#a5553a', Carpintería: '#3b3f43', Otro: '#cccccc'
};
export function deducir(texto) {
  const tipo = TIPOS.find(([re]) => re.test(texto))?.[1] || 'Otro';
  const f = texto.match(/(\d{1,3}(?:[.,]\d)?)\s*[x×]\s*(\d{1,3}(?:[.,]\d)?)\s*(cm|mm)?/i);
  let ancho = null, alto = null;
  if (f) {
    const k = f[3]?.toLowerCase() === 'mm' ? 0.1 : 1;
    ancho = parseFloat(f[1].replace(',', '.')) * k;
    alto = parseFloat(f[2].replace(',', '.')) * k;
    if (ancho > 300 || alto > 300) { ancho = alto = null; }
  }
  const continuo = ['Pintura', 'Mortero / continuo'].includes(tipo);
  return { tipo, piezaAncho: ancho || (continuo ? 100 : tipo === 'Madera' ? 120 : 60), piezaAlto: alto || (continuo ? 100 : tipo === 'Madera' ? 20 : 60), aparejo: continuo ? 'continuo' : tipo === 'Madera' || tipo === 'Fábrica vista' ? 'medio' : 'recto' };
}

export function leerBC3(texto) {
  const conceptos = new Map(), textos = new Map(), padre = new Map();
  for (const reg of texto.split('~')) {
    const campos = reg.split('|');
    const tipo = campos[0]?.trim();
    if (tipo === 'C') {
      const codigo = campos[1].split('\\')[0].trim();
      conceptos.set(codigo, { codigo, ud: campos[2]?.trim(), resumen: campos[3]?.trim(), precio: parseFloat(campos[4]?.split('\\')[0]) || null, tipoC: campos[6]?.trim() });
    } else if (tipo === 'T') {
      textos.set(campos[1].trim(), campos[2]?.trim());
    } else if (tipo === 'D') {
      const p = campos[1].trim();
      const hijos = (campos[2] || '').split('\\');
      for (let i = 0; i < hijos.length; i += 3) if (hijos[i]) padre.set(hijos[i].trim(), p);
    }
  }
  const capituloDe = (codigo) => {
    let p = padre.get(codigo), guard = 0;
    while (p && guard++ < 20) {
      if (p.endsWith('#') && !p.endsWith('##')) return conceptos.get(p)?.resumen || p.replace(/#/g, '');
      p = padre.get(p);
    }
    return 'Sin capítulo';
  };
  const out = [];
  for (const c of conceptos.values()) {
    if (c.codigo.endsWith('#') || !c.resumen) continue;
    const ud = normUd(c.ud);
    if (!ud) continue;
    // Partidas: tienen descomposición o cuelgan de un capítulo. Materiales simples: tipo 3 en FIEBDC.
    const esPartida = [...padre.values()].includes(c.codigo) || (padre.get(c.codigo) || '').endsWith('#');
    const esMaterial = c.tipoC === '3';
    if (!esPartida && !esMaterial) continue;
    out.push({ codigo: c.codigo, ud, resumen: c.resumen, texto: textos.get(c.codigo) || '', capitulo: capituloDe(c.codigo), clase: esPartida ? 'Partida' : 'Material', precio: c.precio });
  }
  return out;
}

export function leerHoja(buffer) {
  const wb = XLSX.read(buffer, { type: 'array' });
  const filas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
  if (!filas.length) return [];
  const cab = filas[0].map((h) => String(h).toLowerCase());
  const col = (...nombres) => cab.findIndex((h) => nombres.some((n) => h.includes(n)));
  let ic = col('código', 'codigo', 'cod'), iu = col('ud', 'unidad', 'uds'), ir = col('resumen', 'descrip', 'nombre', 'concepto'), ik = col('capítulo', 'capitulo');
  let inicio = 1;
  if (ic < 0 && iu < 0 && ir < 0) { ic = 0; iu = 1; ir = 2; inicio = 0; }
  const out = [];
  let capActual = 'Sin capítulo';
  for (const f of filas.slice(inicio)) {
    const resumen = String(f[ir] ?? '').trim();
    const ud = normUd(f[iu]);
    if (!resumen) continue;
    if (!ud) { capActual = resumen; continue; } // fila sin unidad = título de capítulo
    out.push({ codigo: String(f[ic] ?? '').trim(), ud, resumen, texto: '', capitulo: ik >= 0 ? String(f[ik]).trim() || capActual : capActual, clase: 'Partida' });
  }
  return out;
}

export async function leerPresupuesto(file) {
  if (/\.bc3$/i.test(file.name)) {
    const buf = await file.arrayBuffer();
    // Los BC3 suelen ir en ANSI (Windows-1252); si declara UTF-8 lo respetamos
    let txt = new TextDecoder('windows-1252').decode(buf);
    if (/~V\|[^~]*UTF-?8/i.test(txt)) txt = new TextDecoder('utf-8').decode(buf);
    return leerBC3(txt);
  }
  if (/\.(xlsx|xls|csv|ods)$/i.test(file.name)) return leerHoja(await file.arrayBuffer());
  throw new Error('Formato no reconocido. Usa un archivo .bc3 del presupuesto o una hoja Excel/CSV.');
}
