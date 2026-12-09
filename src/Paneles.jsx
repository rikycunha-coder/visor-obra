// Paneles laterales: capas, colores RAL, materiales y superficie seleccionada.
import { useMemo, useState, useRef, useEffect } from 'react';
import { RAL, RAL_FUENTE } from './ral.js';
import { CAPITULOS, nombreCapitulo, superficies, nombreElemento, etiquetaCara, medidas } from './modelo.js';
import { plantaActiva } from './modelo.js';
import { fmt, fm2, uid, comprimirImagen } from './util.js';
import { dibujarCelda, APAREJOS } from './texturas.js';
import { EstadosCara, Recortador } from './Fotos.jsx';
import { OpcionesAB } from './Visita.jsx';
import { TIPOS_MATERIAL, COLOR_TIPO, deducir, leerPresupuesto } from './presupuesto.js';

export const RAL_MAP = Object.fromEntries(RAL.map(([c, n, h]) => [c, { codigo: c, nombre: n, hex: h }]));
const textoClaro = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 140;
};

export function AvisoRal() {
  return <p className="aviso-ral"><b>Color orientativo.</b> La pantalla no reproduce el color exacto: manda siempre la muestra física RAL. <span className="fuente">Fuente de los valores: {RAL_FUENTE}.</span></p>;
}

// ---------- Arrastrar desde una paleta hasta la maqueta ----------
// Si el dedo se mueve en horizontal, arrastramos; si va en vertical, dejamos que la lista se desplace.
const fantasma = { current: null };
export function crearArrastre(onSoltar, onToque) {
  return (item, etiqueta, color) => ({
    onPointerDown: (e) => {
      if (e.button > 0) return;
      const x0 = e.clientX, y0 = e.clientY, el = e.currentTarget;
      let arrastrando = false;
      const mover = (ev) => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (!arrastrando && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
          arrastrando = true;
          el.setPointerCapture?.(ev.pointerId);
          const f = document.createElement('div');
          f.className = 'fantasma';
          f.innerHTML = `<span style="background:${color}"></span>`;
          f.appendChild(document.createTextNode(etiqueta));
          document.body.appendChild(f);
          fantasma.current = f;
        }
        if (arrastrando) fantasma.current.style.transform = `translate(${ev.clientX - 30}px, ${ev.clientY - 70}px)`;
      };
      const fin = (ev) => {
        window.removeEventListener('pointermove', mover);
        window.removeEventListener('pointerup', fin);
        window.removeEventListener('pointercancel', fin);
        fantasma.current?.remove(); fantasma.current = null;
        if (arrastrando) onSoltar(item, ev.clientX, ev.clientY);
        else if (ev.type === 'pointerup' && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 10) onToque(item);
      };
      window.addEventListener('pointermove', mover);
      window.addEventListener('pointerup', fin);
      window.addEventListener('pointercancel', fin);
    }
  });
}

