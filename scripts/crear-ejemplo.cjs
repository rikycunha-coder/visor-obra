// Toma la obra exportada por la prueba automática y le pone nombres, materiales y acabados de ejemplo.
const fs = require('fs');
const datos = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const o = datos.obra;
o.nombre = 'Vivienda tipo (ejemplo)';
const pl = o.plantas[0];
const esc = pl.escala;
const pxmm = 4000 / 420, K = pxmm * 20, O = [80 * pxmm, 60 * pxmm];
const aM = (p) => [(p[0] - O[0]) / K, (p[1] - O[1]) / K];
const id = (s) => 'mat_' + s;
o.materiales = [
  { id: id('porc'), nombre: 'Porcelánico rectificado gris perla 60×60', tipo: 'Baldosa cerámica', fabricante: 'Por definir', referencia: 'GP-6060', piezaAncho: 60, piezaAlto: 60, junta: 2, aparejo: 'recto', acabado: 'Mate', color: '#c9c5bd', colorJunta: '#a7a39b', textura: null, unidad: 'm²', partida: '04.01 Pavimento porcelánico rectificado 60x60 cm gris', codigoPartida: '04.01' },
  { id: id('tarima'), nombre: 'Tarima flotante roble natural 120×20', tipo: 'Madera', fabricante: 'Por definir', referencia: 'RB-1220', piezaAncho: 120, piezaAlto: 20, junta: 1, aparejo: 'tercio', acabado: 'Barniz mate', color: '#b98b5b', colorJunta: '#7a5a3a', textura: null, unidad: 'm²', partida: '04.03 Tarima flotante roble 120x20 cm', codigoPartida: '04.03' },
  { id: id('alic'), nombre: 'Alicatado gres blanco mate 30×60', tipo: 'Baldosa cerámica', fabricante: 'Por definir', referencia: 'BM-3060', piezaAncho: 60, piezaAlto: 30, junta: 2, aparejo: 'medio', acabado: 'Mate', color: '#f1efe9', colorJunta: '#c8c5bd', textura: null, unidad: 'm²', partida: '04.02 Alicatado baño gres 30x60 cm blanco mate', codigoPartida: '04.02' },
  { id: id('mono'), nombre: 'Monocapa raspado blanco roto', tipo: 'Mortero / continuo', fabricante: 'Por definir', referencia: '', piezaAncho: 100, piezaAlto: 100, junta: 0, aparejo: 'continuo', acabado: 'Raspado', color: '#e9e4d8', colorJunta: '#9a9a96', textura: null, unidad: 'm²', partida: '', codigoPartida: '' }
];
const zonas = pl.elementos.filter((e) => e.tipo === 'zona');
const nombres = ['Salón-comedor', 'Dormitorio', 'Baño', 'Cocina', 'Falso techo baño'];
zonas.forEach((z, i) => { z.nombre = nombres[i] || z.nombre; });
zonas[0].caras.sup = { tipo: 'material', id: id('tarima') };
zonas[1].caras.sup = { tipo: 'material', id: id('tarima') };
zonas[2].caras.sup = { tipo: 'material', id: id('porc') };
zonas[3].caras.sup = { tipo: 'material', id: id('porc') };
if (zonas[4]) zonas[4].caras.sup = { tipo: 'ral', ral: '9010' };
const enBano = ([x, y]) => x > 0.3 && x < 3.45 && y > 4.55 && y < 7.7;
const dentro = ([x, y]) => x > 0.3 && x < 9.7 && y > 0.3 && y < 7.7;
for (const m of pl.elementos.filter((e) => e.tipo === 'muro')) {
  const L = Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]);
  const u = [(m.b[0] - m.a[0]) / L, (m.b[1] - m.a[1]) / L], n = [-u[1], u[0]];
  const mid = [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2];
  for (const [cara, s] of [['A', 1], ['B', -1]]) {
    // probamos varios puntos a lo largo del muro, a 40 cm de la cara
    const off = (m.espesor / 2 + 0.4) / esc;
    const pts = [0.5].map((t) => aM([m.a[0] + (m.b[0] - m.a[0]) * t + n[0] * off * s, m.a[1] + (m.b[1] - m.a[1]) * t + n[1] * off * s]));
    if (!pts.some(dentro)) m.caras[cara] = { tipo: 'material', id: id('mono') };
    else if (pts.some(enBano)) m.caras[cara] = { tipo: 'material', id: id('alic') };
    else m.caras[cara] = { tipo: 'ral', ral: '9010' };
  }
}
for (const h of pl.elementos.filter((e) => e.tipo === 'hueco')) h.caras.marco = { tipo: 'ral', ral: h.clase === 'ventana' ? '7016' : '9016' };
o.ralFavoritos = ['9010', '9016', '7016', '1013', '7035', '9001'];
fs.writeFileSync(process.argv[3], JSON.stringify({ formato: 'visor-obra', version: 1, exportada: new Date().toISOString(), obra: o }));
console.log('ok', pl.elementos.length, 'elementos', (fs.statSync(process.argv[3]).size / 1024).toFixed(0), 'KB');
