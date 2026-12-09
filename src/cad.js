// Lectura de planos de AutoCAD (DWG y DXF) en el propio dispositivo.
// El archivo no sale de la tablet: se abre con LibreDWG compilado a WebAssembly.
// De aquí salen: las líneas y arcos de cada capa (en metros), los textos, los dibujos de
// cada planta (si están varias en el mismo archivo), una imagen del plano ya a escala y los
// muros propuestos a partir de las dobles líneas de las capas de muros.

const TAU = Math.PI * 2;

// ---------- Lectura ----------
export async function leerCad(file) {
  const { LibreDwg, Dwg_File_Type } = await import('@mlightcad/libredwg-web');
  // el .wasm lo empaqueta Vite junto a la app; se descarga solo la primera vez que se usa
  const lib = await LibreDwg.create();
  const datos = new Uint8Array(await file.arrayBuffer());
  const dxf = /\.dxf$/i.test(file.name);
  let dwg;
  try { dwg = lib.dwg_read_data(datos, dxf ? Dwg_File_Type.DXF : Dwg_File_Type.DWG); } catch { dwg = null; }
  if (!dwg) throw new Error('No he podido abrir el archivo. Si es de una versión muy nueva de AutoCAD, guárdalo como DWG 2013 o como DXF y vuelve a probar.');
  const db = lib.convert(dwg);
  try { lib.dwg_free(dwg); } catch { /* nada */ }
  return extraer(db);
}

// Matriz 2D [a, b, c, d, e, f]: x' = a·x + c·y + e ; y' = b·x + d·y + f
const ID = [1, 0, 0, 1, 0, 0];
const mult = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
];
const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const limpiarTexto = (t) => String(t || '')
  .replace(/\\P/g, '\n').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/\\[A-Za-z]/g, '').replace(/[{}]/g, '')
  .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').trim();

// nombre visible de la capa: sin el prefijo de la referencia externa («archivo|capa»)
export const nombreCapa = (n) => String(n).split('|').pop();