// ---------- Capas ----------
export function PanelCapas({ planta, obra, capas, setCapas }) {
  const cuenta = useMemo(() => {
    const c = {};
    for (const e of planta.elementos) c[e.capitulo] = (c[e.capitulo] || 0) + 1;
    return c;
  }, [planta]);
  const alterna = (grupo, k) => setCapas({ ...capas, [grupo]: { ...capas[grupo], [k]: capas[grupo][k] === false } });
  const alturaMax = planta.altura + 0.4;
  return (
    <div className="panel-cuerpo">
      <h3>Plantas</h3>
      {[...obra.plantas].sort((a, b) => b.cota - a.cota).map((pl) => {
        const on = capas.plantas?.[pl.id] !== false;
        return (
          <div key={pl.id} className={'fila-capa ' + (on ? 'activa' : '')}>
            <button className="interruptor" aria-pressed={on} onClick={() => setCapas({ ...capas, plantas: { ...(capas.plantas || {}), [pl.id]: !on } })}>
              <span className="marca">{on ? 'Sí' : 'No'}</span><span className="nombre">{pl.nombre}{pl.id === planta.id ? ' (activa)' : ''}</span><span className="cuenta">{pl.elementos.length}</span>
            </button>
          </div>
        );
      })}
      {obra.plantas.length > 1 && <button className={'btn ancho ' + (capas.soloPlanta ? 'on' : '')} onClick={() => setCapas({ ...capas, soloPlanta: !capas.soloPlanta })}>{capas.soloPlanta ? 'Ver todas las plantas' : `Ver solo ${planta.nombre}`}</button>}
      <label className="campo">
        <span>Corte de {planta.nombre} {capas.corte == null ? '(sin corte)' : `a ${fmt(capas.corte)} m del suelo`}</span>
        <input type="range" min="0.2" max={alturaMax} step="0.05" value={capas.corte ?? alturaMax}
          onChange={(e) => { const v = +e.target.value; setCapas({ ...capas, corte: v >= alturaMax - 0.01 ? null : v }); }} />
      </label>
      <div className="fila-botones">
        <button className={'btn ' + (capas.corte != null ? 'on' : '')} onClick={() => setCapas({ ...capas, corte: capas.corte == null ? 1.2 : null })}>{capas.corte == null ? 'Cortar a 1,20 m' : 'Quitar corte'}</button>
        <button className={'btn ' + (capas.explosion ? 'on' : '')} onClick={() => setCapas({ ...capas, explosion: !capas.explosion })}>Vista explosionada</button>
      </div>
      <h3>Capítulos</h3>
      {capas.aislar && <div className="nota">Aislado: <b>{nombreCapitulo(capas.aislar)}</b>. <button className="enlace" onClick={() => setCapas({ ...capas, aislar: null })}>Ver todos</button></div>}
      {CAPITULOS.map((c) => {
        const on = capas.capitulos[c.id] !== false;
        return (
          <div key={c.id} className={'fila-capa ' + (on ? 'activa' : '') + (capas.aislar === c.id ? ' aislada' : '')}>
            <button className="interruptor" aria-pressed={on} onClick={() => alterna('capitulos', c.id)}>
              <span className="marca">{on ? 'Sí' : 'No'}</span><span className="nombre">{c.nombre}</span><span className="cuenta">{cuenta[c.id] || 0}</span>
            </button>
            <button className="btn peq" onClick={() => setCapas({ ...capas, aislar: capas.aislar === c.id ? null : c.id })}>{capas.aislar === c.id ? 'Todos' : 'Aislar'}</button>
          </div>
        );
      })}
      <h3>Fases de obra</h3>
      {obra.fases.map((f) => {
        const on = capas.fases[f] !== false;
        return (
          <div key={f} className={'fila-capa ' + (on ? 'activa' : '')}>
            <button className="interruptor" aria-pressed={on} onClick={() => alterna('fases', f)}>
              <span className="marca">{on ? 'Sí' : 'No'}</span><span className="nombre">{f}</span><span className="cuenta">{planta.elementos.filter((e) => e.fase === f).length}</span>
            </button>
          </div>
        );
      })}
      <button className="btn ancho" onClick={() => setCapas({ capitulos: {}, fases: {}, plantas: {}, soloPlanta: false, aislar: null, corte: null, explosion: false })}>Mostrar todo</button>
    </div>
  );
}

