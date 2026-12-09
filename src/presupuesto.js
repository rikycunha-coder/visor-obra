// Importar partidas y materiales desde el presupuesto: formato FIEBDC-3 (.bc3, el que exportan
// Presto, Arquímedes, TCQ…) o una hoja Excel/CSV con columnas código, unidad y resumen.
import * as XLSX from 'xlsx';

const normUd = (u) => {
  const s = String(u || '').trim().toLowerCase().replace('²', '2').replace('³', '3');
  if (['m2', 'm²'].includes(s)) return 'm²';
  if (['m', 'ml', 'm.l.'].includes(s)) return 'ml';
  if (['m3'].includes(s)) return 'm³';
  if (['u', 'ud', 'uds', 'un', 'unidad', 'ut', 'ut.', 'u.', 'unitat'].includes(s)) return 'ud';
  if (['kg'].includes(s)) return 'kg';
  return s || '';
};

// Deducir tipo y formato de pieza a partir del texto de la partida
const TIPOS = [
  [/porcel|gres|cer[aá]mic|azulej|alicat|baldos|rajol|enrajol/i, 'Baldosa cerámica'],
  [/m[aá]rmol|granit|piedra|pedra|pizarra|pissarra|caliza/i, 'Piedra natural'],
  [/tarima|parquet|madera|fusta natural|roble|roure|haya/i, 'Madera'],
  [/laminad|vin[ií]lic|pvc|linóleo|linoleo/i, 'Laminado / vinílico'],
  [/pintura|pl[aá]stic|esmalt|temple|lacad/i, 'Pintura'],
  [/ladrillo|totx|f[aá]brica|bloque|\bbloc\b/i, 'Fábrica vista'],
  [/monocapa|morter|enfoscad|revoco|arrebos|microcemento|formig[oó] polit|yeso|guix|enguixat|guarnecid/i, 'Mortero / continuo'],
  [/placa|plaques|pladur|cart[oó]n.yeso|panel|falso techo|cel ras|fals sostre|extradoss|trasdos|xapa|michelin/i, 'Placa / panel'],
  [/alumini|pvc|carpinter|fusteria|ventana|finestr|puerta|porta|persian/i, 'Carpintería']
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

// Lee una hoja Excel de presupuesto o de mediciones con formato libre: busca la fila de cabecera
// (en castellano o catalán), entiende códigos en columnas de capítulo/subcapítulo y códigos en una
// fila y el texto en la siguiente. Lee todas las hojas del libro.
const RE = {
  ud: /^(ut\.?|u\.?|ud\.?|uds\.?|unitat|unidad|unid\.?)$/i,
  desc: /t[ií]tol|titulo|título|resum|resumen|descripci|concepte|concepto|nombre|denominaci/i,
  cant: /quant|cantidad|medici|amidament|med\.?$/i,
  cod: /^(codi|c[oó]digo|cod\.?|n[uú]m\.?|n[ºo°]\.?|partida|ref\.?)$/i,
  cap: /cap[ií]t?ol|cap[ií]tulo/i,
  tipo: /^(tipus|tipo|nat\.?|naturaleza)$/i
};
const IGNORAR_UD = new Set(['pa', 'p.a.', 'mes', 'cap', 'nt', 'h', '%', 'pa.']);
const numero = (v) => {
  if (typeof v === 'number') return v;
  const t = String(v || '').trim().replace(/\s/g, '');
  if (!t) return null;
  const n = parseFloat(/,\d{1,3}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};
const pareceCodigo = (t) => /^(\d+(\.\d+)*\.?|[A-Z]{1,6}[-_]?\d+[A-Za-z0-9.]*|cap[ií]t?ol\s+n[uú]m\.?\s*\d+:?)$/i.test(String(t).trim());

function leerUnaHoja(filas, nombreHoja) {
  // 1) cabecera
  let h = -1, col = {};
  for (let i = 0; i < Math.min(filas.length, 25) && h < 0; i++) {
    const f = filas[i].map((c) => String(c).trim());
    const iu = f.findIndex((c) => RE.ud.test(c));
    const id = f.findIndex((c) => RE.desc.test(c));
    if (iu >= 0 && id >= 0) {
      h = i;
      const descs = f.map((c, k) => (RE.desc.test(c) ? k : -1)).filter((k) => k >= 0);
      col = {
        ud: iu, desc: descs[0], texto: descs[1] ?? -1,
        cant: f.findIndex((c) => RE.cant.test(c)),
        tipo: f.findIndex((c) => RE.tipo.test(c)),
        cods: f.map((c, k) => (RE.cod.test(c) || RE.cap.test(c) ? k : -1)).filter((k) => k >= 0 && k < descs[0])
      };
      if (!col.cods.length) col.cods = [0];
    }
  }
  if (h < 0) return [];
  const out = [];
  let codPendiente = '', capitulo = '', ultima = null;
  const capitulos = new Map(); // código -> título
  for (const f of filas.slice(h + 1)) {
    const celda = (k) => (k >= 0 ? String(f[k] ?? '').trim() : '');
    let codigo = '';
    for (const k of col.cods) if (celda(k)) codigo = celda(k);
    let desc = celda(col.desc);
    // En algunas hojas el texto va en una columna vacía de cabecera entre el código y la unidad
    if (!desc) for (let k = col.cods.at(-1) + 1; k < col.ud; k++) if (celda(k)) { desc = celda(k); break; }
    const udBruta = celda(col.ud);
    const ud = normUd(udBruta);
    const tipo = celda(col.tipo).toLowerCase();
    if (/^(sub)?total/i.test(desc) || /^(sub)?total/i.test(codigo)) continue;
    if (!desc && codigo && !udBruta) { codPendiente = codigo; continue; }
    if (!desc) continue;
    const esCapitulo = /cap[ií]t/i.test(tipo) || (!udBruta && (codigo || /^cap[ií]t?ol/i.test(codigo)));
    if (esCapitulo) {
      const nivel = /^cap[ií]t?ol/i.test(codigo) ? 1 : (codigo.match(/\./g) || []).length + 1;
      if (nivel === 1 || !capitulo) capitulo = desc;
      if (codigo) capitulos.set(codigo, desc);
      codPendiente = '';
      continue;
    }
    if (!udBruta) {
      // fila de texto largo de la partida anterior (o de cierre): se guarda como descripción
      if (ultima && !codigo && desc !== ultima.codigo && desc.length > ultima.resumen.length / 2) ultima.texto ||= desc;
      continue;
    }
    if (!codigo) codigo = codPendiente;
    codPendiente = '';
    if (!ud || IGNORAR_UD.has(udBruta.toLowerCase())) { ultima = null; continue; }
    // capítulo principal por el primer número del código, si lo conocemos
    const raiz = codigo.split('.')[0];
    const cap = capitulos.get(raiz) || capitulo || 'Sin capítulo';
    ultima = {
      codigo: codigo || `${nombreHoja}-${out.length + 1}`, ud, resumen: desc.replace(/\s+/g, ' '), texto: celda(col.texto),
      capitulo: cap, hoja: nombreHoja, clase: 'Partida', cantidad: numero(f[col.cant])
    };
    out.push(ultima);
  }
  return out;
}

export function leerHoja(buffer) {
  const wb = XLSX.read(buffer, { type: 'array' });
  const out = [];
  const vistos = new Set();
  for (const n of wb.SheetNames) {
    const filas = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' });
    for (const r of leerUnaHoja(filas, n)) {
      // los códigos se repiten entre hojas: los distinguimos con el nombre de la hoja
      let k = r.codigo;
      if (vistos.has(k)) k = `${n.slice(0, 4)}·${r.codigo}`;
      vistos.add(k);
      out.push({ ...r, codigo: k });
    }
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