export function extraer(db) {
  const bloques = new Map();
  for (const b of db.tables?.BLOCK_RECORD?.entries || []) bloques.set(b.name, b);
  const capasTabla = new Map();
  for (const l of db.tables?.LAYER?.entries || []) capasTabla.set(l.name, l);
  const ms = bloques.get('*Model_Space') || bloques.get('*MODEL_SPACE');
  const entidades = ms?.entities?.length ? ms.entities : (db.entities || []).filter((e) => !ms || e.ownerBlockRecordSoftId === ms.handle);

  const lineas = [], arcos = [], textos = [], rellenos = [];
  const faltan = new Set();
  const visible = (capa) => { const l = capasTabla.get(capa); return !l || (!l.off && !l.frozen); };

  const arco = (capa, m, c, r, a0, a1, espejo) => {
    if (espejo) { [a0, a1] = [Math.PI - a1, Math.PI - a0]; c = { x: -c.x, y: c.y }; }
    const [cx, cy] = ap(m, c.x, c.y);
    const sx = Math.hypot(m[0], m[1]), giro = Math.atan2(m[1], m[0]);
    const det = m[0] * m[3] - m[1] * m[2];
    let b0 = a0, b1 = a1;
    if (det < 0) { [b0, b1] = [-a1, -a0]; } // simetría en el bloque: el arco cambia de sentido
    if (![cx, cy, r, b0, b1].every(Number.isFinite) || r <= 0) return;
    arcos.push({ capa, cx, cy, r: r * sx, a0: norm(b0 + giro), a1: norm(b1 + giro) });
  };
  const linea = (capa, m, p, q) => {
    const [x1, y1] = ap(m, p.x, p.y), [x2, y2] = ap(m, q.x, q.y);
    if (Math.hypot(x2 - x1, y2 - y1) > 1e-4) lineas.push({ capa, x1, y1, x2, y2 });
  };
  // tramo de polilínea con «bulge» (curvatura): se guarda como arco
  const tramo = (capa, m, p, q, bulge, espejo) => {
    if (!bulge || Math.abs(bulge) < 1e-6) {
      const P = espejo ? { x: -p.x, y: p.y } : p, Q = espejo ? { x: -q.x, y: q.y } : q;
      return linea(capa, m, P, Q);
    }
    const th = 4 * Math.atan(bulge);
    const dx = q.x - p.x, dy = q.y - p.y, c = Math.hypot(dx, dy);
    if (c < 1e-9) return; // tramo de largo cero
    const r = c / (2 * Math.sin(Math.abs(th) / 2));
    const h = r * Math.cos(th / 2) * Math.sign(bulge);
    const cx = (p.x + q.x) / 2 - (dy / c) * h, cy = (p.y + q.y) / 2 + (dx / c) * h;
    let a0 = Math.atan2(p.y - cy, p.x - cx), a1 = Math.atan2(q.y - cy, q.x - cx);
    if (bulge < 0) [a0, a1] = [a1, a0];
    arco(capa, m, { x: cx, y: cy }, r, a0, a1, espejo);
  };

  const recorrer = (lista, m, capaPadre, prof) => {
    if (prof > 12) return;
    for (const e of lista) {
      if (e.isVisible === false) continue;
      const capa = e.layer === '0' && capaPadre ? capaPadre : e.layer;
      if (!visible(capa)) continue;
      const espejo = (e.extrusionDirection?.z ?? 1) < 0;
      switch (e.type) {
        case 'LINE': linea(capa, m, e.startPoint, e.endPoint); break;
        case 'LWPOLYLINE': {
          const v = e.vertices || [];
          const n = v.length, cerrada = (e.flag & 1) === 1;
          for (let i = 0; i < n - (cerrada ? 0 : 1); i++) tramo(capa, m, v[i], v[(i + 1) % n], v[i].bulge, espejo);
          break;
        }
        case 'POLYLINE2D': case 'POLYLINE3D': case 'POLYLINE': {
          const v = (e.vertices || []).map((x) => x.point || x);
          const cerrada = (e.flag & 1) === 1;
          for (let i = 0; i < v.length - (cerrada ? 0 : 1); i++) tramo(capa, m, v[i], v[(i + 1) % v.length], (e.vertices[i].bulge || 0), espejo);
          break;
        }
        case 'ARC': arco(capa, m, e.center, e.radius, e.startAngle, e.endAngle, espejo); break;
        case 'CIRCLE': arco(capa, m, e.center, e.radius, 0, TAU - 1e-9, espejo); break;
        case 'MTEXT': case 'TEXT': {
          const p = e.insertionPoint || e.startPoint;
          if (!p) break;
          const [x, y] = ap(m, espejo ? -p.x : p.x, p.y);
          const txt = limpiarTexto(e.text);
          if (txt) textos.push({ capa, x, y, txt, h: (e.textHeight || e.height || 0.2) * Math.hypot(m[0], m[1]) });
          break;
        }
        case 'HATCH': {
          for (const bp of e.boundaryPaths || []) {
            const pts = [];
            if (bp.vertices?.length) for (const v of bp.vertices) pts.push(ap(m, espejo ? -v.x : v.x, v.y));
            else for (const ed of bp.edges || []) {
              const s = ed.start || ed.startPoint; if (s) pts.push(ap(m, espejo ? -s.x : s.x, s.y));
            }
            if (pts.length > 2) rellenos.push({ capa, pts, solido: !!e.solidFill });
          }
          break;
        }
        case 'INSERT': {
          const b = bloques.get(e.name);
          if (!b) break;
          if (!b.entities?.length) { if ((b.flags & 4) || /xref/i.test(e.name)) faltan.add(e.name); continue; }
          const ip = e.insertionPoint || { x: 0, y: 0 }, bp = b.basePoint || { x: 0, y: 0 };
          const rot = e.rotation || 0, sx = e.xScale || 1, sy = e.yScale || 1;
          const cs = Math.cos(rot), sn = Math.sin(rot);
          let t = [cs * sx, sn * sx, -sn * sy, cs * sy, ip.x, ip.y];
          if (espejo) t = mult([-1, 0, 0, 1, 0, 0], t);
          t = mult(t, [1, 0, 0, 1, -bp.x, -bp.y]);
          const filas = Math.max(1, e.rowCount || 1), cols = Math.max(1, e.columnCount || 1);
          for (let i = 0; i < filas; i++) for (let j = 0; j < cols; j++) {
            const desp = [1, 0, 0, 1, j * (e.columnSpacing || 0), i * (e.rowSpacing || 0)];
            recorrer(b.entities, mult(m, mult(t, desp)), capa, prof + 1);
          }
          break;
        }
        default: break;
      }
    }
  };
  recorrer(entidades, ID, null, 0);
  // referencias externas que el archivo nombra pero no lleva dentro
  for (const b of bloques.values()) if ((b.flags & 4) && !b.entities?.length) faltan.add(b.name);

  const capas = new Map();
  const cuenta = (c, k) => { const x = capas.get(c) || { nombre: c, visible: nombreCapa(c), lineas: 0, arcos: 0, textos: 0, rellenos: 0 }; x[k]++; capas.set(c, x); };
  lineas.forEach((l) => cuenta(l.capa, 'lineas')); arcos.forEach((a) => cuenta(a.capa, 'arcos'));
  textos.forEach((t) => cuenta(t.capa, 'textos')); rellenos.forEach((r) => cuenta(r.capa, 'rellenos'));
  const unidades = db.header?.INSUNITS;
  return { lineas, arcos, textos, rellenos, capas: [...capas.values()].sort((a, b) => a.visible.localeCompare(b.visible)), faltan: [...faltan], unidades };
}