// ---------- Colores RAL ----------
export function PanelRal({ obra, actualizar, pincel, arrastre }) {
  const [q, setQ] = useState('');
  const [verTodos, setVerTodos] = useState(false);
  const fav = obra.ralFavoritos;
  const lista = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^ral\s*/, '');
    if (!s) return RAL;
    return RAL.filter(([c, n]) => c.startsWith(s) || n.toLowerCase().includes(s));
  }, [q]);
  const alternaFav = (c) => actualizar((o) => { o.ralFavoritos = o.ralFavoritos.includes(c) ? o.ralFavoritos.filter((x) => x !== c) : [...o.ralFavoritos, c]; });
  const muestra = (c) => {
    const r = RAL_MAP[c];
    const activo = pincel?.tipo === 'ral' && pincel.ral === c;
    return (
      <div key={c} className={'muestra-ral' + (activo ? ' activa' : '')} {...arrastre({ tipo: 'ral', ral: c }, `RAL ${c}`, r.hex)}
        style={{ background: r.hex, color: textoClaro(r.hex) ? '#fff' : '#111' }} role="button" tabIndex={0}>
        <b>RAL {c}</b><span>{r.nombre}</span>
        <button className={'estrella' + (fav.includes(c) ? ' on' : '')} aria-label={fav.includes(c) ? 'Quitar de favoritos' : 'Añadir a favoritos'}
          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); alternaFav(c); }}>{fav.includes(c) ? '★' : '☆'}</button>
      </div>
    );
  };
  return (
    <div className="panel-cuerpo">
      <p className="ayuda">Toca un color y después las superficies, o arrástralo hasta la maqueta.</p>
      <input className="buscador" inputMode="search" placeholder="Buscar: 9010, 7016, antracita…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!q && <>
        <h3>Favoritos de la obra ({fav.length})</h3>
        <div className="rejilla-ral">{fav.filter((c) => RAL_MAP[c]).map(muestra)}</div>
        {!verTodos && <button className="btn ancho" onClick={() => setVerTodos(true)}>Ver la carta completa ({RAL.length} colores)</button>}
      </>}
      {(q || verTodos) && <>
        <h3>{q ? `${lista.length} resultados` : 'Carta RAL Classic'}</h3>
        <div className="rejilla-ral">{lista.map(([c]) => muestra(c))}</div>
      </>}
      <AvisoRal />
    </div>
  );
}

