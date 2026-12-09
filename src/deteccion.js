// Detección automática de muros: busca bandas oscuras rectas (horizontales y verticales) con el
// grosor típico de un muro dibujado con relleno (poché). El resultado es solo una PROPUESTA:
// el usuario la revisa, acepta o descarta cada muro.
import { cargarImagen } from './util.js';

export async function detectarMuros(planoSrc, escala, opciones = {}) {
  const { espMin = 0.05, espMax = 0.6, largoMin = 0.6, tramoMin = 0.15, huecoMax = 2.6, umbral = 110 } = opciones;
  const img = await cargarImagen(planoSrc);
  const f = Math.max(1, Math.round(0.02 / escala)); // trabajamos a ~2 cm por píxel
  const W = Math.floor(img.naturalWidth / f), H = Math.floor(img.naturalHeight / f);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const osc = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const l = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    osc[i] = l < umbral ? 1 : 0;
  }
  const m = escala * f; // metros por píxel de trabajo
  const lmin = tramoMin / m;
  const bandas = (horiz) => {
    const N = horiz ? H : W, M = horiz ? W : H;
    const at = (i, j) => (horiz ? osc[i * W + j] : osc[j * W + i]);
    let activas = [];
    const hechas = [];
    for (let i = 0; i < N; i++) {
      // tramos oscuros de esta fila/columna (tolerando huecos de 1 px)
      const tramos = [];
      let ini = -1, hueco = 0;
      for (let j = 0; j <= M; j++) {
        const v = j < M ? at(i, j) : 0;
        if (v) { if (ini < 0) ini = j; hueco = 0; }
        else if (ini >= 0) {
          hueco++;
          if (hueco > 1 || j === M) { const fin = j - hueco; if (fin - ini + 1 >= lmin) tramos.push([ini, fin]); ini = -1; hueco = 0; }
        }
      }
      // Cada banda sigue si la fila tiene un tramo que la cubre casi entera. Un tramo mucho más largo
      // (p. ej. la línea de una ventana que cruza el muro) mantiene la banda sin cambiar su extensión.
      const siguen = [];
      const usados = new Set();
      for (const k of activas) {
        const lk = k.lb - k.la;
        const t = tramos.find(([a, b]) => Math.min(b, k.lb) - Math.max(a, k.la) >= 0.8 * lk && (b - a) <= 1.25 * lk + 2);
        const cubre = !t && tramos.find(([a, b]) => a <= k.la + 1 && b >= k.lb - 1);
        if (t) { usados.add(t); k.i1 = i; k.la = t[0]; k.lb = t[1]; k.sa += t[0]; k.sb += t[1]; k.n++; siguen.push(k); }
        else if (cubre) { k.i1 = i; siguen.push(k); }
        else hechas.push(k);
      }
      for (const t of tramos) if (!usados.has(t)) siguen.push({ la: t[0], lb: t[1], i0: i, i1: i, sa: t[0], sb: t[1], n: 1 });
      activas = siguen;
    }
    hechas.push(...activas);
    return hechas
      .map((k) => {
        const esp = (k.i1 - k.i0 + 1) * m;
        // extremos: media de los tramos (más estable que el máximo frente a textos o cotas pegadas)
        const a = Math.round(k.sa / k.n), b = Math.round(k.sb / k.n);
        return { horiz, esp, c: ((k.i0 + k.i1 + 1) / 2) * f, a: a * f, b: (b + 1) * f };
      })
      .filter((k) => k.esp >= espMin && k.esp <= espMax);
  };
  // ¿Hay trazos finos dentro de un hueco? (símbolo de ventana) -> ventana; si está vacío -> puerta
  const tinta = (horiz, c, a, b) => {
    let n = 0, t = 0;
    const ci = Math.round(c / f);
    // la línea del vidrio va por el eje del muro y de lado a lado del hueco
    for (let j = Math.round(a / f) + 1; j < Math.round(b / f) - 1; j++) {
      let hay = false;
      for (let k = 0; k <= 0; k++) {
        const x = horiz ? j : ci + k, y = horiz ? ci + k : j;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = (y * W + x) * 4;
        if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 200) hay = true;
      }
      t++; if (hay) n++;
    }
    return t ? n / t : 0;
  };
  // Unir tramos alineados del mismo grosor separados por un hueco (ventana o puerta)
  const unir = (lista) => {
    lista.sort((p, q) => p.c - q.c || p.a - q.a);
    const out = [];
    for (const w of lista) {
      const prev = out.findLast((o) => Math.abs(o.c - w.c) <= 2 * f && Math.abs(o.esp - w.esp) <= 0.04 && w.a - o.b <= huecoMax / escala && w.a >= o.b - 2 * f);
      if (prev) {
        const gap = w.a - prev.b;
        if (gap * escala >= 0.4) prev.huecos.push({ a: prev.b, b: w.a, clase: tinta(w.horiz, w.c, prev.b, w.a) > 0.6 ? 'ventana' : 'puerta' });
        prev.b = Math.max(prev.b, w.b);
        prev.largo = Math.max(prev.largo, w.b - w.a);
      } else out.push({ ...w, huecos: [], largo: w.b - w.a });
    }
    return out.filter((w) => w.largo * escala >= largoMin);
  };
  const hs = unir(bandas(true)), vs = unir(bandas(false));
  // Unir esquinas: llevamos cada extremo al eje del muro perpendicular si está dentro de su grosor
  const tol = (w) => (w.esp / escala) * 0.75 + 0.05 / escala;
  const ajustar = (w, otros) => {
    for (const lado of ['a', 'b']) {
      let mejor = null;
      for (const o of otros) {
        const dentro = w.c >= o.a - tol(w) && w.c <= o.b + tol(w);
        const dd = Math.abs(w[lado] - o.c);
        if (dentro && dd <= tol(o) && (!mejor || dd < mejor.dd)) mejor = { dd, v: o.c };
      }
      if (mejor) w[lado] = mejor.v;
    }
  };
  hs.forEach((w) => ajustar(w, vs));
  vs.forEach((w) => ajustar(w, hs));
  const r = (v) => Math.round(v * 100) / 100;
  // Afinar el espesor midiendo a resolución completa en varias secciones del muro
  const cf = document.createElement('canvas');
  cf.width = img.naturalWidth; cf.height = img.naturalHeight;
  const gf = cf.getContext('2d', { willReadFrequently: true });
  gf.drawImage(img, 0, 0);
  for (const w of [...hs, ...vs]) {
    const medidas = [];
    const span = Math.round((w.esp / escala) * 1.5 + 12);
    for (let n = 1; n <= 11; n++) {
      const k = n / 12;
      const pos = Math.round(w.a + (w.b - w.a) * k);
      if (w.huecos.some((h) => pos >= h.a - 4 && pos <= h.b + 4)) continue;
      const c = Math.round(w.c);
      const x = w.horiz ? pos : c - span, y = w.horiz ? c - span : pos;
      const dd = gf.getImageData(Math.max(0, x), Math.max(0, y), w.horiz ? 1 : 2 * span, w.horiz ? 2 * span : 1).data;
      const oscuro = (i) => i >= 0 && i * 4 < dd.length && 0.299 * dd[i * 4] + 0.587 * dd[i * 4 + 1] + 0.114 * dd[i * 4 + 2] < umbral;
      let i0 = span, i1 = span;
      if (!oscuro(span)) continue;
      while (oscuro(i0 - 1)) i0--;
      while (oscuro(i1 + 1)) i1++;
      medidas.push((i1 - i0 + 1) * escala);
    }
    if (medidas.length) { medidas.sort((p, q) => p - q); w.esp = medidas[Math.floor(medidas.length / 2)]; }
  }
  // Partir los muros donde acomete otro (encuentros en T): así cada tramo da a un solo recinto
  const todos = [...hs, ...vs];
  const partidos = [];
  for (const w of todos) {
    const cortes = [];
    for (const o of todos) {
      if (o.horiz === w.horiz) continue;
      for (const extremo of [o.a, o.b]) {
        if (Math.abs(extremo - w.c) <= (w.esp / escala) / 2 + 3 * f && o.c > w.a + (o.esp / escala) && o.c < w.b - (o.esp / escala)) cortes.push(o.c);
      }
    }
    const lim = [w.a, ...[...new Set(cortes)].sort((p, q) => p - q), w.b];
    for (let i = 0; i < lim.length - 1; i++) {
      const a = lim[i], b = lim[i + 1];
      if ((b - a) * escala < 0.2) continue;
      partidos.push({ ...w, a, b, huecos: w.huecos.filter((h) => h.a >= a - 1 && h.b <= b + 1) });
    }
  }
  return partidos.map((w) => ({
    a: w.horiz ? [w.a, w.c] : [w.c, w.a],
    b: w.horiz ? [w.b, w.c] : [w.c, w.b],
    espesor: Math.max(0.05, r(w.esp)),
    // huecos en metros desde el inicio del muro
    huecos: w.huecos.map((h) => ({ t0: r((h.a - w.a) * escala), ancho: r((h.b - h.a) * escala), clase: h.clase }))
  }));
}