function norm(a) { a %= TAU; return a < 0 ? a + TAU : a; }
const barrido = (a) => { const s = norm(a.a1 - a.a0); return s < 1e-9 ? TAU : s; };

// ---------- Capas: qué es cada una ----------
const RX_MURO = /a[iï]llant|aislam|mur|envan|envà|tabi|pared|wall|portant|fa[cç]ana|fachad|cerram|bloc|ladrill|totxo/i;
const RX_NO = /ombra|hatch|sombr|ombre|schraff|cota|cote|dim|text|aux|no.?imp|no.?plot|defpoint|caratula|cajet|eix|eje|proj|discont|nord|terra|parcel|impact|armat|ratll|perfil|vidre|vidri|fuster|carpint/i;
const RX_CARP = /fuster|carpint|porta|puert|vidre|vidri|finestr|ventan|door|window|alumin|pvc/i;
export const esCapaMuro = (c) => RX_MURO.test(nombreCapa(c)) && !RX_NO.test(nombreCapa(c));
export const esCapaCarpinteria = (c) => RX_CARP.test(nombreCapa(c));
export const esCapaTabique = (c) => /envan|envà|tabi/i.test(nombreCapa(c));
export const esCapaOculta = (c) => /no.?imp|no.?plot|defpoint/i.test(nombreCapa(c));