// ---------- Materiales ----------
export function PanelMateriales({ obra, actualizar, pincel, arrastre, abrirEditor, abrirImportar }) {
  const [q, setQ] = useState('');
  const lista = obra.materiales.filter((m) => !q || [m.nombre, m.referencia, m.fabricante, m.partida, m.tipo].join(' ').toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="panel-cuerpo">
      <div className="fila-botones">
        <button className="btn primario" onClick={() => abrirEditor(null)}>Nuevo material</button>
        <button className="btn" onClick={abrirImportar}>Importar del presupuesto</button>
      </div>
      {obra.materiales.length > 6 && <input className="buscador" placeholder="Buscar material, referencia o partida…" value={q} onChange={(e) => setQ(e.target.value)} />}
      {!obra.materiales.length && <p className="vacio">Aún no hay materiales. Crea uno o impórtalos del presupuesto (.bc3 o Excel).</p>}
      {obra.materiales.length > 0 && <p className="ayuda">Toca un material y después las superficies, o arrástralo hasta la maqueta. El despiece se ve a escala real.</p>}
      <div className="lista-mat">
        {lista.map((m) => (
          <div key={m.id} className={'tarjeta-mat' + (pincel?.tipo === 'material' && pincel.id === m.id ? ' activa' : '')} {...arrastre({ tipo: 'material', id: m.id }, m.nombre, m.color)}>
            <MiniTextura mat={m} />
            <div className="txt">
              <b>{m.nombre}</b>
              <span>{[m.tipo, m.aparejo !== 'continuo' && `${fmt(m.piezaAncho, 0)}×${fmt(m.piezaAlto, 0)} cm`, m.acabado].filter(Boolean).join(' · ')}</span>
              {m.partida && <span className="partida">Partida {m.partida}</span>}
            </div>
            <button className="btn peq" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); abrirEditor(m); }}>Editar</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniTextura({ mat, metros = 1.2, tam = 64 }) {
  const ref = useRef(null);
  useEffect(() => {
    let vivo = true;
    const pinta = (img) => {
      if (!vivo || !ref.current) return;
      const { canvas, anchoM, altoM } = dibujarCelda(mat, img);
      const c = ref.current, g = c.getContext('2d');
      c.width = c.height = tam * 2;
      const pat = g.createPattern(canvas, 'repeat');
      const k = (tam * 2) / metros;
      pat.setTransform(new DOMMatrix().scale((anchoM * k) / canvas.width, (altoM * k) / canvas.height));
      g.fillStyle = pat; g.fillRect(0, 0, c.width, c.height);
    };
    if (mat.textura) { const i = new Image(); i.onload = () => pinta(i); i.src = mat.textura; } else pinta(null);
    return () => { vivo = false; };
  }, [mat, metros, tam]);
  return <canvas ref={ref} className="mini-tex" style={{ width: tam, height: tam }} />;
}

// ---------- Superficie seleccionada ----------
export function PanelSuperficie({ obra, planta, seleccion, setSeleccion, actualizar, irA }) {
  const lista = superficies(planta);
  const todas = useMemo(() => obra.plantas.flatMap((p) => superficies(p)), [obra.plantas]);
  const el = seleccion && planta.elementos.find((e) => e.id === seleccion.elId);
  const resumen = useMemo(() => {
    const r = new Map();
    for (const s of todas) {
      const a = s.acabado;
      let k = 'Sin acabado', pres = null, ud = 'm²';
      if (a?.tipo === 'ral') k = `RAL ${a.ral} ${RAL_MAP[a.ral]?.nombre || ''}`;
      if (a?.tipo === 'material') {
        const m = obra.materiales.find((x) => x.id === a.id);
        k = m?.nombre || 'Material borrado';
        if (m?.unidad) ud = m.unidad;
        if (m?.cantidadPresupuesto != null) pres = m.cantidadPresupuesto;
      }
      // cada material se mide en su unidad: m², metros lineales o unidades
      const v = r.get(k) || { m2: 0, pres, ud };
      v.m2 += (ud === 'ml' ? s.ml : ud === 'ud' ? s.ud : s.m2) || 0;
      r.set(k, v);
    }
    return [...r.entries()].sort((a, b) => b[1].m2 - a[1].m2);
  }, [todas, obra.materiales]);
  const cant = (v, ud) => (ud === 'm²' ? fm2(v) : ud === 'ml' ? `${fmt(v)} ml` : `${fmt(v, 0)} ud`);
  return (
    <div className="panel-cuerpo">
      {!el && <p className="vacio">Toca una superficie de la maqueta para ver su nombre, sus medidas y su acabado.</p>}
      {el && Object.keys(el.caras).map((cara) => {
        if (seleccion.cara && seleccion.cara !== cara) return null;
        const a = el.caras[cara];
        const m = medidas(el, planta);
        return (
          <div key={cara} className="ficha">
            <h3>{nombreElemento(el, planta)} · {etiquetaCara[cara]}</h3>
            <dl>
              <dt>Capítulo</dt><dd>{nombreCapitulo(el.capitulo)}</dd>
              <dt>Medidas</dt><dd>{m.texto}</dd>
              <dt>Superficie</dt><dd className="grande">{fm2(m.superficie)}</dd>
              <dt>Acabado</dt><dd><Acabado a={a} obra={obra} /></dd>
            </dl>
            <div className="fila-botones">
              {a && <button className="btn" onClick={() => actualizar((o) => { plantaActiva(o).elementos.find((x) => x.id === el.id).caras[cara] = null; })}>Quitar acabado</button>}
              <button className="btn" onClick={() => irA('ral')}>Elegir RAL</button>
              <button className="btn" onClick={() => irA('materiales')}>Elegir material</button>
            </div>
            {seleccion.cara && <OpcionesAB el={el} cara={cara} obra={obra} actualizar={actualizar} />}
            {seleccion.cara && <EstadosCara el={el} caras={[cara]} actualizar={actualizar} />}
          </div>
        );
      })}
      {el && !seleccion.cara && <EstadosCara el={el} caras={Object.keys(el.caras)} actualizar={actualizar} />}
      {el && seleccion.cara && el.caras[seleccion.cara === 'A' ? 'B' : 'A'] !== undefined && (
        <button className="btn ancho" onClick={() => setSeleccion({ elId: el.id, cara: seleccion.cara === 'A' ? 'B' : 'A' })}>Ver la otra cara del muro</button>
      )}
      <h3>Mediciones por acabado</h3>
      <table className="tabla">
        <thead><tr><th>Acabado</th><th className="num">Maqueta</th><th className="num">Presupuesto</th></tr></thead>
        <tbody>{resumen.map(([k, v]) => {
          const dif = v.pres != null && v.pres > 0 ? (v.m2 - v.pres) / v.pres : null;
          return (
            <tr key={k}><td>{k}</td><td className="num">{cant(v.m2, v.ud)}</td>
              <td className="num">{v.pres != null ? <>{cant(v.pres, v.ud)}{dif != null && <small className={Math.abs(dif) > 0.05 ? 'dif mal' : 'dif'}>{dif > 0 ? '+' : ''}{fmt(dif * 100, 0)} %</small>}</> : '—'}</td></tr>
          );
        })}</tbody>
      </table>
      <p className="ayuda">Todas las plantas. Paredes: largo a eje × altura, descontando huecos. Suelos y techos: área del contorno. Rodapiés y barandillas en metros lineales; carpinterías y pilares por unidades si el material está en «ud». «Presupuesto» es la cantidad de la partida importada (de toda la obra); la diferencia se marca en rojo si pasa del 5 %.</p>
    </div>
  );
}
export function Acabado({ a, obra }) {
  if (!a) return <span className="gris">Sin acabado</span>;
  if (a.tipo === 'ral') {
    const r = RAL_MAP[a.ral];
    return <span className="acabado"><i style={{ background: r?.hex }} /> <b>RAL {a.ral}</b> {r?.nombre}</span>;
  }
  const m = obra.materiales.find((x) => x.id === a.id);
  if (!m) return <span className="gris">Material borrado</span>;
  return <span className="acabado"><MiniTextura mat={m} tam={28} metros={0.8} /> <b>{m.nombre}</b>{m.referencia ? ` · ref. ${m.referencia}` : ''}</span>;
}

// ---------- Editor de material ----------
export function EditorMaterial({ inicial, cerrar, guardar, borrar, fotos = [], plantilla = null }) {
  const [m, setM] = useState(() => inicial || {
    id: uid('mat'), nombre: '', tipo: 'Baldosa cerámica', fabricante: '', referencia: '', piezaAncho: 60, piezaAlto: 60, junta: 2,
    aparejo: 'recto', acabado: 'Mate', color: '#d9d3c7', colorJunta: '#9a9a96', textura: null, unidad: 'm²', partida: '', ...plantilla
  });
  const [cargando, setCargando] = useState(false);
  const [recortar, setRecortar] = useState(null); // foto de la que sacar la textura
  const [elegirFoto, setElegirFoto] = useState(false);
  const set = (k) => (e) => setM({ ...m, [k]: e.target.type === 'number' ? parseFloat(e.target.value) || 0 : e.target.value });
  const foto = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setCargando(true);
    try { const r = await comprimirImagen(f, 1024, 0.8); setM({ ...m, textura: r.src }); } finally { setCargando(false); }
  };
  return (
    <>
    {recortar && <Recortador src={recortar} titulo="Trozo de foto para la textura" cerrar={() => setRecortar(null)} usar={(src) => { setM((x) => ({ ...x, textura: src })); setRecortar(null); }} />}
    <div className="modal-fondo">
      <div className="modal grande">
        <h2>{inicial ? 'Editar material' : 'Nuevo material'}</h2>
        <div className="dos-col">
          <div className="form">
            <label className="campo"><span>Nombre</span><input value={m.nombre} onChange={set('nombre')} placeholder="Porcelánico gris salón" /></label>
            <label className="campo"><span>Tipo</span><select value={m.tipo} onChange={(e) => setM({ ...m, tipo: e.target.value, color: inicial ? m.color : COLOR_TIPO[e.target.value] })}>{TIPOS_MATERIAL.map((t) => <option key={t}>{t}</option>)}</select></label>
            <div className="fila-campos">
              <label className="campo"><span>Fabricante</span><input value={m.fabricante} onChange={set('fabricante')} /></label>
              <label className="campo"><span>Referencia</span><input value={m.referencia} onChange={set('referencia')} /></label>
            </div>
            <div className="fila-campos">
              <label className="campo"><span>Pieza ancho (cm)</span><input type="number" inputMode="decimal" value={m.piezaAncho} onChange={set('piezaAncho')} /></label>
              <label className="campo"><span>Pieza alto (cm)</span><input type="number" inputMode="decimal" value={m.piezaAlto} onChange={set('piezaAlto')} /></label>
              <label className="campo"><span>Junta (mm)</span><input type="number" inputMode="decimal" value={m.junta} onChange={set('junta')} /></label>
            </div>
            <label className="campo"><span>Aparejo</span><select value={m.aparejo} onChange={set('aparejo')}>{APAREJOS.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select></label>
            <div className="fila-campos">
              <label className="campo"><span>Acabado</span><input value={m.acabado} onChange={set('acabado')} placeholder="Mate, pulido, antideslizante…" /></label>
              <label className="campo"><span>Unidad</span><select value={m.unidad} onChange={set('unidad')}><option>m²</option><option>ml</option><option>ud</option></select></label>
            </div>
            <div className="fila-campos">
              <label className="campo"><span>Color base</span><input type="color" value={m.color} onChange={set('color')} /></label>
              <label className="campo"><span>Color de junta</span><input type="color" value={m.colorJunta} onChange={set('colorJunta')} /></label>
            </div>
            <label className="campo"><span>Partida del presupuesto</span><input value={m.partida} onChange={set('partida')} placeholder="Código y descripción" /></label>
          </div>
          <div>
            <div className="vista-previa">
              <MiniTextura mat={m} tam={240} metros={2} />
              <span className="regla">2 m × 2 m a escala</span>
            </div>
            <label className="btn ancho subir">
              {cargando ? 'Reduciendo foto…' : m.textura ? 'Cambiar foto de la textura' : 'Foto del material o la muestra'}
              <input type="file" accept="image/*" onChange={foto} hidden />
            </label>
            {m.textura && <button className="btn ancho" onClick={() => setRecortar(m.textura)}>Recortar un trozo de esta foto</button>}
            {fotos.length > 0 && <button className="btn ancho" onClick={() => setElegirFoto(!elegirFoto)}>Sacarla de una foto de obra</button>}
            {elegirFoto && <div className="mini-fotos">{fotos.map((f) => <img key={f.id} src={f.src} alt={f.nota} onClick={() => { setElegirFoto(false); setRecortar(f.src); }} />)}</div>}
            {m.textura && <button className="btn ancho" onClick={() => setM({ ...m, textura: null })}>Quitar foto (usar color base)</button>}
            <p className="ayuda">La foto se reduce en la propia tablet (unos 150 KB) y se recorta pieza a pieza según el formato.</p>
          </div>
        </div>
        <div className="pie-modal">
          {inicial && <button className="btn peligro" onClick={() => borrar(m.id)}>Borrar material</button>}
          <span className="hueco" />
          <button className="btn" onClick={cerrar}>Cancelar</button>
          <button className="btn primario" disabled={!m.nombre.trim()} onClick={() => guardar(m)}>Guardar</button>
        </div>
      </div>
    </div>
    </>
  );
}

// ---------- Importar del presupuesto ----------
export function ImportarPresupuesto({ cerrar, importar, yaImportados }) {
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState('');
  const [marcados, setMarcados] = useState(new Set());
  const [q, setQ] = useState('');
  const [cap, setCap] = useState('');
  const leer = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setError('');
    try {
      const r = await leerPresupuesto(f);
      if (!r.length) throw new Error('No he encontrado partidas con unidad en ese archivo.');
      setFilas(r);
      // Por defecto marcamos las partidas en m² de acabados (lo más habitual de enseñar a la D.F.)
      setMarcados(new Set(r.filter((x) => x.ud === 'm²' && /pav|revest|alicat|pint|solad|techo|acab|enrajol|cel ras|sostre|arrebos|enguix/i.test(x.capitulo + ' ' + x.resumen) && !yaImportados.has(x.codigo)).map((x) => x.codigo)));
    } catch (err) { setError(err.message); }
  };
  const capitulos = filas ? [...new Set(filas.map((f) => f.capitulo))] : [];
  const visibles = (filas || []).filter((f) => (!cap || f.capitulo === cap) && (!q || (f.codigo + ' ' + f.resumen).toLowerCase().includes(q.toLowerCase())));
  const alterna = (c) => { const s = new Set(marcados); s.has(c) ? s.delete(c) : s.add(c); setMarcados(s); };
  const hacer = () => {
    const mats = filas.filter((f) => marcados.has(f.codigo)).map((f) => {
      const d = deducir(f.resumen + ' ' + f.texto);
      return {
        id: uid('mat'), nombre: f.resumen.slice(0, 80), tipo: d.tipo, fabricante: '', referencia: '', piezaAncho: d.piezaAncho, piezaAlto: d.piezaAlto,
        junta: d.aparejo === 'continuo' ? 0 : 2, aparejo: d.aparejo, acabado: '', color: COLOR_TIPO[d.tipo], colorJunta: '#9a9a96', textura: null,
        unidad: f.ud, partida: `${f.codigo} ${f.resumen}`.slice(0, 140), codigoPartida: f.codigo, capituloPresupuesto: f.capitulo, cantidadPresupuesto: f.cantidad ?? null
      };
    });
    importar(mats);
  };
  return (
    <div className="modal-fondo">
      <div className="modal grande">
        <h2>Importar materiales del presupuesto</h2>
        {!filas && <>
          <p>Sube el presupuesto o las mediciones: <b>.bc3</b> (Presto, Arquímedes, TCQ…) o <b>Excel</b>. Del Excel se leen todas las hojas, en castellano o catalán, y la cantidad de cada partida para compararla con lo medido en la maqueta.</p>
          <label className="btn primario ancho subir">Elegir archivo del presupuesto<input type="file" accept=".bc3,.xlsx,.xls,.csv,.ods" onChange={leer} hidden /></label>
          {error && <p className="error">{error}</p>}
        </>}
        {filas && <>
          <p>{filas.length} partidas encontradas. Marca las que quieras tener como material (después podrás añadir foto, formato y referencia).</p>
          <div className="fila-campos">
            <input className="buscador" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="buscador" value={cap} onChange={(e) => setCap(e.target.value)}><option value="">Todos los capítulos</option>{capitulos.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          <div className="fila-botones">
            <button className="btn peq" onClick={() => setMarcados(new Set([...marcados, ...visibles.map((v) => v.codigo)]))}>Marcar las {visibles.length} visibles</button>
            <button className="btn peq" onClick={() => { const s = new Set(marcados); visibles.forEach((v) => s.delete(v.codigo)); setMarcados(s); }}>Desmarcar visibles</button>
          </div>
          <div className="lista-import">
            {visibles.slice(0, 400).map((f) => (
              <label key={f.codigo} className={'fila-import' + (marcados.has(f.codigo) ? ' on' : '')}>
                <input type="checkbox" checked={marcados.has(f.codigo)} onChange={() => alterna(f.codigo)} />
                <span className="cod">{f.codigo}</span><span className="ud">{f.cantidad != null ? `${fmt(f.cantidad)} ` : ''}{f.ud}</span>
                <span className="res">{f.resumen}{yaImportados.has(f.codigo) && <em> (ya está en la paleta)</em>}<small>{f.hoja ? `${f.hoja} · ` : ''}{f.capitulo}</small></span>
              </label>
            ))}
          </div>
        </>}
        <div className="pie-modal">
          <span className="hueco" />
          <button className="btn" onClick={cerrar}>Cancelar</button>
          {filas && <button className="btn primario" disabled={!marcados.size} onClick={hacer}>Importar {marcados.size} materiales</button>}
        </div>
      </div>
    </div>
  );
}
