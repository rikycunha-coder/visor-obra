// Editor 2D: el plano de la planta con lo trazado encima.
// Un dedo: coloca puntos (con lupa para ver bajo el dedo). Dos dedos: mover y hacer zoom.
// Con ratón: clic coloca puntos, arrastrar mueve, rueda hace zoom.
import { useEffect, useRef, useState, useCallback } from 'react';
import { dist, proyectar, puntoEnPoligono, areaPoligono, fmt } from './util.js';
import { partirMuro, nuevoMuro, nuevoHueco, nuevaZona, nuevoForjado, nuevoPilar, nuevaEscalera, nuevaBarandilla, peldanos, TIPOS_MURO, TIPOS_ZONA, huecosDe } from './modelo.js';
import { plantaActiva } from './modelo.js';

const COL = {
  cerramientos: '#1d1d1b', tabiqueria: '#55524c', estructura: '#8b1a1a',
  ventana: '#0b62c4', puerta: '#8a5422', pavimento: 'rgba(255,196,0,0.28)', falso_techo: 'rgba(0,140,190,0.16)',
  forjado: 'rgba(110,110,110,0.16)', sel: '#ffc400', prop: '#ff6a00'
};
const SNAP_PX = 24;

export default function EditorPlano({ planta, herramienta, opciones, actualizar, seleccion, setSeleccion, propuestas, setPropuestas, pedir, avisar, cadenaRef, onCadena }) {
  const lienzo = useRef(null), caja = useRef(null);
  const img = useRef(null);
  const vista = useRef({ s: 1, x: 0, y: 0 });
  const st = useRef({ punteros: new Map(), pinza: null, cursor: null, lupa: null, arrastre: null, calib: [] });
  const [, forzar] = useState(0);
  const repintar = useRef(() => {});
  const esc = planta.escala;

  // Cadena de puntos en curso (muro, zona, forjado), compartida con la barra de ayuda
  const cadena = cadenaRef.current;
  const setCadena = useCallback((c) => { cadenaRef.current = c; onCadena(c); repintar.current(); }, [cadenaRef, onCadena]);

  // Cargar imagen del plano y encuadrarla
  useEffect(() => {
    if (!planta.plano) return;
    const i = new Image();
    i.onload = () => { img.current = i; encuadrar(); };
    i.src = planta.plano.src;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planta.plano?.src]);

  const encuadrar = () => {
    const c = caja.current, i = img.current;
    if (!c || !i) return;
    const W = c.clientWidth, H = c.clientHeight;
    const s = Math.min(W / i.naturalWidth, H / i.naturalHeight) * 0.95;
    vista.current = { s, x: (W - i.naturalWidth * s) / 2, y: (H - i.naturalHeight * s) / 2 };
    repintar.current();
  };

  window.__vistaPlano = vista;
  const aPlano = (sx, sy) => { const v = vista.current; return [(sx - v.x) / v.s, (sy - v.y) / v.s]; };
  const aPantalla = (p) => { const v = vista.current; return [p[0] * v.s + v.x, p[1] * v.s + v.y]; };

  // Escaleras: sin imán a esquinas; solo ayuda a recto (0°/90°) si se va casi recto
  const soloOrto = (p, previo) => {
    if (!previo || !opciones.orto) return p;
    const dx = p[0] - previo[0], dy = p[1] - previo[1];
    const ang = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI) % 90;
    return ang < 4 || ang > 86 ? (Math.abs(dx) > Math.abs(dy) ? [p[0], previo[1]] : [previo[0], p[1]]) : p;
  };
  // las cuatro esquinas de una escalera (en píxeles del plano)
  const esquinasEscalera = (e) => {
    const L = dist(e.a, e.b) || 1, n = [-(e.b[1] - e.a[1]) / L, (e.b[0] - e.a[0]) / L], h = e.ancho / esc / 2;
    return ['a', 'b'].flatMap((k) => [1, -1].map((sg) => ({ k, sg, p: [e[k][0] + n[0] * h * sg, e[k][1] + n[1] * h * sg] })));
  };

  // ---------- Imán: a extremos, vértices y ortogonal ----------
  const imanar = (p, previo, contraMuro = false) => {
    const v = vista.current, tol = SNAP_PX / v.s;
    let mejor = null;
    const prueba = (q) => { const d = dist(p, q); if (d < tol && (!mejor || d < mejor.d)) mejor = { d, q }; };
    for (const e of planta.elementos) {
      if (e.tipo === 'muro') { prueba(e.a); prueba(e.b); }
      if (e.tipo === 'zona' || e.tipo === 'forjado') e.puntos.forEach(prueba);
    }
    (cadenaRef.current?.puntos || []).forEach(prueba);
    for (const w of propuestas) if (!w.descartada) { prueba(w.a); prueba(w.b); } // para unir con lo detectado
    if (mejor) return { p: [...mejor.q], tipo: 'punto' };
    if (previo && opciones.orto) {
      const dx = p[0] - previo[0], dy = p[1] - previo[1];
      const ang = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI) % 90;
      if (ang < 7 || ang > 83) {
        const q = Math.abs(dx) > Math.abs(dy) ? [p[0], previo[1]] : [previo[0], p[1]];
        return { p: q, tipo: 'orto' };
      }
    }
    if (contraMuro) {
      // imán al eje del muro más cercano (para empezar un tabique desde otro muro)
      let m = null;
      for (const e of planta.elementos) if (e.tipo === 'muro') {
        const r = proyectar(p, e.a, e.b);
        if (r.d < tol && (!m || r.d < m.d)) m = { ...r, muroId: e.id };
      }
      if (m) return { p: m.q, tipo: 'linea', muroId: m.muroId };
    }
    return { p, tipo: null };
  };

  // ---------- Elegir elemento bajo un punto ----------
  const elementoEn = (p) => {
    const tol = 18 / vista.current.s;
    let mejor = null;
    for (const e of planta.elementos) {
      if (e.tipo === 'hueco') {
        const m = planta.elementos.find((x) => x.id === e.muroId);
        if (!m) continue;
        const L = dist(m.a, m.b), u = [(m.b[0] - m.a[0]) / L, (m.b[1] - m.a[1]) / L];
        const t0 = e.t0 / esc, t1 = (e.t0 + e.ancho) / esc;
        const r = proyectar(p, [m.a[0] + u[0] * t0, m.a[1] + u[1] * t0], [m.a[0] + u[0] * t1, m.a[1] + u[1] * t1]);
        if (r.d < tol + m.espesor / esc / 2) return e; // los huecos tienen prioridad
      }
    }
    // los pilares suelen ir dentro de los muros: se eligen antes que el muro
    for (const e of planta.elementos) if (e.tipo === 'pilar' && esc && Math.abs(p[0] - e.centro[0]) <= e.ancho / esc / 2 + tol / 2 && Math.abs(p[1] - e.centro[1]) <= e.fondo / esc / 2 + tol / 2) return e;
    for (const e of planta.elementos) {
      if (e.tipo === 'muro') {
        const r = proyectar(p, e.a, e.b);
        const d = r.d - e.espesor / esc / 2;
        if (d < tol && (!mejor || d < mejor.d)) mejor = { d, e };
      }
    }
    if (mejor) return mejor.e;
    for (const e of planta.elementos) {
      if (e.tipo === 'barandilla' && e.puntos.some((q, i) => i && proyectar(p, e.puntos[i - 1], q).d < tol)) return e;
      if (e.tipo === 'escalera' && esc) { const r = proyectar(p, e.a, e.b); if (r.d <= e.ancho / esc / 2 + tol && r.t >= -0.05 && r.t <= 1.05) return e; }
    }
    const areas = planta.elementos.filter((e) => (e.tipo === 'zona' || e.tipo === 'forjado') && puntoEnPoligono(p, e.puntos))
      .sort((a, b) => (a.tipo === 'zona' ? 0 : 1) - (b.tipo === 'zona' ? 0 : 1) || areaPoligono(a.puntos) - areaPoligono(b.puntos));
    return areas[0] || null;
  };

  // ---------- Edición directa, como en los programas de interiorismo ----------
  // Con «Mover y elegir»: toca un muro y arrastra sus puntos (los muros unidos le siguen),
  // arrastra el muro entero en paralelo, desliza puertas y ventanas, o mueve esquinas de recintos.
  const iguales = (p, q) => Math.abs(p[0] - q[0]) < 0.75 && Math.abs(p[1] - q[1]) < 0.75;
  const extremosEn = (els, q) => {
    const r = [];
    for (const e of els) if (e.tipo === 'muro') for (const k of ['a', 'b']) if (iguales(e[k], q)) r.push({ id: e.id, k, p: e[k] });
    return r;
  };
  const empezarEdicion = (pp) => {
    const el = seleccion && planta.elementos.find((x) => x.id === seleccion.elId);
    if (!el || !esc) return null;
    const tol = 28 / vista.current.s;
    const els = planta.elementos;
    if (el.tipo === 'muro') {
      for (const k of ['a', 'b']) if (dist(el[k], pp) < tol) return { modo: 'extremo', el, k, otro: el[k === 'a' ? 'b' : 'a'], unidos: extremosEn(els, el[k]) };
      const r = proyectar(pp, el.a, el.b);
      if (r.d < el.espesor / esc / 2 + tol * 0.6) {
        const unidos = [...extremosEn(els, el.a), ...extremosEn(els, el.b)].filter((u) => u.id !== el.id);
        // muros que acometen en T a mitad de este: se estiran con él
        for (const o of els) if (o.tipo === 'muro' && o.id !== el.id) for (const k of ['a', 'b']) {
          const q = proyectar(o[k], el.a, el.b);
          if (q.t > 0.01 && q.t < 0.99 && q.d <= el.espesor / esc / 2 + 2 && !unidos.some((u) => u.id === o.id && u.k === k)) unidos.push({ id: o.id, k, p: o[k] });
        }
        return { modo: 'muro', el, inicio: pp, unidos };
      }
    }
    if (el.tipo === 'hueco') {
      const m = els.find((x) => x.id === el.muroId);
      if (!m) return null;
      const r = proyectar(pp, m.a, m.b);
      if (r.d < m.espesor / esc / 2 + tol) return { modo: 'hueco', el, m, t0: el.t0, tIni: r.t };
    }
    if (el.tipo === 'pilar' && Math.abs(pp[0] - el.centro[0]) <= el.ancho / esc / 2 + tol && Math.abs(pp[1] - el.centro[1]) <= el.fondo / esc / 2 + tol) return { modo: 'pilar', el, inicio: pp };
    if (el.tipo === 'escalera') {
      for (const k of ['a', 'b']) if (dist(el[k], pp) < tol * 0.8) return { modo: 'punta', el, k, otro: el[k === 'a' ? 'b' : 'a'] };
      const q = esquinasEscalera(el).find((c) => dist(c.p, pp) < tol * 0.8);
      if (q) return { modo: 'esquina', el, k: q.k, sg: q.sg, otro: el[q.k === 'a' ? 'b' : 'a'] };
      const r = proyectar(pp, el.a, el.b);
      if (r.d <= el.ancho / esc / 2 + tol * 0.3 && r.t >= 0 && r.t <= 1) return { modo: 'escalera', el, inicio: pp };
    }
    if (el.tipo === 'zona' || el.tipo === 'forjado' || el.tipo === 'barandilla') {
      const i = el.puntos.findIndex((q) => dist(q, pp) < tol);
      if (i >= 0) return { modo: 'vertice', el, i };
    }
    return null;
  };
  // imán para el punto arrastrado: a extremos de otros muros y a ángulo recto con el otro extremo
  const imanEdicion = (p, otro, excluir) => {
    const tol = SNAP_PX / vista.current.s;
    let mejor = null;
    for (const e of st.current.edicion.base) if (e.tipo === 'muro') for (const k of ['a', 'b']) {
      if (excluir.some((u) => u.id === e.id && u.k === k)) continue;
      const d = dist(p, e[k]);
      if (d < tol && (!mejor || d < mejor.d)) mejor = { d, q: e[k] };
    }
    if (mejor) return [...mejor.q];
    if (otro) {
      const dx = p[0] - otro[0], dy = p[1] - otro[1];
      const ang = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI) % 90;
      if (ang < 6 || ang > 84) return Math.abs(dx) > Math.abs(dy) ? [p[0], otro[1]] : [otro[0], p[1]];
    }
    return p;
  };
  // los huecos de un muro que cambia se quedan donde estaban en el plano
  const recolocarHuecos = (pl, antes, ahora) => {
    const L0 = dist(antes.a, antes.b), L1 = dist(ahora.a, ahora.b);
    if (L0 < 1e-6 || L1 < 1e-6) return;
    for (const h of pl.elementos) if (h.tipo === 'hueco' && h.muroId === ahora.id) {
      const tc = (h.t0 + h.ancho / 2) / esc / L0;
      const w = [antes.a[0] + (antes.b[0] - antes.a[0]) * tc, antes.a[1] + (antes.b[1] - antes.a[1]) * tc];
      const r = proyectar(w, ahora.a, ahora.b);
      const Lm = L1 * esc;
      h.t0 = Math.round(Math.max(0, Math.min(Lm - h.ancho, r.t * Lm - h.ancho / 2)) * 100) / 100;
    }
  };
  const aplicarEdicion = (pp) => {
    const ed = st.current.edicion;
    const primero = !ed.movido;
    ed.movido = true;
    const base = ed.base;
    const mover = (pl, lista, f) => {
      for (const u of lista) {
        const m = pl.elementos.find((x) => x.id === u.id);
        const antes = base.find((x) => x.id === u.id);
        if (!m || !antes) continue;
        m[u.k] = f(u.p);
        recolocarHuecos(pl, antes, m);
      }
    };
    if (ed.modo === 'extremo') {
      const q = imanEdicion(pp, ed.otro, ed.unidos);
      if (dist(q, ed.otro) * esc < 0.1) return;
      ed.medida = { a: ed.otro, b: q };
      actualizar((o) => mover(plantaActiva(o), ed.unidos, () => [...q]), !primero);
    } else if (ed.modo === 'muro') {
      const { a, b } = ed.el;
      const L = dist(a, b), n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
      let d = (pp[0] - ed.inicio[0]) * n[0] + (pp[1] - ed.inicio[1]) * n[1];
      d = Math.round(d * esc * 100) / 100 / esc; // pasos de 1 cm
      ed.medida = { texto: `${d >= 0 ? '+' : '−'}${fmt(Math.abs(d * esc))} m`, en: [(a[0] + b[0]) / 2 + n[0] * d, (a[1] + b[1]) / 2 + n[1] * d] };
      const f = (p) => [p[0] + n[0] * d, p[1] + n[1] * d];
      actualizar((o) => {
        const pl = plantaActiva(o);
        const m = pl.elementos.find((x) => x.id === ed.el.id);
        m.a = f(a); m.b = f(b);
        mover(pl, ed.unidos, f);
      }, !primero);
    } else if (ed.modo === 'hueco') {
      const { m, el } = ed;
      const L = dist(m.a, m.b) * esc;
      const r = proyectar(pp, m.a, m.b);
      const t0 = Math.round(Math.max(0, Math.min(L - el.ancho, ed.t0 + (r.t - ed.tIni) * L)) * 100) / 100;
      ed.medida = { texto: `${fmt(t0)} m desde el extremo`, en: r.q };
      actualizar((o) => { const h = plantaActiva(o).elementos.find((x) => x.id === el.id); if (h) h.t0 = t0; }, !primero);
    } else if (ed.modo === 'pilar') {
      const c = imanEdicion([ed.el.centro[0] + pp[0] - ed.inicio[0], ed.el.centro[1] + pp[1] - ed.inicio[1]], null, []);
      actualizar((o) => { const z = plantaActiva(o).elementos.find((x) => x.id === ed.el.id); if (z) z.centro = c; }, !primero);
    } else if (ed.modo === 'escalera') {
      const dx = pp[0] - ed.inicio[0], dy = pp[1] - ed.inicio[1];
      actualizar((o) => { const z = plantaActiva(o).elementos.find((x) => x.id === ed.el.id); if (z) { z.a = [ed.el.a[0] + dx, ed.el.a[1] + dy]; z.b = [ed.el.b[0] + dx, ed.el.b[1] + dy]; } }, !primero);
    } else if (ed.modo === 'esquina') {
      // arrastrar una esquina: cambia el largo por ese extremo y el ancho por ese lado (el otro lado queda fijo)
      const e = ed.el, fin = e[ed.k], L = dist(ed.otro, fin);
      const u = [(fin[0] - ed.otro[0]) / L, (fin[1] - ed.otro[1]) / L];
      const n = ed.k === 'b' ? [-u[1], u[0]] : [u[1], -u[0]]; // misma normal que esquinasEscalera
      const largo = Math.max(0.5 / esc, (pp[0] - ed.otro[0]) * u[0] + (pp[1] - ed.otro[1]) * u[1]);
      const lado = ed.sg * ((pp[0] - ed.otro[0]) * n[0] + (pp[1] - ed.otro[1]) * n[1]); // px desde el eje
      const h0 = e.ancho / esc / 2;
      const ancho = Math.round(Math.max(0.4, (lado + h0) * esc) * 100) / 100;
      const corr = ed.sg * (ancho / esc - 2 * h0) / 2; // el eje se desplaza la mitad de lo que crece
      const sh = (p) => [p[0] + n[0] * corr, p[1] + n[1] * corr];
      const nuevoFin = sh([ed.otro[0] + u[0] * largo, ed.otro[1] + u[1] * largo]), nuevoOtro = sh(ed.otro);
      ed.medida = { texto: `${fmt(largo * esc)} m × ${fmt(ancho)} m`, en: [(nuevoFin[0] + nuevoOtro[0]) / 2, (nuevoFin[1] + nuevoOtro[1]) / 2] };
      actualizar((o) => {
        const z = plantaActiva(o).elementos.find((x) => x.id === e.id);
        if (!z) return;
        z[ed.k] = nuevoFin; z[ed.k === 'a' ? 'b' : 'a'] = nuevoOtro; z.ancho = ancho;
      }, !primero);
    } else if (ed.modo === 'punta') {
      const q = soloOrto(pp, ed.otro);
      if (dist(q, ed.otro) * esc < 0.5) return;
      ed.medida = { a: ed.otro, b: q };
      actualizar((o) => { const z = plantaActiva(o).elementos.find((x) => x.id === ed.el.id); if (z) z[ed.k] = q; }, !primero);
    } else if (ed.modo === 'vertice') {
      const prev = ed.el.puntos[(ed.i + ed.el.puntos.length - 1) % ed.el.puntos.length];
      const q = imanEdicion(pp, prev, []);
      actualizar((o) => { const z = plantaActiva(o).elementos.find((x) => x.id === ed.el.id); if (z) z.puntos[ed.i] = q; }, !primero);
    }
    repintar.current();
  };

  // ---------- Acciones de cada herramienta al colocar un punto ----------
  const colocar = async (pBruto) => {
    const h = herramienta;
    if (h === 'mover') {
      const e = elementoEn(pBruto);
      setSeleccion(e ? { elId: e.id } : null);
      if (propuestas.length) tocarPropuesta(pBruto);
      return;
    }
    if (h === 'calibrar') {
      const prev = st.current.calib[0];
      const { p } = imanar(pBruto, prev);
      st.current.calib = [...st.current.calib, p];
      repintar.current();
      if (st.current.calib.length === 2) {
        const [a, b] = st.current.calib;
        const r = await pedir({
          titulo: 'Distancia real entre los dos puntos',
          texto: 'Escribe la medida real de la línea que has marcado (por ejemplo, una cota del plano).',
          campos: [{ id: 'd', etiqueta: 'Distancia en metros', tipo: 'numero', valor: '' }],
          ok: 'Calibrar'
        });
        st.current.calib = [];
        repintar.current();
        if (r && r.d > 0) {
          const px = dist(a, b);
          actualizar((o) => { const pl = plantaActiva(o); pl.escala = r.d / px; pl.calibracion = { a, b, distancia: r.d }; });
          avisar(`Escala calibrada: ${fmt(r.d, 2)} m = ${Math.round(px)} píxeles del plano. Ya puedes trazar.`);
        }
      }
      return;
    }
    if (h === 'referencia') {
      const { p } = imanar(pBruto, null);
      actualizar((o) => { plantaActiva(o).origen = p; });
      avisar('Punto de referencia marcado. Marca el mismo punto (por ejemplo, una esquina del núcleo de escalera) en las demás plantas para que queden alineadas.');
      return;
    }
    if (!esc) { avisar('Primero calibra la escala con la herramienta «Calibrar».'); return; }
    if (h === 'muro') {
      const c = cadenaRef.current;
      const prev = c?.puntos.at(-1);
      const im = imanar(pBruto, prev, true);
      const p = im.p;
      // si el punto cae sobre el eje de otro muro (encuentro en T), ese muro se parte en dos
      const partir = (o) => { if (im.tipo === 'linea' && im.muroId) partirMuro(plantaActiva(o), im.muroId, p); };
      if (!c) { if (im.tipo === 'linea') actualizar(partir); setCadena({ tipo: 'muro', puntos: [p] }); return; }
      if (dist(p, prev) * esc < 0.05) return;
      const tipo = TIPOS_MURO.find((t) => t.id === opciones.tipoMuro);
      const m = nuevoMuro(prev, p, tipo, opciones.altura);
      actualizar((o) => { partir(o); plantaActiva(o).elementos.push(m); });
      const cerrado = c.puntos.length > 1 && dist(p, c.puntos[0]) < 1e-6;
      setCadena(cerrado ? null : { tipo: 'muro', puntos: [...c.puntos, p] });
      if (cerrado) avisar('Muro cerrado.');
      return;
    }
    if (h === 'pilar') {
      const { p } = imanar(pBruto, null);
      const pi = nuevoPilar(p, opciones.pilarAncho, opciones.pilarFondo, planta.altura);
      actualizar((o) => { plantaActiva(o).elementos.push(pi); });
      avisar('Pilar colocado. Tócalo con «Mover y elegir» para arrastrarlo o cambiar sus medidas.');
      return;
    }
    if (h === 'escalera') {
      const c = cadenaRef.current;
      const prev = c?.puntos.at(-1);
      const p = soloOrto(pBruto, prev);
      if (!c) { setCadena({ tipo: 'escalera', puntos: [p] }); return; }
      if (dist(p, prev) * esc < 0.5) { avisar('El tramo es muy corto: toca más lejos el final de la escalera.'); return; }
      const e = nuevaEscalera(prev, p, opciones.escaleraAncho, planta.altura);
      actualizar((o) => { plantaActiva(o).elementos.push(e); });
      setCadena(null);
      avisar(`Escalera de ${peldanos(e)} peldaños añadida. Con «Mover y elegir»: arrástrala para moverla, los círculos la alargan y los cuadrados de las esquinas cambian largo y ancho.`);
      return;
    }
    if (h === 'barandilla') {
      const c = cadenaRef.current;
      const prev = c?.puntos.at(-1);
      const { p } = imanar(pBruto, prev);
      if (c && dist(p, prev) * esc < 0.05) return;
      setCadena({ tipo: 'barandilla', puntos: [...(c?.puntos || []), p] });
      return;
    }
    if (h === 'zona' || h === 'forjado') {
      const c = cadenaRef.current;
      const prev = c?.puntos.at(-1);
      const { p } = imanar(pBruto, prev);
      if (c && c.puntos.length >= 3 && dist(p, c.puntos[0]) < 1e-6) { cerrarPoligono(); return; }
      if (c && dist(p, prev) * esc < 0.05) return;
      setCadena({ tipo: h, puntos: [...(c?.puntos || []), p] });
      return;
    }
    if (h === 'hueco') {
      let mejor = null;
      for (const e of planta.elementos) if (e.tipo === 'muro') {
        const r = proyectar(pBruto, e.a, e.b);
        if (r.d < 30 / vista.current.s + e.espesor / esc / 2 && (!mejor || r.d < mejor.r.d)) mejor = { e, r };
      }
      if (!mejor) { avisar('Toca encima de un muro para poner el hueco.'); return; }
      const L = dist(mejor.e.a, mejor.e.b) * esc;
      const h0 = nuevoHueco(mejor.e.id, 0, opciones.tipoHueco);
      if (h0.ancho > L) h0.ancho = Math.max(0.3, L - 0.1);
      h0.t0 = Math.max(0, Math.min(L - h0.ancho, mejor.r.t * L - h0.ancho / 2));
      h0.t0 = Math.round(h0.t0 * 100) / 100;
      actualizar((o) => { plantaActiva(o).elementos.push(h0); });
      setSeleccion({ elId: h0.id });
      avisar(`${opciones.tipoHueco === 'puerta' ? 'Puerta' : 'Ventana'} colocada. Ajusta sus medidas en el panel de la derecha.`);
    }
  };

  const cerrarPoligono = () => {
    const c = cadenaRef.current;
    if (c?.tipo === 'barandilla') {
      if (c.puntos.length < 2) return;
      actualizar((o) => { plantaActiva(o).elementos.push(nuevaBarandilla(c.puntos, opciones.barandillaAlto)); });
      setCadena(null);
      return;
    }
    if (!c || c.puntos.length < 3) return;
    actualizar((o) => {
      const pl = plantaActiva(o);
      const n = pl.elementos.filter((e) => e.tipo === c.tipo).length + 1;
      const el = c.tipo === 'zona' ? nuevaZona(c.puntos, TIPOS_ZONA.find((t) => t.id === opciones.tipoZona), n) : nuevoForjado(c.puntos, n);
      if (c.tipo === 'zona' && el.tipoZona === 'falso_techo') el.cota = Math.min(opciones.altura - 0.1, 2.6);
      pl.elementos.push(el);
    });
    setCadena(null);
  };
  // la barra de ayuda puede cerrar/terminar
  useEffect(() => { cadenaRef.cerrar = cerrarPoligono; });

  const tocarPropuesta = (p) => {
    const tol = 20 / vista.current.s;
    let i = -1, mejor = Infinity;
    propuestas.forEach((w, k) => { const d = proyectar(p, w.a, w.b).d - w.espesor / esc / 2; if (d < tol && d < mejor) { mejor = d; i = k; } });
    if (i >= 0) setPropuestas(propuestas.map((w, k) => (k === i ? { ...w, descartada: !w.descartada } : w)));
  };

  // ---------- Dibujo ----------
  const pintar = () => {
    const cv = lienzo.current, c = caja.current;
    if (!cv || !c) return;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = getComputedStyle(c).getPropertyValue('--lienzo').trim() || '#e9e6df'; g.fillRect(0, 0, W, H);
    const v = vista.current;
    v.w = W; v.h = H; // tamaño visible (la detección busca solo en lo que se ve)
    g.save();
    g.translate(v.x, v.y); g.scale(v.s, v.s);
    if (img.current) { g.imageSmoothingQuality = 'high'; g.drawImage(img.current, 0, 0); }
    const px = 1 / v.s; // 1 píxel de pantalla en unidades de plano
    const sel = seleccion?.elId;

    // Forjados y zonas
    for (const e of planta.elementos) if (e.tipo === 'forjado' || e.tipo === 'zona') {
      g.beginPath(); e.puntos.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath();
      g.fillStyle = e.tipo === 'forjado' ? COL.forjado : COL[e.tipoZona] || COL.pavimento;
      g.fill();
      g.lineWidth = (e.id === sel ? 4 : 2) * px;
      g.setLineDash(e.tipoZona === 'falso_techo' ? [8 * px, 6 * px] : []);
      g.strokeStyle = e.id === sel ? COL.sel : e.tipo === 'forjado' ? '#666' : '#b38600';
      g.stroke(); g.setLineDash([]);
    }
    // Muros
    if (esc) for (const e of planta.elementos) if (e.tipo === 'muro') {
      const w = e.espesor / esc;
      if (e.id === sel) { g.strokeStyle = COL.sel; g.lineWidth = w + 10 * px; g.lineCap = 'square'; g.beginPath(); g.moveTo(...e.a); g.lineTo(...e.b); g.stroke(); }
      g.strokeStyle = COL[e.capitulo] || '#222'; g.globalAlpha = 0.78; g.lineWidth = w; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(...e.a); g.lineTo(...e.b); g.stroke(); g.globalAlpha = 1;
      // huecos
      const L = dist(e.a, e.b), u = [(e.b[0] - e.a[0]) / L, (e.b[1] - e.a[1]) / L];
      for (const h of huecosDe(planta, e.id)) {
        const p0 = [e.a[0] + u[0] * h.t0 / esc, e.a[1] + u[1] * h.t0 / esc], p1 = [e.a[0] + u[0] * (h.t0 + h.ancho) / esc, e.a[1] + u[1] * (h.t0 + h.ancho) / esc];
        g.strokeStyle = '#fff'; g.lineWidth = w + 2 * px; g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.stroke();
        g.strokeStyle = h.id === sel ? COL.sel : COL[h.clase]; g.lineWidth = Math.max(w * 0.45, 4 * px);
        g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.stroke();
      }
      // cara A / B del muro seleccionado
      if (e.id === sel) {
        const n = [-u[1], u[0]], mid = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], off = w / 2 + 16 * px;
        etiqueta(g, 'A', mid[0] + n[0] * off, mid[1] + n[1] * off, px, '#111', '#ffc400');
        etiqueta(g, 'B', mid[0] - n[0] * off, mid[1] - n[1] * off, px, '#fff', '#111');
      }
    }
    // Pilares, escaleras y barandillas
    if (esc) for (const e of planta.elementos) {
      const elegido = e.id === sel;
      if (e.tipo === 'pilar') {
        const w = e.ancho / esc, d = e.fondo / esc;
        g.fillStyle = COL.estructura; g.globalAlpha = 0.85; g.fillRect(e.centro[0] - w / 2, e.centro[1] - d / 2, w, d); g.globalAlpha = 1;
        g.lineWidth = (elegido ? 5 : 2) * px; g.strokeStyle = elegido ? COL.sel : '#111'; g.strokeRect(e.centro[0] - w / 2, e.centro[1] - d / 2, w, d);
        g.beginPath(); g.moveTo(e.centro[0] - w / 2, e.centro[1] - d / 2); g.lineTo(e.centro[0] + w / 2, e.centro[1] + d / 2); g.moveTo(e.centro[0] + w / 2, e.centro[1] - d / 2); g.lineTo(e.centro[0] - w / 2, e.centro[1] + d / 2); g.stroke();
      }
      if (e.tipo === 'barandilla') {
        g.strokeStyle = elegido ? COL.sel : '#0b62c4'; g.lineWidth = (elegido ? 8 : 5) * px; g.setLineDash([14 * px, 5 * px]);
        g.beginPath(); e.puntos.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke(); g.setLineDash([]);
      }
      if (e.tipo === 'escalera') {
        const L = dist(e.a, e.b), u = [(e.b[0] - e.a[0]) / L, (e.b[1] - e.a[1]) / L], n = [-u[1], u[0]], hw = e.ancho / esc / 2;
        const esq = (t, k) => [e.a[0] + u[0] * t + n[0] * hw * k, e.a[1] + u[1] * t + n[1] * hw * k];
        g.fillStyle = 'rgba(139,26,26,0.12)'; g.strokeStyle = elegido ? COL.sel : COL.estructura; g.lineWidth = (elegido ? 5 : 2) * px;
        g.beginPath(); [esq(0, 1), esq(L, 1), esq(L, -1), esq(0, -1)].forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); g.stroke();
        const np = peldanos(e);
        g.lineWidth = 1.5 * px; g.beginPath();
        for (let i = 1; i < np; i++) { const t = (L * i) / np; g.moveTo(...esq(t, 1)); g.lineTo(...esq(t, -1)); }
        g.stroke();
        // flecha de subida
        g.lineWidth = 3 * px; g.beginPath(); g.moveTo(...e.a); g.lineTo(...e.b);
        const pt = [e.b[0] - u[0] * 18 * px, e.b[1] - u[1] * 18 * px];
        g.moveTo(pt[0] + n[0] * 9 * px, pt[1] + n[1] * 9 * px); g.lineTo(...e.b); g.lineTo(pt[0] - n[0] * 9 * px, pt[1] - n[1] * 9 * px); g.stroke();
      }
      if (e.tipo === 'hueco' && e.codigo) {
        const m = planta.elementos.find((x) => x.id === e.muroId);
        if (m) {
          const L = dist(m.a, m.b), t = (e.t0 + e.ancho / 2) / esc;
          const n = [-(m.b[1] - m.a[1]) / L, (m.b[0] - m.a[0]) / L], off = m.espesor / esc / 2 + 16 * px;
          etiqueta(g, e.codigo, m.a[0] + (m.b[0] - m.a[0]) / L * t + n[0] * off, m.a[1] + (m.b[1] - m.a[1]) / L * t + n[1] * off, px, '#fff', COL[e.clase]);
        }
      }
    }
    // Asideros del elemento elegido (se pueden arrastrar)
    if (herramienta === 'mover' && esc) {
      const el = planta.elementos.find((x) => x.id === sel);
      const asa = (p) => { g.beginPath(); g.arc(p[0], p[1], 11 * px, 0, Math.PI * 2); g.fillStyle = '#ffc400'; g.fill(); g.lineWidth = 3 * px; g.strokeStyle = '#111'; g.stroke(); };
      if (el?.tipo === 'muro') { asa(el.a); asa(el.b); }
      if (el?.tipo === 'zona' || el?.tipo === 'forjado' || el?.tipo === 'barandilla') el.puntos.forEach(asa);
      if (el?.tipo === 'escalera') {
        asa(el.a); asa(el.b);
        for (const c of esquinasEscalera(el)) { g.fillStyle = '#ffc400'; g.strokeStyle = '#111'; g.lineWidth = 3 * px; const r = 9 * px; g.fillRect(c.p[0] - r, c.p[1] - r, 2 * r, 2 * r); g.strokeRect(c.p[0] - r, c.p[1] - r, 2 * r, 2 * r); }
      }
      const md = st.current.edicion?.medida;
      if (md?.a) rotulo(g, `${fmt(dist(md.a, md.b) * esc)} m`, (md.a[0] + md.b[0]) / 2, (md.a[1] + md.b[1]) / 2, px);
      else if (md?.texto) rotulo(g, md.texto, md.en[0], md.en[1], px);
    }
    // Propuestas de detección automática
    if (esc) for (const w of propuestas) {
      g.strokeStyle = w.descartada ? 'rgba(120,120,120,0.5)' : COL.prop; g.lineWidth = Math.max(w.espesor / esc, 3 * px);
      g.globalAlpha = w.descartada ? 0.4 : 0.55; g.setLineDash([10 * px, 6 * px]);
      g.beginPath(); g.moveTo(...w.a); g.lineTo(...w.b); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      if (w.descartada) { const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], r = 7 * px; g.strokeStyle = '#d0021b'; g.lineWidth = 3 * px; g.beginPath(); g.moveTo(m[0] - r, m[1] - r); g.lineTo(m[0] + r, m[1] + r); g.moveTo(m[0] + r, m[1] - r); g.lineTo(m[0] - r, m[1] + r); g.stroke(); }
      const L = dist(w.a, w.b), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L];
      for (const h of w.huecos || []) {
        const p0 = [w.a[0] + u[0] * h.t0 / esc, w.a[1] + u[1] * h.t0 / esc], p1 = [w.a[0] + u[0] * (h.t0 + h.ancho) / esc, w.a[1] + u[1] * (h.t0 + h.ancho) / esc];
        g.strokeStyle = COL[h.clase]; g.lineWidth = Math.max(w.espesor / esc * 0.5, 4 * px); g.globalAlpha = w.descartada ? 0.3 : 0.9;
        g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.stroke(); g.globalAlpha = 1;
      }
    }
    // Punto de referencia para alinear plantas
    if (planta.origen) {
      const [ox, oy] = planta.origen, r = 16 * px;
      g.strokeStyle = '#0a7d32'; g.lineWidth = 3 * px;
      g.beginPath(); g.arc(ox, oy, r, 0, Math.PI * 2); g.moveTo(ox - r * 1.6, oy); g.lineTo(ox + r * 1.6, oy); g.moveTo(ox, oy - r * 1.6); g.lineTo(ox, oy + r * 1.6); g.stroke();
    }
    // Calibración guardada
    if (planta.calibracion?.a && herramienta === 'calibrar') linea(g, planta.calibracion.a, planta.calibracion.b, '#0a7d32', px, `${fmt(planta.calibracion.distancia)} m`);
    // Cadena en curso
    const cur = st.current.cursor;
    const cad = cadenaRef.current;
    if (cad) {
      g.strokeStyle = '#ff2d55'; g.lineWidth = 3 * px; g.beginPath();
      cad.puntos.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
      if (cur) g.lineTo(...cur.p);
      if ((cad.tipo === 'zona' || cad.tipo === 'forjado') && cur) g.lineTo(...cad.puntos[0]);
      g.stroke();
      cad.puntos.forEach((p, i) => punto(g, p, px, i === 0 && (cad.tipo === 'zona' || cad.tipo === 'forjado') ? '#ff2d55' : '#fff'));
      if (cur && esc) {
        const prev = cad.puntos.at(-1);
        const L = dist(prev, cur.p) * esc;
        rotulo(g, `${fmt(L)} m`, (prev[0] + cur.p[0]) / 2, (prev[1] + cur.p[1]) / 2, px);
      }
    }
    if (st.current.calib.length) {
      const a = st.current.calib[0], b = st.current.calib[1] || cur?.p;
      punto(g, a, px, '#0a7d32');
      if (b) linea(g, a, b, '#0a7d32', px, `${Math.round(dist(a, b))} px`);
    }
    if (cur && herramienta !== 'mover') {
      punto(g, cur.p, px, cur.tipo ? '#ffc400' : '#ff2d55', cur.tipo ? 9 : 6);
    }
    g.restore();

    // Lupa para ver lo que queda bajo el dedo
    const lp = st.current.lupa;
    if (lp && cur) {
      const R = 62, cx = Math.min(W - R - 8, Math.max(R + 8, lp[0])), cy = lp[1] - 120 < R + 8 ? lp[1] + 120 : lp[1] - 120;
      g.save();
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
      const k = 2.5, [sx, sy] = aPantalla(cur.p);
      g.drawImage(cv, (sx - R / k) * dpr, (sy - R / k) * dpr, (2 * R / k) * dpr, (2 * R / k) * dpr, cx - R, cy - R, 2 * R, 2 * R);
      g.strokeStyle = '#ff2d55'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(cx - 14, cy); g.lineTo(cx + 14, cy); g.moveTo(cx, cy - 14); g.lineTo(cx, cy + 14); g.stroke();
      g.restore();
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.lineWidth = 4; g.strokeStyle = '#111'; g.stroke();
    }
  };
  repintar.current = () => requestAnimationFrame(pintar);

  useEffect(() => { repintar.current(); });
  useEffect(() => {
    const ro = new ResizeObserver(() => repintar.current());
    ro.observe(caja.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { st.current.calib = []; st.current.cursor = null; repintar.current(); }, [herramienta]);

  // ---------- Gestos ----------
  const local = (ev) => { const r = caja.current.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  const previoCursor = () => (herramienta === 'calibrar' ? st.current.calib[0] : cadenaRef.current?.puntos.at(-1));

  const onDown = (ev) => {
    caja.current.setPointerCapture(ev.pointerId);
    const s = st.current;
    s.punteros.set(ev.pointerId, local(ev));
    if (s.punteros.size === 2) {
      const [a, b] = [...s.punteros.values()];
      s.pinza = { d: dist(a, b), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v: { ...vista.current } };
      s.arrastre = null; s.lupa = null; s.cursor = null; s.edicion = null; repintar.current();
      return;
    }
    const p = local(ev);
    if (herramienta === 'mover' && !(ev.pointerType === 'mouse' && ev.button !== 0)) {
      const ed = empezarEdicion(aPlano(...p));
      if (ed) { s.edicion = { ...ed, base: planta.elementos, inicioPx: p, movido: false }; s.arrastre = null; return; }
    }
    s.arrastre = { inicio: p, v: { ...vista.current }, movido: false, tipo: ev.pointerType, boton: ev.button };
    if (ev.pointerType !== 'mouse' && herramienta !== 'mover') {
      s.lupa = p;
      s.cursor = imanar(aPlano(...p), previoCursor(), herramienta === 'muro');
      repintar.current();
    }
  };
  const onMove = (ev) => {
    const s = st.current;
    const p = local(ev);
    if (s.punteros.has(ev.pointerId)) s.punteros.set(ev.pointerId, p);
    if (s.pinza && s.punteros.size >= 2) {
      const [a, b] = [...s.punteros.values()];
      const d = dist(a, b), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const k = Math.max(0.05, Math.min(40, s.pinza.v.s * d / s.pinza.d)) / s.pinza.v.s;
      vista.current = { s: s.pinza.v.s * k, x: m[0] - (s.pinza.m[0] - s.pinza.v.x) * k, y: m[1] - (s.pinza.m[1] - s.pinza.v.y) * k };
      repintar.current();
      return;
    }
    if (s.edicion) {
      if (s.edicion.movido || dist(p, s.edicion.inicioPx) > 6) aplicarEdicion(aPlano(...p));
      return;
    }
    const ar = s.arrastre;
    const dibujoTactil = ar && ar.tipo !== 'mouse' && herramienta !== 'mover';
    if (ar && !dibujoTactil) {
      if (dist(p, ar.inicio) > 8) ar.movido = true;
      if (ar.movido) { vista.current = { ...ar.v, x: ar.v.x + p[0] - ar.inicio[0], y: ar.v.y + p[1] - ar.inicio[1] }; repintar.current(); return; }
    }
    if (herramienta !== 'mover' && (ev.pointerType === 'mouse' || dibujoTactil)) {
      s.cursor = imanar(aPlano(...p), previoCursor(), herramienta === 'muro');
      if (dibujoTactil) s.lupa = p;
      repintar.current();
    }
  };
  const onUp = (ev) => {
    const s = st.current;
    s.punteros.delete(ev.pointerId);
    if (s.pinza) { if (s.punteros.size < 2) s.pinza = null; s.arrastre = null; return; }
    if (s.edicion) {
      const ed = s.edicion;
      s.edicion = null;
      if (!ed.movido) colocar(aPlano(...local(ev)));
      repintar.current();
      return;
    }
    const ar = s.arrastre;
    s.arrastre = null;
    if (!ar) return;
    const dibujoTactil = ar.tipo !== 'mouse' && herramienta !== 'mover';
    if (ar.movido && !dibujoTactil) return;
    if (ar.boton !== 0 && ar.tipo === 'mouse') return;
    const p = local(ev);
    s.lupa = null;
    if (ar.tipo !== 'mouse') s.cursor = null;
    colocar(aPlano(...p));
    repintar.current();
  };
  const onWheel = (ev) => {
    const p = local(ev), v = vista.current;
    const k = Math.exp(-ev.deltaY * 0.0015);
    const s = Math.max(0.05, Math.min(40, v.s * k)), kk = s / v.s;
    vista.current = { s, x: p[0] - (p[0] - v.x) * kk, y: p[1] - (p[1] - v.y) * kk };
    repintar.current();
  };
  useEffect(() => {
    const el = caja.current;
    const f = (e) => { e.preventDefault(); onWheel(e); };
    el.addEventListener('wheel', f, { passive: false });
    return () => el.removeEventListener('wheel', f);
  });

  useEffect(() => { forzar((x) => x + 1); }, [cadena]);

  return (
    <div className="lienzo" ref={caja} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') { st.current.cursor = null; repintar.current(); } }}>
      <canvas ref={lienzo} />
      <div className="zoom-btns">
        <button className="btn-redondo" onClick={(e) => { e.stopPropagation(); zoomCentro(1.4); }} onPointerDown={(e) => e.stopPropagation()} aria-label="Acercar">+</button>
        <button className="btn-redondo" onClick={(e) => { e.stopPropagation(); zoomCentro(1 / 1.4); }} onPointerDown={(e) => e.stopPropagation()} aria-label="Alejar">−</button>
        <button className="btn-redondo txt" onClick={(e) => { e.stopPropagation(); encuadrar(); }} onPointerDown={(e) => e.stopPropagation()} aria-label="Ver todo el plano">Todo</button>
      </div>
    </div>
  );

  function zoomCentro(k) {
    const c = caja.current, v = vista.current;
    const p = [c.clientWidth / 2, c.clientHeight / 2];
    const s = Math.max(0.05, Math.min(40, v.s * k)), kk = s / v.s;
    vista.current = { s, x: p[0] - (p[0] - v.x) * kk, y: p[1] - (p[1] - v.y) * kk };
    repintar.current();
  }
}

function punto(g, p, px, color, r = 6) {
  g.beginPath(); g.arc(p[0], p[1], r * px, 0, Math.PI * 2);
  g.fillStyle = color; g.fill(); g.lineWidth = 2 * px; g.strokeStyle = '#111'; g.stroke();
}
function linea(g, a, b, color, px, texto) {
  g.strokeStyle = color; g.lineWidth = 3 * px; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
  punto(g, a, px, color); punto(g, b, px, color);
  rotulo(g, texto, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, px);
}
function rotulo(g, texto, x, y, px) {
  g.font = `700 ${18 * px}px system-ui, sans-serif`;
  const w = g.measureText(texto).width;
  g.fillStyle = '#111'; g.fillRect(x - w / 2 - 6 * px, y - 30 * px, w + 12 * px, 24 * px);
  g.fillStyle = '#ffc400'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(texto, x, y - 18 * px);
}
function etiqueta(g, t, x, y, px, fg, bg) {
  g.beginPath(); g.arc(x, y, 11 * px, 0, Math.PI * 2); g.fillStyle = bg; g.fill();
  g.lineWidth = 2 * px; g.strokeStyle = '#111'; g.stroke();
  g.font = `800 ${13 * px}px system-ui, sans-serif`; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y + 0.5 * px);
}