// ---------- Plantas dibujadas en el mismo archivo ----------
// Agrupa la geometría de las capas de muros en «islas» separadas (cada planta suele estar
// dibujada aparte, por ejemplo una encima de otra). Devuelve sus rectángulos en metros.
export function agruparDibujos(cad, capasMuro) {
  const sel = new Set(capasMuro);
  const pts = [];
  for (const l of cad.lineas) if (sel.has(l.capa)) { pts.push([l.x1, l.y1, l.x2, l.y2]); }
  for (const a of cad.arcos) if (sel.has(a.capa)) {
    const p0 = [a.cx + a.r * Math.cos(a.a0), a.cy + a.r * Math.sin(a.a0)], p1 = [a.cx + a.r * Math.cos(a.a1), a.cy + a.r * Math.sin(a.a1)];
    pts.push([...p0, ...p1]);
  }
  if (!pts.length) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of pts) { x0 = Math.min(x0, s[0], s[2]); y0 = Math.min(y0, s[1], s[3]); x1 = Math.max(x1, s[0], s[2]); y1 = Math.max(y1, s[1], s[3]); }
  const celda = Math.max(0.5, Math.max(x1 - x0, y1 - y0) / 1500);
  const W = Math.ceil((x1 - x0) / celda) + 1, H = Math.ceil((y1 - y0) / celda) + 1;
  const g = new Uint8Array(W * H);
  for (const s of pts) {
    const n = Math.max(1, Math.ceil(Math.hypot(s[2] - s[0], s[3] - s[1]) / celda));
    for (let k = 0; k <= n; k++) {
      const x = s[0] + (s[2] - s[0]) * k / n, y = s[1] + (s[3] - s[1]) * k / n;
      g[Math.floor((y - y0) / celda) * W + Math.floor((x - x0) / celda)] = 1;
    }
  }
  // dos metros de margen: las piezas de la misma planta quedan unidas
  const R = Math.ceil(2 / celda);
  const et = new Int32Array(W * H).fill(-1);
  const grupos = [];
  for (let i = 0; i < W * H; i++) {
    if (!g[i] || et[i] >= 0) continue;
    const id = grupos.length, cola = [i]; et[i] = id;
    let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
    while (cola.length) {
      const c = cola.pop(), cx = c % W, cy = (c / W) | 0;
      gx0 = Math.min(gx0, cx); gx1 = Math.max(gx1, cx); gy0 = Math.min(gy0, cy); gy1 = Math.max(gy1, cy);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (g[j] && et[j] < 0) { et[j] = id; cola.push(j); }
      }
    }
    grupos.push({ x0: x0 + gx0 * celda, y0: y0 + gy0 * celda, x1: x0 + (gx1 + 1) * celda, y1: y0 + (gy1 + 1) * celda });
  }
  const res = grupos.filter((r) => Math.max(r.x1 - r.x0, r.y1 - r.y0) >= 3)
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  // nombre de cada dibujo: un rótulo corto (PB, P1, «PLANTA BAIXA»…) junto a él
  const RX_PL = /^(p\s?-?\d+|pb|pc|planta.*|sot.*|soterr.*|nivell.*|nivel.*|cub.*|cob.*)$/i;
  for (const r of res) {
    const cand = cad.textos.filter((t) => t.txt.length <= 30 && RX_PL.test(t.txt.trim()) &&
      t.y >= r.y0 - 1 && t.y <= r.y1 + 1 && t.x >= r.x0 - 20 && t.x <= r.x1 + 20);
    cand.sort((a, b) => Math.abs(a.x - r.x0) - Math.abs(b.x - r.x0));
    if (cand[0]) r.nombre = cand[0].txt.trim();
  }
  return res;
}

// ---------- Imagen del plano ----------
// Dibuja la zona elegida a escala exacta. Devuelve la imagen y los metros por píxel.
export function dibujarZona(cad, zona, { capasMuro = [], ancho = 4000, porMetro = 100, margen = 1, fondo = '#fff' } = {}) {
  const z = { x0: zona.x0 - margen, y0: zona.y0 - margen, x1: zona.x1 + margen, y1: zona.y1 + margen };
  const k = Math.min(porMetro, ancho / Math.max(z.x1 - z.x0, z.y1 - z.y0));
  const W = Math.ceil((z.x1 - z.x0) * k), H = Math.ceil((z.y1 - z.y0) * k);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = fondo; g.fillRect(0, 0, W, H);
  const X = (x) => (x - z.x0) * k, Y = (y) => (z.y1 - y) * k;
  const dentro = (x, y) => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1;
  const muro = new Set(capasMuro);
  for (const r of cad.rellenos) {
    if (esCapaOculta(r.capa) || !r.pts.some(([x, y]) => dentro(x, y))) continue;
    // sombreados de muros en gris; el resto (suelos, terreno…) muy suave para que se lea el plano
    g.fillStyle = muro.has(r.capa) || /mur|portant|hatch murs/i.test(nombreCapa(r.capa)) ? '#9a9a9a' : '#f0f0f0';
    g.beginPath(); r.pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.fill();
  }
  const trazo = (capa) => {
    if (muro.has(capa)) { g.strokeStyle = '#000'; g.lineWidth = Math.max(1.5, k * 0.02); }
    else if (esCapaCarpinteria(capa)) { g.strokeStyle = '#1d5fbf'; g.lineWidth = Math.max(1, k * 0.012); }
    else { g.strokeStyle = '#6b6b6b'; g.lineWidth = Math.max(1, k * 0.008); }
  };
  for (const l of cad.lineas) {
    if (esCapaOculta(l.capa) || !(dentro(l.x1, l.y1) || dentro(l.x2, l.y2))) continue;
    trazo(l.capa); g.beginPath(); g.moveTo(X(l.x1), Y(l.y1)); g.lineTo(X(l.x2), Y(l.y2)); g.stroke();
  }
  for (const a of cad.arcos) {
    if (esCapaOculta(a.capa) || !dentro(a.cx, a.cy) && !dentro(a.cx + a.r * Math.cos(a.a0), a.cy + a.r * Math.sin(a.a0))) continue;
    trazo(a.capa); g.beginPath();
    // en pantalla el eje Y va hacia abajo: los ángulos cambian de signo
    g.arc(X(a.cx), Y(a.cy), a.r * k, -a.a0, -(a.a0 + barrido(a)), true); g.stroke();
  }
  g.fillStyle = '#333'; g.textBaseline = 'top';
  for (const t of cad.textos) {
    if (esCapaOculta(t.capa) || !dentro(t.x, t.y)) continue;
    const h = Math.max(9, Math.min(60, t.h * k));
    g.font = `${h}px system-ui, sans-serif`;
    t.txt.split('\n').forEach((fila, i) => g.fillText(fila, X(t.x), Y(t.y) + i * h * 1.2));
  }
  let src = c.toDataURL('image/png');
  if (src.length > 6e6) src = c.toDataURL('image/jpeg', 0.9);
  return { src, w: W, h: H, escala: 1 / k, origen: { x: z.x0, y: z.y1 }, k };
}

