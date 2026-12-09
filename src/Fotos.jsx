// Fase 2: fotos de obra ancladas a la maqueta, comparación foto-maqueta, estados con fecha y línea de tiempo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ESTADOS, estadoInfo, estadoEn, fechasObra, hoy, nuevaFoto, plantaActiva, etiquetaCara } from './modelo.js';
import { comprimirImagen, cargarImagen } from './util.js';

const fFecha = (f) => (f ? new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const buscarEl = (o, id) => { for (const p of o.plantas) { const e = p.elementos.find((x) => x.id === id); if (e) return e; } return null; };

// ---------- Estado de una superficie (con fecha e historial) ----------
export function EstadosCara({ el, caras, actualizar }) {
  const [fecha, setFecha] = useState(hoy());
  const [nota, setNota] = useState('');
  const actual = estadoEn(el, caras[0], null);
  const poner = (estado) => {
    actualizar((o) => {
      const e = buscarEl(o, el.id);
      if (!e) return;
      e.estados = e.estados || {};
      for (const c of caras) {
        const h = (e.estados[c] = e.estados[c] || []);
        // un estado por día y cara: si ya había uno ese día, se cambia
        const i = h.findIndex((x) => x.fecha === fecha);
        const reg = { estado, fecha, nota: nota.trim() };
        if (i >= 0) h[i] = reg; else h.push(reg);
        h.sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
      }
    });
    setNota('');
  };
  const quitar = (c, i) => actualizar((o) => { const e = buscarEl(o, el.id); e?.estados?.[c]?.splice(i, 1); });
  const historial = caras.flatMap((c) => (el.estados?.[c] || []).map((x, i) => ({ ...x, c, i }))).sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  return (
    <div className="estados">
      <h3>Estado {caras.length > 1 ? '(todas las caras)' : ''}</h3>
      <p className="dato">Ahora: {actual ? <span className="chip-estado" style={{ '--c': estadoInfo(actual.estado)?.color }}>{estadoInfo(actual.estado)?.nombre} · {fFecha(actual.fecha)}</span> : <span className="gris">sin estado</span>}</p>
      <div className="fila-campos">
        <label className="campo"><span>Fecha</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value || hoy())} /></label>
        <label className="campo"><span>Nota (opcional)</span><input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Pedido nº, quién lo aprueba…" /></label>
      </div>
      <div className="rejilla-estados">
        {ESTADOS.map((s) => (
          <button key={s.id} className={'btn-estado' + (actual?.estado === s.id ? ' on' : '')} style={{ '--c': s.color }} onClick={() => poner(s.id)}>{s.nombre}</button>
        ))}
      </div>
      {historial.length > 0 && (
        <ul className="historial">
          {historial.map((x) => (
            <li key={x.c + x.i + x.fecha}>
              <span className="punto" style={{ background: estadoInfo(x.estado)?.color }} />
              <b>{fFecha(x.fecha)}</b> {estadoInfo(x.estado)?.nombre}{caras.length > 1 ? ` (${etiquetaCara[x.c]})` : ''}{x.nota ? ` · ${x.nota}` : ''}
              <button className="btn peq" onClick={() => quitar(x.c, x.i)} aria-label="Quitar este registro">✕</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- Lista de fotos ----------
export function PanelFotos({ obra, planta, actualizar, avisar, setOcupado, comparar, anclar, tiempo }) {
  const fotos = obra.fotos || [];
  const subir = async (files) => {
    if (!files?.length) return;
    setOcupado(`Reduciendo ${files.length} foto${files.length > 1 ? 's' : ''}…`);
    const nuevas = [];
    try {
      for (const f of files) {
        const r = await comprimirImagen(f, 1600, 0.8);
        // fecha: la del archivo (la de la cámara casi siempre); se puede cambiar después
        const fecha = new Date(f.lastModified || Date.now()).toISOString().slice(0, 10);
        nuevas.push({ ...nuevaFoto(r.src, r.w, r.h, fecha), plantaId: planta.id, nota: f.name.replace(/\.[^.]+$/, '') });
      }
      actualizar((o) => { o.fotos = [...(o.fotos || []), ...nuevas]; });
    } catch (e) { avisar('No se pudo leer la foto: ' + e.message, 'error'); }
    finally { setOcupado(''); }
    if (nuevas.length === 1) anclar(nuevas[0].id);
    else avisar(`${nuevas.length} fotos añadidas. Toca «Fijar en la maqueta» en cada una para ponerla en su sitio.`);
  };
  const grupos = useMemo(() => {
    const g = new Map();
    for (const f of [...fotos].sort((a, b) => (a.fecha < b.fecha ? 1 : -1))) { if (!g.has(f.fecha)) g.set(f.fecha, []); g.get(f.fecha).push(f); }
    return [...g.entries()];
  }, [fotos]);
  const cambia = (id, k, v) => actualizar((o) => { const f = o.fotos.find((x) => x.id === id); if (f) f[k] = v; });
  const borrar = (id) => actualizar((o) => { o.fotos = o.fotos.filter((x) => x.id !== id); });
  return (
    <div className="panel-cuerpo">
      <label className="btn primario ancho subir">
        Subir fotos de obra
        <input type="file" accept="image/*" multiple hidden onChange={(e) => { subir([...e.target.files]); e.target.value = ''; }} />
      </label>
      <p className="ayuda">Se reducen en la tablet (unos 300 KB cada una). Después se fijan al punto de vista de la maqueta desde el que se hicieron.</p>
      {!fotos.length && <p className="vacio">Aún no hay fotos.</p>}
      {grupos.map(([fecha, fs]) => (
        <div key={fecha} className={'grupo-fotos' + (tiempo?.activa && fecha > tiempo.fecha ? ' futuro' : '')}>
          <h3>{fFecha(fecha)}</h3>
          {fs.map((f) => (
            <div key={f.id} className="ficha-foto">
              <img src={f.src} alt={f.nota || 'Foto de obra'} onClick={() => (f.vista ? comparar(f.id) : anclar(f.id))} />
              <div className="datos-foto">
                <input className="nota-foto" value={f.nota} placeholder="Nota" onChange={(e) => cambia(f.id, 'nota', e.target.value)} />
                <input type="date" value={f.fecha} onChange={(e) => e.target.value && cambia(f.id, 'fecha', e.target.value)} />
                <span className="gris">{obra.plantas.find((p) => p.id === f.plantaId)?.nombre || ''}{f.vista ? ' · fijada' : ' · sin fijar'}</span>
                <div className="fila-botones">
                  {f.vista && <button className="btn primario" onClick={() => comparar(f.id)}>Comparar</button>}
                  <button className="btn" onClick={() => anclar(f.id)}>{f.vista ? 'Volver a fijar' : 'Fijar en la maqueta'}</button>
                  <button className="btn peligro" onClick={() => borrar(f.id)} aria-label="Borrar foto">Borrar</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ---------- Foto sobre la maqueta: calco, deslizador y lado a lado ----------
export function Comparador({ foto, anclando, visor, fijar, cerrar, usarTextura }) {
  const [modo, setModo] = useState(anclando ? 'calco' : 'deslizador');
  const [opacidad, setOpacidad] = useState(anclando ? 0.5 : 0.75);
  const [corte, setCorte] = useState(0.5);
  const [captura, setCaptura] = useState(null);
  useEffect(() => { if (modo === 'lado') setCaptura(visor.current?.captura()); }, [modo, visor]);
  const caja = useRef(null);
  const arrastrar = (e) => {
    if (modo !== 'deslizador' || !(e.buttons & 1) && e.type === 'pointermove') return;
    const r = caja.current.getBoundingClientRect();
    setCorte(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };
  const img = <img src={foto.src} alt="Foto de obra" draggable={false} />;
  return (
    <>
      {modo !== 'lado' && (
        <div ref={caja} className={'calco' + (modo === 'deslizador' ? ' con-deslizador' : '')}
          onPointerDown={modo === 'deslizador' ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); arrastrar(e); } : undefined}
          onPointerMove={modo === 'deslizador' ? arrastrar : undefined}>
          <div className="calco-foto" style={modo === 'calco' ? { opacity: opacidad } : { clipPath: `inset(0 ${(1 - corte) * 100}% 0 0)` }}>{img}</div>
          {modo === 'deslizador' && <div className="raya-corte" style={{ left: `${corte * 100}%` }}><span>◀ foto · maqueta ▶</span></div>}
        </div>
      )}
      {modo === 'lado' && (
        <div className="lado-a-lado">
          <figure>{img}<figcaption>Foto · {fFecha(foto.fecha)}</figcaption></figure>
          <figure>{captura && <img src={captura} alt="Maqueta desde el mismo punto" />}<figcaption>Maqueta</figcaption></figure>
        </div>
      )}
      <div className="barra-comparar">
        {anclando ? <span className="txt"><b>Gira y acerca la maqueta</b> hasta que coincida con la foto. Luego pulsa «Fijar aquí».</span>
          : <span className="txt"><b>{foto.nota || 'Foto'}</b> · {fFecha(foto.fecha)}</span>}
        <div className="segmentos">
          {[['calco', 'Calco'], ['deslizador', 'Deslizador'], ['lado', 'Lado a lado']].map(([k, n]) => (
            <button key={k} className={modo === k ? 'on' : ''} onClick={() => setModo(k)} disabled={anclando && k === 'lado'}>{n}</button>
          ))}
        </div>
        {modo === 'calco' && <label className="deslizador-op">Foto <input type="range" min="0" max="1" step="0.05" value={opacidad} onChange={(e) => setOpacidad(+e.target.value)} /></label>}
        {anclando && <button className="btn primario" onClick={fijar}>Fijar aquí</button>}
        {!anclando && <button className="btn" onClick={() => usarTextura(foto)}>Sacar textura</button>}
        <button className="btn" onClick={cerrar}>{anclando ? 'Cancelar' : 'Cerrar'}</button>
      </div>
    </>
  );
}

// ---------- Recortar un trozo de foto (para texturas) ----------
export function Recortador({ src, titulo = 'Elige el trozo de foto', cerrar, usar }) {
  const [rect, setRect] = useState({ x: 0.3, y: 0.3, w: 0.4, h: 0.4 });
  const [trabajando, setTrabajando] = useState(false);
  const caja = useRef(null);
  const ini = useRef(null);
  const pos = (e) => { const r = caja.current.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
  const down = (e) => { e.currentTarget.setPointerCapture(e.pointerId); ini.current = pos(e); setRect({ x: ini.current[0], y: ini.current[1], w: 0, h: 0 }); };
  const move = (e) => {
    if (!ini.current) return;
    const [x, y] = pos(e), [x0, y0] = ini.current;
    setRect({ x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) });
  };
  const up = () => { ini.current = null; setRect((r) => (r.w < 0.03 || r.h < 0.03 ? { x: 0.3, y: 0.3, w: 0.4, h: 0.4 } : r)); };
  const recortar = async () => {
    setTrabajando(true);
    try {
      const i = await cargarImagen(src);
      const W = i.naturalWidth, H = i.naturalHeight;
      const c = document.createElement('canvas');
      c.width = Math.max(8, Math.round(rect.w * W)); c.height = Math.max(8, Math.round(rect.h * H));
      c.getContext('2d').drawImage(i, rect.x * W, rect.y * H, rect.w * W, rect.h * H, 0, 0, c.width, c.height);
      const r = await comprimirImagen(c.toDataURL('image/jpeg', 0.92), 1024, 0.82);
      usar(r.src);
    } finally { setTrabajando(false); }
  };
  return (
    <div className="modal-fondo">
      <div className="modal grande">
        <h2>{titulo}</h2>
        <p className="ayuda">Arrastra el dedo sobre la foto para marcar un trozo recto del material, sin sombras ni bordes.</p>
        <div className="recorte" ref={caja} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <img src={src} alt="" draggable={false} />
          <div className="marco-recorte" style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }} />
        </div>
        <div className="pie-modal">
          <span className="hueco" />
          <button className="btn" onClick={cerrar}>Cancelar</button>
          <button className="btn primario" disabled={trabajando} onClick={recortar}>{trabajando ? 'Recortando…' : 'Usar este trozo'}</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Línea de tiempo ----------
export function BarraTiempo({ obra, tiempo, setTiempo }) {
  const fechas = useMemo(() => fechasObra(obra), [obra]);
  const ini = fechas[0] || hoy(), fin = [fechas.at(-1) || hoy(), hoy()].sort().at(-1);
  const dia = (f) => Math.round((new Date(f + 'T12:00:00') - new Date(ini + 'T12:00:00')) / 864e5);
  const deDia = (n) => { const d = new Date(ini + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const total = Math.max(1, dia(fin));
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (!play) return;
    const t = setInterval(() => {
      setTiempo((s) => {
        const sig = fechas.find((f) => f > s.fecha);
        if (!sig) { setPlay(false); return s; }
        return { ...s, fecha: sig };
      });
    }, 1100);
    return () => clearInterval(t);
  }, [play, fechas, setTiempo]);
  const saltar = (dir) => {
    const f = dir > 0 ? fechas.find((x) => x > tiempo.fecha) : [...fechas].reverse().find((x) => x < tiempo.fecha);
    if (f) setTiempo({ ...tiempo, fecha: f });
  };
  return (
    <div className="barra-tiempo">
      <div className="fila-tiempo">
        <button className="btn-redondo" aria-label="Fecha anterior con cambios" onClick={() => saltar(-1)}>◀</button>
        <button className="btn-redondo" aria-label={play ? 'Pausa' : 'Reproducir'} onClick={() => { if (!play && tiempo.fecha >= (fechas.at(-1) || '')) setTiempo({ ...tiempo, fecha: ini }); setPlay(!play); }}>{play ? '❚❚' : '▶'}</button>
        <button className="btn-redondo" aria-label="Fecha siguiente con cambios" onClick={() => saltar(1)}>▶▶</button>
        <div className="eje">
          <input type="range" min="0" max={total} value={Math.min(total, Math.max(0, dia(tiempo.fecha)))} onChange={(e) => setTiempo({ ...tiempo, fecha: deDia(+e.target.value) })} aria-label="Fecha" />
          <div className="marcas">{fechas.map((f) => <span key={f} style={{ left: `${(dia(f) / total) * 100}%` }} />)}</div>
        </div>
        <b className="fecha-tiempo">{fFecha(tiempo.fecha)}</b>
      </div>
      <div className="fila-tiempo">
        <div className="segmentos">
          <button className={tiempo.modo === 'obra' ? 'on' : ''} onClick={() => setTiempo({ ...tiempo, modo: 'obra' })}>Cómo está la obra</button>
          <button className={tiempo.modo === 'estado' ? 'on' : ''} onClick={() => setTiempo({ ...tiempo, modo: 'estado' })}>Colores de estado</button>
        </div>
        {tiempo.modo === 'estado'
          ? <div className="leyenda">{ESTADOS.map((s) => <span key={s.id}><i style={{ background: s.color }} />{s.nombre}</span>)}<span><i style={{ background: '#fff' }} />Sin estado</span></div>
          : <span className="gris leyenda">Lo terminado se ve con su acabado; en ejecución, medio transparente; lo demás, en fantasma.</span>}
        <button className="btn" onClick={() => { setPlay(false); setTiempo({ ...tiempo, activa: false }); }}>Cerrar</button>
      </div>
    </div>
  );
}

export { buscarEl, fFecha, plantaActiva };