// ---------- Muros a partir de las dobles líneas ----------
// opciones: zona (metros), capasMuro, origen y k (para pasar a píxeles del plano)
export function murosDesdeCad(cad, { zona, capasMuro, origen, k, espMin = 0.04, espMax = 0.6, espPar = 0.008, cortina = false, crudo = false }) {
  const sel = new Set(capasMuro);
  const dentro = (x, y) => !zona || (x >= zona.x0 - 0.5 && x <= zona.x1 + 0.5 && y >= zona.y0 - 0.5 && y <= zona.y1 + 0.5);
  const segs = [];
  for (const l of cad.lineas) {
    if (!sel.has(l.capa) || !dentro(l.x1, l.y1) || !dentro(l.x2, l.y2)) continue;
    const L = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
    if (L < 0.05) continue;
    let ang = norm(Math.atan2(l.y2 - l.y1, l.x2 - l.x1)) % Math.PI;
    if (ang > Math.PI - 0.01) ang -= Math.PI; // casi horizontal: mismo sentido para todas
    segs.push({ ...l, L, ang, tabique: esCapaTabique(l.capa) });
  }
  // Pares de líneas paralelas: cada línea busca, a cada lado y en cada tramo, la paralela más cercana
  const piezas = [];
  const vistos = new Set();
  const ANG = 1.5 * Math.PI / 180;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const ux = Math.cos(s.ang), uy = Math.sin(s.ang), nx = -uy, ny = ux;
    const t = (x, y) => (x - s.x1) * ux + (y - s.y1) * uy;
    const ta = Math.min(t(s.x1, s.y1), t(s.x2, s.y2)), tb = Math.max(t(s.x1, s.y1), t(s.x2, s.y2));
    const cands = [];
    for (let j = 0; j < segs.length; j++) {
      if (j === i) continue;
      const o = segs[j];
      let da = Math.abs(o.ang - s.ang); da = Math.min(da, Math.PI - da);
      if (da > ANG) continue;
      const mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2;
      const d = (mx - s.x1) * nx + (my - s.y1) * ny;
      if (Math.abs(d) < espPar || Math.abs(d) > espMax) continue;
      const oa = Math.min(t(o.x1, o.y1), t(o.x2, o.y2)), ob = Math.max(t(o.x1, o.y1), t(o.x2, o.y2));
      const a = Math.max(ta, oa), b = Math.min(tb, ob);
      if (b - a < 0.12) continue;
      cands.push({ j, d, a, b });
    }
    for (const lado of [1, -1]) {
      const cubierto = [];
      for (const c of cands.filter((c) => Math.sign(c.d) === lado).sort((p, q) => Math.abs(p.d) - Math.abs(q.d))) {
        // parte del tramo que aún no tiene pareja más cercana
        let libres = [[c.a, c.b]];
        for (const [p, q] of cubierto) libres = libres.flatMap(([a, b]) => (q <= a || p >= b) ? [[a, b]] : [[a, p], [q, b]].filter(([x, y]) => y - x > 0.12));
        if (!libres.length) continue;
        cubierto.push([c.a, c.b]);
        const clave = Math.min(i, c.j) + '-' + Math.max(i, c.j);
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        for (const [a, b] of libres) {
          const off = c.d / 2;
          piezas.push({
            ang: s.ang, esp: Math.abs(c.d),
            // eje del muro: recta paralela a s desplazada la mitad del espesor
            c: (s.x1 * nx + s.y1 * ny) + off, a: a + (s.x1 * ux + s.y1 * uy), b: b + (s.x1 * ux + s.y1 * uy),
            lineas: [i, c.j], tabique: s.tabique || segs[c.j].tabique
          });
        }
      }
    }
  }
  // Muros de varias hojas (hormigón + aislante + trasdosado…): las piezas paralelas que comparten
  // una línea, una a cada lado de ella, son el mismo muro. Se juntan de cara exterior a cara exterior.
  const padre = piezas.map((_, i) => i);
  const raiz = (i) => (padre[i] === i ? i : (padre[i] = raiz(padre[i])));
  const porLinea = new Map();
  piezas.forEach((P, i) => P.lineas.forEach((l) => (porLinea.get(l) || porLinea.set(l, []).get(l)).push(i)));
  for (const lista of porLinea.values()) for (let x = 0; x < lista.length; x++) for (let y = x + 1; y < lista.length; y++) {
    const A = piezas[lista[x]], B = piezas[lista[y]];
    let da = Math.abs(A.ang - B.ang); da = Math.min(da, Math.PI - da);
    if (da > ANG) continue;
    if (Math.abs(Math.abs(A.c - B.c) - (A.esp + B.esp) / 2) > 0.01) continue; // no están a lados opuestos
    const solape = Math.min(A.b, B.b) - Math.max(A.a, B.a);
    if (solape < 0.5 * Math.min(A.b - A.a, B.b - B.a)) continue;
    padre[raiz(lista[x])] = raiz(lista[y]);
  }
  const familias = new Map();
  piezas.forEach((P, i) => (familias.get(raiz(i)) || familias.set(raiz(i), []).get(raiz(i))).push(P));
  let muros = [];
  for (const fam of familias.values()) {
    const lo = Math.min(...fam.map((P) => P.c - P.esp / 2)), hi = Math.max(...fam.map((P) => P.c + P.esp / 2));
    const largo = fam.reduce((m, P) => (P.b - P.a > m.b - m.a ? P : m), fam[0]);
    if (fam.length > 1 && hi - lo <= espMax) {
      muros.push({ ang: largo.ang, esp: hi - lo, c: (lo + hi) / 2, a: largo.a, b: largo.b, tabique: fam.every((P) => P.tabique), huecos: [] });
    } else for (const P of fam) muros.push({ ang: P.ang, esp: P.esp, c: P.c, a: P.a, b: P.b, tabique: P.tabique, huecos: [] });
  }
  muros = muros.filter((m) => m.esp >= espMin);

  // Unir tramos en línea del mismo muro; los cortes con carpintería se convierten en huecos
  const carp = { lineas: cad.lineas.filter((l) => esCapaCarpinteria(l.capa)), arcos: cad.arcos.filter((a) => a.r > 0.5 && a.r < 1.4) };
  const claseHueco = (m, a, b) => {
    const ux = Math.cos(m.ang), uy = Math.sin(m.ang), nx = -uy, ny = ux;
    const enHueco = (x, y, holgura) => {
      const t = x * ux + y * uy, d = x * nx + y * ny - m.c;
      return t > a - holgura && t < b + holgura && Math.abs(d) < m.esp / 2 + holgura;
    };
    // puerta: arco de barrido cuyo centro está en un extremo del hueco y su radio ≈ ancho
    for (const ar of carp.arcos) if (enHueco(ar.cx, ar.cy, 0.12) && Math.abs(ar.r - (b - a)) < 0.25 * (b - a) + 0.05) return 'puerta';
    for (const l of carp.lineas) if (enHueco((l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2, 0.02)) return 'ventana';
    return null;
  };
  const grupos = new Map();
  for (const m of muros) {
    const clave = Math.round(m.ang / ANG) + ':' + Math.round(m.c / 0.03) + ':' + Math.round(m.esp / 0.02);
    (grupos.get(clave) || grupos.set(clave, []).get(clave)).push(m);
  }
  const unidos = [];
  for (const g of grupos.values()) {
    g.sort((p, q) => p.a - q.a);
    let cur = null;
    for (const m of g) {
      if (cur && m.a <= cur.b + (cortina ? 0.35 : 0.03)) { cur.b = Math.max(cur.b, m.b); continue; }
      if (cur && m.a - cur.b >= 0.45 && m.a - cur.b <= 3.2) {
        const clase = claseHueco(cur, cur.b, m.a);
        if (clase) { cur.huecos.push({ a: cur.b, b: m.a, clase }); cur.b = Math.max(cur.b, m.b); continue; }
      }
      if (cur) unidos.push(cur);
      cur = { ...m, huecos: [...m.huecos] };
    }
    if (cur) unidos.push(cur);
  }
  muros = unidos.filter((m) => m.b - m.a >= 0.15);

  // Muros curvos: pares de arcos concéntricos de las capas de muros
  const arcs = cad.arcos.filter((a) => sel.has(a.capa) && dentro(a.cx, a.cy) && a.r > 0.3 && barrido(a) < TAU - 1e-6);
  const usadosArco = new Set();
  const curvos = [];
  for (let i = 0; i < arcs.length; i++) for (let j = i + 1; j < arcs.length; j++) {
    if (usadosArco.has(i) || usadosArco.has(j)) continue;
    const A = arcs[i], B = arcs[j];
    if (Math.hypot(A.cx - B.cx, A.cy - B.cy) > 0.03) continue;
    const esp = Math.abs(A.r - B.r);
    if (esp < espMin || esp > espMax) continue;
    // ángulos comunes a los dos arcos (medidos desde el inicio de A)
    const sA = barrido(A), sB = barrido(B), off = norm(B.a0 - A.a0);
    let ini = 0, s = 0;
    for (const o of [off, off - TAU]) {
      const a = Math.max(0, o), b = Math.min(sA, o + sB);
      if (b - a > s) { s = b - a; ini = A.a0 + a; }
    }
    if (s <= 0.02) continue;
    usadosArco.add(i); usadosArco.add(j);
    const rm = (A.r + B.r) / 2;
    const n = Math.max(2, Math.ceil(s * rm / 0.5));
    const pts = [];
    for (let k2 = 0; k2 <= n; k2++) { const t = ini + s * k2 / n; pts.push([A.cx + rm * Math.cos(t), A.cy + rm * Math.sin(t)]); }
    for (let k2 = 0; k2 < n; k2++) curvos.push({ p: pts[k2], q: pts[k2 + 1], esp, tabique: false, curvo: true });
  }

  // Paso a extremos (metros) y prolongación hasta el eje del muro con el que se encuentran,
  // para que las esquinas y los encuentros en T queden cerrados
  const rectos = muros.map((m) => {
    const ux = Math.cos(m.ang), uy = Math.sin(m.ang), nx = -uy, ny = ux;
    const P = (t) => [t * ux + m.c * nx, t * uy + m.c * ny];
    return { p: P(m.a), q: P(m.b), esp: m.esp, tabique: m.tabique, huecos: m.huecos.map((h) => ({ t0: h.a - m.a, ancho: h.b - h.a, clase: h.clase })) };
  });
  if (crudo) return rectos;
  // Muros cortina: dobles líneas de las capas de vidrio que no están dentro de un muro
  const cortinas = [];
  if (!cortina) {
    const vidre = cad.capas.filter((c) => /vidre|vidri|cortina|glass/i.test(nombreCapa(c.nombre))).map((c) => c.nombre);
    const cand = vidre.length ? murosDesdeCad(cad, { zona, capasMuro: vidre, origen, k, espMin: 0.005, espMax: 0.12, espPar: 0.003, cortina: true, crudo: true }) : [];
    const cerca = (x, y, w) => {
      const vx = w.q[0] - w.p[0], vy = w.q[1] - w.p[1], L2 = vx * vx + vy * vy;
      const t = Math.max(0, Math.min(1, ((x - w.p[0]) * vx + (y - w.p[1]) * vy) / L2));
      return Math.hypot(x - w.p[0] - t * vx, y - w.p[1] - t * vy) < w.esp / 2 + 0.08;
    };
    for (const c of cand) {
      const L = Math.hypot(c.q[0] - c.p[0], c.q[1] - c.p[1]);
      if (L < 0.6) continue;
      const mx = (c.p[0] + c.q[0]) / 2, my = (c.p[1] + c.q[1]) / 2;
      if (rectos.some((w) => cerca(mx, my, w)) || cortinas.some((w) => cerca(mx, my, w))) continue;
      cortinas.push({ p: c.p, q: c.q, esp: 0.1, cortina: true, huecos: [{ t0: 0.05, ancho: L - 0.1, clase: 'ventana', cortina: true }] });
    }
  }
  const todos = [...rectos, ...curvos, ...cortinas];
  const corta = (p, u, w) => { // recta p + t·u con el segmento w: devuelve t y s (0..1 a lo largo de w)
    const vx = w.q[0] - w.p[0], vy = w.q[1] - w.p[1];
    const den = u[0] * vy - u[1] * vx;
    if (Math.abs(den) < 1e-6) return null;
    const dx = w.p[0] - p[0], dy = w.p[1] - p[1];
    return { t: (dx * vy - dy * vx) / den, s: (dx * u[1] - dy * u[0]) / den, L: Math.hypot(vx, vy) };
  };
  for (const m of todos) {
    if (m.curvo) continue;
    const L = Math.hypot(m.q[0] - m.p[0], m.q[1] - m.p[1]);
    const u = [(m.q[0] - m.p[0]) / L, (m.q[1] - m.p[1]) / L];
    for (const fin of ['p', 'q']) {
      const dir = fin === 'q' ? u : [-u[0], -u[1]];
      // si ya llega a la punta de otro muro (p. ej. el comienzo de una fachada curva), no se alarga
      if (todos.some((w) => w !== m && (Math.hypot(w.p[0] - m[fin][0], w.p[1] - m[fin][1]) < 0.03 || Math.hypot(w.q[0] - m[fin][0], w.q[1] - m[fin][1]) < 0.03))) continue;
      let mejor = null;
      for (const w of todos) {
        if (w === m) continue;
        const r = corta(m[fin], dir, w);
        if (!r) continue;
        const lim = w.esp / 2 + m.esp / 2 + 0.05;
        const fuera = Math.max(0, -r.s * r.L, (r.s - 1) * r.L);
        if (r.t < -0.02 || r.t > lim || fuera > m.esp / 2 + 0.05) continue;
        if (!mejor || r.t < mejor) mejor = r.t;
      }
      if (mejor !== null && mejor > 0.001) {
        m[fin] = [m[fin][0] + dir[0] * mejor, m[fin][1] + dir[1] * mejor];
        if (fin === 'p') for (const h of m.huecos || []) h.t0 += mejor;
        if (m.cortina) m.huecos[0].ancho += mejor;
      }
    }
  }
  // A píxeles del plano (Y hacia abajo)
  const px = ([x, y]) => [(x - origen.x) * k, (origen.y - y) * k];
  const r2 = (v) => Math.round(v * 100) / 100;
  return todos.map((m) => ({
    a: px(m.p), b: px(m.q), espesor: r2(Math.max(0.05, m.esp)), tabique: m.tabique, curvo: !!m.curvo, cortina: !!m.cortina,
    huecos: (m.huecos || []).map((h) => ({ t0: r2(h.t0), ancho: r2(h.ancho), clase: h.clase, cortina: !!h.cortina }))
  }));
}

// Nombres de recintos (texto con superficie, p. ej. «SALÓ 25,40 m²») dentro de la zona, en píxeles
export function recintosDesdeCad(cad, { zona, origen, k }) {
  const out = [];
  for (const t of cad.textos) {
    if (zona && (t.x < zona.x0 || t.x > zona.x1 || t.y < zona.y0 || t.y > zona.y1)) continue;
    const m = t.txt.replace(/\n/g, ' ').match(/^(.*?)\s*([\d.,]+)\s*m[²2]?\s*$/i);
    if (!m || !m[1].trim()) continue;
    out.push({ nombre: m[1].trim(), superficie: Number(m[2].replace(/\./g, '').replace(',', '.')), p: [(t.x - origen.x) * k, (origen.y - t.y) * k] });
  }
  return out;
}
