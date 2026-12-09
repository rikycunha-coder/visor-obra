import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { produce } from 'immer';
import EditorPlano from './EditorPlano.jsx';
import Visor3D from './Visor3D.jsx';
import { PanelCapas, PanelRal, PanelMateriales, PanelSuperficie, EditorMaterial, ImportarPresupuesto, crearArrastre, RAL_MAP } from './Paneles.jsx';
import { nuevaObra, nuevoHueco, TIPOS_MURO, TIPOS_ZONA, CAPITULOS, nombreElemento, medidas, etiquetaTipo, largoMuro } from './modelo.js';
import { cargarLocal, guardarLocal, exportarObra, leerArchivoObra, pedirPersistencia } from './almacen.js';
import { cargarPlano } from './plano.js';
import { detectarMuros } from './deteccion.js';
window.__detectarMuros = detectarMuros; // para pruebas automáticas
import { fmt, fm, fm2, parseNum, perimetro, areaPoligono } from './util.js';
import { Icono } from './iconos.jsx';

const HERRAMIENTAS = [
  { id: 'mover', nombre: 'Mover y elegir' },
  { id: 'calibrar', nombre: 'Calibrar' },
  { id: 'muro', nombre: 'Muro' },
  { id: 'hueco', nombre: 'Hueco' },
  { id: 'zona', nombre: 'Zona' },
  { id: 'forjado', nombre: 'Forjado' }
];

export default function App() {
  const [obra, setObraEstado] = useState(null);
  const historial = useRef({ atras: [], adelante: [] });
  const [vista, setVista] = useState('plano');
  const [herramienta, setHerramienta] = useState('mover');
  const [opciones, setOpciones] = useState({ tipoMuro: 'cerramiento', tipoZona: 'pavimento', tipoHueco: 'ventana', altura: 2.7, orto: true });
  const [seleccion, setSeleccion] = useState(null);
  const [capas, setCapas] = useState({ capitulos: {}, fases: {}, aislar: null, corte: null, explosion: false });
  const [pestana, setPestana] = useState('capas');
  const [pincel, setPincel] = useState(null);
  const [propuestas, setPropuestas] = useState([]);
  const [guardado, setGuardado] = useState('');
  const [aviso, setAviso] = useState(null);
  const [dialogo, setDialogo] = useState(null);
  const [editorMat, setEditorMat] = useState(undefined);
  const [importando, setImportando] = useState(false);
  const [menu, setMenu] = useState(false);
  const [ocupado, setOcupado] = useState('');
  const cadenaRef = useRef(null);
  const [cadena, setCadena] = useState(null);
  const visor = useRef(null);
  const entradaPlano = useRef(null), entradaObra = useRef(null);

  // ---------- Cargar la obra guardada en el dispositivo ----------
  useEffect(() => {
    cargarLocal().then((o) => setObraEstado(o || nuevaObra('Mi obra')));
    pedirPersistencia();
  }, []);
  // Guardado automático al momento (medio segundo después del último cambio)
  useEffect(() => {
    if (!obra) return;
    setGuardado('guardando');
    const t = setTimeout(() => guardarLocal(obra).then(() => setGuardado('ok')).catch(() => setGuardado('error')), 500);
    return () => clearTimeout(t);
  }, [obra]);

  const actualizar = useCallback((fn) => {
    setObraEstado((prev) => {
      const sig = produce(prev, fn);
      if (sig !== prev) {
        historial.current.atras.push(prev);
        if (historial.current.atras.length > 60) historial.current.atras.shift();
        historial.current.adelante = [];
      }
      return sig;
    });
  }, []);
  const deshacer = () => {
    if (cadenaRef.current) { cadenaRef.current = null; setCadena(null); return; }
    const h = historial.current;
    if (!h.atras.length) return;
    setObraEstado((prev) => { h.adelante.push(prev); return h.atras.pop(); });
  };
  const rehacer = () => {
    const h = historial.current;
    if (!h.adelante.length) return;
    setObraEstado((prev) => { h.atras.push(prev); return h.adelante.pop(); });
  };

  const avisar = useCallback((texto, tipo = 'info') => {
    setAviso({ texto, tipo, t: Date.now() });
  }, []);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), 4500); return () => clearTimeout(t); }, [aviso]);

  const pedir = useCallback((d) => new Promise((res) => setDialogo({ ...d, res })), []);

  // Teclado (PC): deshacer, borrar, escape
  useEffect(() => {
    const f = (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? rehacer() : deshacer(); }
      if (e.key === 'Escape') { cadenaRef.current = null; setCadena(null); setPincel(null); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && seleccion && vista === 'plano') borrarSeleccion();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  });

  const planta = obra?.plantas[0];
  useEffect(() => { if (planta) setOpciones((o) => ({ ...o, altura: planta.altura })); }, [planta?.altura]); // eslint-disable-line

  if (!obra) return <div className="cargando">Abriendo la obra guardada…</div>;

  // ---------- Plano ----------
  const subirPlano = async (file) => {
    if (!file) return;
    setOcupado('Preparando el plano…');
    try {
      const plano = await cargarPlano(file);
      const habia = planta.plano;
      actualizar((o) => {
        const p = o.plantas[0];
        p.plano = { src: plano.src, w: plano.w, h: plano.h, nombreArchivo: plano.nombreArchivo };
        if (!habia) { p.escala = null; p.calibracion = null; p.elementos = []; }
      });
      setHerramienta('calibrar');
      avisar(plano.paginas > 1 ? `El PDF tiene ${plano.paginas} páginas: he usado la primera. Ahora calibra la escala.` : 'Plano cargado. Ahora calibra la escala: marca dos puntos de una cota conocida.');
    } catch (e) {
      avisar(e.message, 'error');
    } finally { setOcupado(''); }
  };
  const probarEjemplo = async () => {
    setOcupado('Abriendo la obra de ejemplo…');
    try {
      const r = await fetch('./ejemplo.obra.json');
      const o = (await r.json()).obra;
      historial.current = { atras: [], adelante: [] };
      setObraEstado(o);
      setSeleccion(null); setPropuestas([]);
      avisar('Obra de ejemplo abierta. Puedes cambiarla, trazar más o pasar a la maqueta 3D.');
    } catch { avisar('No se pudo abrir el ejemplo.', 'error'); }
    finally { setOcupado(''); }
  };
  const probarPlanoEjemplo = async () => {
    const r = await fetch('./ejemplo.pdf');
    const b = await r.blob();
    subirPlano(new File([b], 'plano-ejemplo.pdf', { type: 'application/pdf' }));
  };

  const detectar = async () => {
    if (!planta.escala) { avisar('Primero calibra la escala.'); return; }
    setOcupado('Buscando muros en el plano…');
    try {
      const r = await detectarMuros(planta.plano.src, planta.escala);
      setPropuestas(r.map((w) => ({ ...w, descartada: false })));
      setHerramienta('mover'); setSeleccion(null);
      avisar(r.length ? `He encontrado ${r.length} posibles muros (en naranja). Revísalos antes de aceptarlos.` : 'No he encontrado muros rellenos en este plano. Trázalos a mano con la herramienta «Muro».');
    } catch (e) { avisar('La detección ha fallado: ' + e.message, 'error'); }
    finally { setOcupado(''); }
  };
  const aceptarPropuestas = () => {
    const ok = propuestas.filter((w) => !w.descartada);
    actualizar((o) => {
      const p = o.plantas[0];
      for (const w of ok) {
        const tipo = w.espesor >= 0.2 ? TIPOS_MURO[0] : TIPOS_MURO[1];
        const m = nuevoMuroDe(w, tipo, p.altura);
        p.elementos.push(m);
        for (const h of w.huecos || []) {
          const hu = nuevoHueco(m.id, h.t0, h.clase);
          hu.ancho = h.ancho;
          if (hu.alto + hu.alfeizar > p.altura) hu.alto = p.altura - hu.alfeizar - 0.1;
          p.elementos.push(hu);
        }
      }
    });
    const nh = ok.reduce((s, w) => s + (w.huecos?.length || 0), 0);
    setPropuestas([]);
    avisar(`${ok.length} muros y ${nh} huecos añadidos. Revisa espesores, tipos y medidas tocándolos con «Mover y elegir».`);
  };

  const borrarSeleccion = () => {
    if (!seleccion) return;
    actualizar((o) => {
      const p = o.plantas[0];
      p.elementos = p.elementos.filter((e) => e.id !== seleccion.elId && e.muroId !== seleccion.elId);
    });
    setSeleccion(null);
  };

  // ---------- Aplicar RAL / material ----------
  const aplicar = (surf, item) => {
    if (!surf) return false;
    actualizar((o) => {
      const el = o.plantas[0].elementos.find((e) => e.id === surf.elId);
      if (!el) return;
      if (item.tipo === 'material' && el.tipo === 'hueco') { el.caras.marco = { tipo: 'material', id: item.id }; return; }
      el.caras[surf.cara] = item.tipo === 'ral' ? { tipo: 'ral', ral: item.ral } : { tipo: 'material', id: item.id };
    });
    setSeleccion({ elId: surf.elId, cara: surf.cara });
    return true;
  };
  const nombreItem = (item) => (item.tipo === 'ral' ? `RAL ${item.ral} ${RAL_MAP[item.ral]?.nombre}` : obra.materiales.find((m) => m.id === item.id)?.nombre);
  const arrastre = crearArrastre(
    (item, x, y) => {
      const s = visor.current?.superficieEn(x, y);
      if (aplicar(s, item)) avisar(`Aplicado ${nombreItem(item)}.`);
      else avisar('Suelta el color o el material encima de una superficie de la maqueta.');
    },
    (item) => {
      const igual = pincel && pincel.tipo === item.tipo && (pincel.ral || pincel.id) === (item.ral || item.id);
      if (igual) { setPincel(null); return; }
      setPincel(item);
      if (seleccion?.cara) { aplicar(seleccion, item); avisar(`Aplicado ${nombreItem(item)}. Toca más superficies para seguir aplicándolo.`); }
    }
  );
  const tocar3D = (surf) => {
    if (pincel && surf) { aplicar(surf, pincel); return; }
    setSeleccion(surf);
    if (surf) setPestana('superficie');
  };

  const nSel = seleccion && planta.elementos.find((e) => e.id === seleccion.elId);
  const hayPlano = !!planta.plano;

  return (
    <div className={'app vista-' + vista}>
      {/* ---------- Barra superior ---------- */}
      <header className="barra">
        <button className="btn-icono" onClick={() => setMenu(!menu)} aria-label="Menú de la obra"><Icono n="menu" /></button>
        <div className="titulo-obra">
          <b>{obra.nombre}</b>
          <span>{planta.nombre}{planta.escala ? ` · escala calibrada` : ''}</span>
        </div>
        <div className="segmentado" role="tablist">
          <button role="tab" aria-selected={vista === 'plano'} className={vista === 'plano' ? 'on' : ''} onClick={() => setVista('plano')}><Icono n="plano" /> Plano</button>
          <button role="tab" aria-selected={vista === '3d'} className={vista === '3d' ? 'on' : ''} onClick={() => { setVista('3d'); setPropuestas([]); }} disabled={!planta.escala}><Icono n="cubo" /> Maqueta 3D</button>
        </div>
        <span className="hueco" />
        <button className="btn-icono" onClick={deshacer} aria-label="Deshacer"><Icono n="deshacer" /><small>Deshacer</small></button>
        <span className={'guardado ' + guardado}>{guardado === 'ok' ? 'Guardado en el dispositivo' : guardado === 'error' ? 'No se pudo guardar' : 'Guardando…'}</span>
      </header>

      {menu && (
        <div className="menu" onClick={() => setMenu(false)}>
          <div className="menu-caja" onClick={(e) => e.stopPropagation()}>
            <h3>Obra</h3>
            <button className="btn ancho" onClick={async () => {
              setMenu(false);
              const r = await pedir({ titulo: 'Datos de la obra', campos: [
                { id: 'nombre', etiqueta: 'Nombre de la obra', valor: obra.nombre },
                { id: 'planta', etiqueta: 'Nombre de la planta', valor: planta.nombre },
                { id: 'altura', etiqueta: 'Altura libre de la planta (m)', tipo: 'numero', valor: planta.altura }
              ], ok: 'Guardar' });
              if (r) actualizar((o) => { o.nombre = r.nombre || o.nombre; o.plantas[0].nombre = r.planta || o.plantas[0].nombre; if (r.altura > 0) o.plantas[0].altura = r.altura; });
            }}>Nombre y altura de planta</button>
            <button className="btn ancho" onClick={() => { setMenu(false); entradaPlano.current.click(); }}>{hayPlano ? 'Cambiar el plano (se mantiene lo trazado)' : 'Subir plano'}</button>
            <h3>Archivo de la obra</h3>
            <button className="btn ancho primario" onClick={async () => { setMenu(false); try { await exportarObra(obra); avisar('Obra exportada en un archivo .obra.json'); } catch { avisar('No se pudo descargar el archivo.', 'error'); } }}>Exportar obra completa</button>
            <button className="btn ancho" onClick={() => { setMenu(false); entradaObra.current.click(); }}>Importar obra desde archivo</button>
            <h3>Empezar</h3>
            <button className="btn ancho" onClick={() => { setMenu(false); probarEjemplo(); }}>Abrir la obra de ejemplo</button>
            <button className="btn ancho peligro" onClick={async () => {
              setMenu(false);
              const r = await pedir({ titulo: '¿Empezar una obra nueva?', texto: 'Se borrará la obra actual de este dispositivo. Si la quieres conservar, expórtala antes.', ok: 'Empezar de cero', peligro: true });
              if (r) { historial.current = { atras: [], adelante: [] }; setObraEstado(nuevaObra('Mi obra')); setSeleccion(null); setVista('plano'); }
            }}>Obra nueva</button>
            <p className="ayuda">Los datos se guardan solos en este dispositivo. Exporta la obra para tener copia o pasarla a otro equipo.</p>
          </div>
        </div>
      )}
      <input ref={entradaPlano} type="file" accept="application/pdf,image/*,.dwg,.dxf,.ifc" hidden onChange={(e) => { subirPlano(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={entradaObra} type="file" accept=".json,application/json" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        try { const o = await leerArchivoObra(f); historial.current = { atras: [], adelante: [] }; setObraEstado(o); setSeleccion(null); avisar(`Obra «${o.nombre}» importada.`); }
        catch (err) { avisar(err.message, 'error'); }
      }} />

      {/* ---------- Pantalla inicial ---------- */}
      {!hayPlano && vista === 'plano' && (
        <main className="inicio">
          <div className="inicio-caja">
            <h1>Sube el plano de la planta</h1>
            <p>PDF o imagen (JPG, PNG). Si lo tienes en DWG, sácalo a PDF desde AutoCAD con «Trazar → DWG to PDF».</p>
            <button className="btn primario enorme" onClick={() => entradaPlano.current.click()}><Icono n="subir" /> Elegir plano</button>
            <div className="fila-botones centro">
              <button className="btn" onClick={probarPlanoEjemplo}>Probar con un plano de ejemplo</button>
              <button className="btn" onClick={probarEjemplo}>Ver una obra de ejemplo ya trazada</button>
            </div>
          </div>
        </main>
      )}

      {/* ---------- Vista plano ---------- */}
      {hayPlano && vista === 'plano' && (
        <main className="cuerpo">
          <nav className="herramientas">
            {HERRAMIENTAS.map((h) => (
              <button key={h.id} className={'herr' + (herramienta === h.id ? ' on' : '')} disabled={h.id !== 'mover' && h.id !== 'calibrar' && !planta.escala}
                onClick={() => { setHerramienta(h.id); cadenaRef.current = null; setCadena(null); if (h.id !== 'mover') setSeleccion(null); }}>
                <Icono n={h.id} /><span>{h.nombre}</span>
              </button>
            ))}
            <button className="herr" disabled={!planta.escala} onClick={detectar}><Icono n="detectar" /><span>Detectar muros</span></button>
          </nav>
          <div className="centro-lienzo">
            <EditorPlano planta={planta} herramienta={herramienta} opciones={opciones} actualizar={actualizar} seleccion={seleccion} setSeleccion={setSeleccion}
              propuestas={propuestas} setPropuestas={setPropuestas} pedir={pedir} avisar={avisar} cadenaRef={cadenaRef} onCadena={setCadena} />
            <BarraAyuda herramienta={herramienta} cadena={cadena} planta={planta} cadenaRef={cadenaRef} setCadena={setCadena} />
          </div>
          <aside className="lateral">
            {propuestas.length > 0 ? (
              <div className="panel-cuerpo">
                <h2>Muros detectados</h2>
                <p>He propuesto <b>{propuestas.length}</b> muros en naranja. Toca uno en el plano para descartarlo (se pone gris) o recuperarlo.</p>
                <p className="ayuda">Es una propuesta automática: revisa que coinciden con el plano. Los que falten trázalos a mano.</p>
                <button className="btn primario ancho" onClick={aceptarPropuestas}>Aceptar {propuestas.filter((w) => !w.descartada).length} muros</button>
                <button className="btn ancho" onClick={() => setPropuestas([])}>Descartar la propuesta</button>
              </div>
            ) : nSel ? (
              <Propiedades el={nSel} planta={planta} obra={obra} actualizar={actualizar} borrar={borrarSeleccion} cerrar={() => setSeleccion(null)} />
            ) : (
              <OpcionesHerramienta herramienta={herramienta} opciones={opciones} setOpciones={setOpciones} planta={planta} obra={obra} />
            )}
          </aside>
        </main>
      )}

      {/* ---------- Vista 3D ---------- */}
      {vista === '3d' && (
        <main className="cuerpo">
          <div className="centro-lienzo">
            <Visor3D ref={visor} obra={obra} planta={planta} capas={capas} seleccion={seleccion} onTocar={tocar3D} />
            {pincel && (
              <div className="pincel">
                <span className="muestra" style={{ background: pincel.tipo === 'ral' ? RAL_MAP[pincel.ral]?.hex : obra.materiales.find((m) => m.id === pincel.id)?.color }} />
                <span>Aplicando <b>{nombreItem(pincel)}</b>: toca las superficies.</span>
                <button className="btn" onClick={() => setPincel(null)}>Terminar</button>
              </div>
            )}
          </div>
          <aside className="lateral ancho">
            <div className="pestanas" role="tablist">
              {[['capas', 'Capas'], ['ral', 'Colores RAL'], ['materiales', 'Materiales'], ['superficie', 'Superficie']].map(([k, n]) => (
                <button key={k} role="tab" aria-selected={pestana === k} className={pestana === k ? 'on' : ''} onClick={() => setPestana(k)}>{n}</button>
              ))}
            </div>
            {pestana === 'capas' && <PanelCapas planta={planta} obra={obra} capas={capas} setCapas={setCapas} />}
            {pestana === 'ral' && <PanelRal obra={obra} actualizar={actualizar} pincel={pincel} arrastre={arrastre} />}
            {pestana === 'materiales' && <PanelMateriales obra={obra} actualizar={actualizar} pincel={pincel} arrastre={arrastre} abrirEditor={(m) => setEditorMat(m)} abrirImportar={() => setImportando(true)} />}
            {pestana === 'superficie' && <PanelSuperficie obra={obra} planta={planta} seleccion={seleccion} setSeleccion={setSeleccion} actualizar={actualizar} irA={setPestana} />}
          </aside>
        </main>
      )}

      {editorMat !== undefined && (
        <EditorMaterial inicial={editorMat} cerrar={() => setEditorMat(undefined)}
          guardar={(m) => { actualizar((o) => { const i = o.materiales.findIndex((x) => x.id === m.id); if (i >= 0) o.materiales[i] = m; else o.materiales.push(m); }); setEditorMat(undefined); }}
          borrar={async (id) => {
            const r = await pedir({ titulo: '¿Borrar este material?', texto: 'Las superficies que lo tengan aplicado se quedarán sin acabado.', ok: 'Borrar', peligro: true });
            if (!r) return;
            actualizar((o) => {
              o.materiales = o.materiales.filter((m) => m.id !== id);
              for (const e of o.plantas[0].elementos) for (const k in e.caras) if (e.caras[k]?.id === id) e.caras[k] = null;
            });
            setEditorMat(undefined);
          }} />
      )}
      {importando && (
        <ImportarPresupuesto cerrar={() => setImportando(false)} yaImportados={new Set(obra.materiales.map((m) => m.codigoPartida).filter(Boolean))}
          importar={(mats) => { actualizar((o) => { o.materiales.push(...mats); }); setImportando(false); avisar(`${mats.length} materiales añadidos a la paleta.`); }} />
      )}
      {dialogo && <Dialogo d={dialogo} cerrar={(v) => { dialogo.res(v); setDialogo(null); }} />}
      {ocupado && <div className="ocupado"><div className="spinner" />{ocupado}</div>}
      {aviso && <div key={aviso.t} className={'aviso ' + aviso.tipo} onClick={() => setAviso(null)}>{aviso.texto}</div>}
    </div>
  );
}

function nuevoMuroDe(w, tipo, altura) {
  return {
    id: 'm' + Math.random().toString(36).slice(2, 10), tipo: 'muro', nombre: '', a: w.a, b: w.b, espesor: w.espesor, altura,
    capitulo: tipo.capitulo, fase: tipo.fase, tipoMuro: tipo.id, caras: { A: null, B: null }
  };
}

// ---------- Barra de ayuda bajo el plano ----------
function BarraAyuda({ herramienta, cadena, planta, cadenaRef, setCadena }) {
  let texto = '';
  const n = cadena?.puntos.length || 0;
  if (herramienta === 'mover') texto = 'Toca un elemento para verlo y cambiarlo. Arrastra para moverte por el plano; pellizca con dos dedos para hacer zoom.';
  if (herramienta === 'calibrar') texto = planta.escala ? `Escala actual: 1 m = ${fmt(1 / planta.escala, 0)} píxeles. Para recalibrar, marca otros dos puntos.` : 'Marca los dos extremos de una cota que conozcas (cuanto más larga, mejor) y escribe su medida real.';
  if (herramienta === 'muro') texto = n ? 'Toca el siguiente punto. Toca el primero para cerrar, o pulsa «Terminar».' : 'Toca donde empieza el muro. El dedo se ve en la lupa; al levantarlo se coloca el punto.';
  if (herramienta === 'hueco') texto = 'Toca encima de un muro para poner una ventana o una puerta.';
  if (herramienta === 'zona' || herramienta === 'forjado') texto = n < 3 ? `Toca las esquinas del ${herramienta === 'zona' ? 'recinto' : 'forjado'} una a una (${n} de al menos 3).` : 'Sigue tocando esquinas o toca la primera para cerrar.';
  return (
    <div className="barra-ayuda">
      <span>{texto}</span>
      {cadena && herramienta === 'muro' && <button className="btn primario" onClick={() => { cadenaRef.current = null; setCadena(null); }}>Terminar muro</button>}
      {cadena && herramienta !== 'muro' && n >= 3 && <button className="btn primario" onClick={() => cadenaRef.cerrar?.()}>Cerrar contorno</button>}
      {cadena && <button className="btn" onClick={() => { cadenaRef.current = null; setCadena(null); }}>Cancelar</button>}
    </div>
  );
}

// ---------- Opciones de la herramienta activa ----------
function OpcionesHerramienta({ herramienta, opciones, setOpciones, planta }) {
  const set = (k, v) => setOpciones({ ...opciones, [k]: v });
  return (
    <div className="panel-cuerpo">
      <h2>{HERRAMIENTAS.find((h) => h.id === herramienta)?.nombre}</h2>
      {herramienta === 'mover' && <p>Elige una herramienta a la izquierda para trazar, o toca algo del plano para cambiarlo.</p>}
      {herramienta === 'calibrar' && <>
        <p>La escala convierte el dibujo en metros reales. Todas las medidas y m² salen de aquí.</p>
        <p className="dato">{planta.escala ? <>Calibrado: <b>{fmt(planta.calibracion.distancia)} m</b> de referencia</> : 'Sin calibrar'}</p>
      </>}
      {herramienta === 'muro' && <>
        <h3>Tipo de muro</h3>
        {TIPOS_MURO.map((t) => (
          <button key={t.id} className={'opcion' + (opciones.tipoMuro === t.id ? ' on' : '')} onClick={() => set('tipoMuro', t.id)}>
            <b>{t.nombre}</b><span>{Math.round(t.espesor * 100)} cm · {CAPITULOS.find((c) => c.id === t.capitulo).nombre}</span>
          </button>
        ))}
        <NumCampo etiqueta="Altura (m)" valor={opciones.altura} cambiar={(v) => set('altura', v)} />
        <button className={'opcion' + (opciones.orto ? ' on' : '')} onClick={() => set('orto', !opciones.orto)}><b>Ángulos rectos {opciones.orto ? 'activados' : 'desactivados'}</b><span>Endereza la línea si está casi horizontal o vertical</span></button>
      </>}
      {herramienta === 'hueco' && <>
        {[['ventana', 'Ventana', '1,20 × 1,20 m, alféizar 0,90 m'], ['puerta', 'Puerta', '0,82 × 2,10 m']].map(([k, n, d]) => (
          <button key={k} className={'opcion' + (opciones.tipoHueco === k ? ' on' : '')} onClick={() => set('tipoHueco', k)}><b>{n}</b><span>{d}</span></button>
        ))}
        <p className="ayuda">Después de colocarlo puedes cambiar sus medidas.</p>
      </>}
      {herramienta === 'zona' && <>
        {TIPOS_ZONA.map((t) => (
          <button key={t.id} className={'opcion' + (opciones.tipoZona === t.id ? ' on' : '')} onClick={() => set('tipoZona', t.id)}><b>{t.nombre}</b><span>{t.id === 'pavimento' ? 'Suelo de un recinto' : 'Techo a 2,60 m (se puede cambiar)'}</span></button>
        ))}
        <p className="ayuda">Traza el contorno interior del recinto. La superficie se calcula sola.</p>
      </>}
      {herramienta === 'forjado' && <p>Traza el contorno exterior del forjado. Canto por defecto: 30 cm.</p>}
    </div>
  );
}

// ---------- Propiedades del elemento seleccionado ----------
function Propiedades({ el, planta, obra, actualizar, borrar, cerrar }) {
  const cambia = (k, v) => actualizar((o) => { const e = o.plantas[0].elementos.find((x) => x.id === el.id); if (e) e[k] = v; });
  const m = medidas(el, planta);
  const muro = el.tipo === 'hueco' && planta.elementos.find((e) => e.id === el.muroId);
  const L = muro ? largoMuro(muro, planta.escala) : 0;
  return (
    <div className="panel-cuerpo">
      <div className="cabecera-panel"><h2>{nombreElemento(el, planta)}</h2><button className="btn peq" onClick={cerrar}>Cerrar</button></div>
      <p className="dato">{etiquetaTipo[el.tipo]} · {CAPITULOS.find((c) => c.id === el.capitulo)?.nombre}</p>
      <label className="campo"><span>Nombre</span><input value={el.nombre} placeholder={nombreElemento(el, planta)} onChange={(e) => cambia('nombre', e.target.value)} /></label>
      {el.tipo === 'muro' && <>
        <div className="fila-botones">
          {TIPOS_MURO.map((t) => <button key={t.id} className={'btn peq' + (el.tipoMuro === t.id ? ' on' : '')} onClick={() => actualizar((o) => { const e = o.plantas[0].elementos.find((x) => x.id === el.id); e.tipoMuro = t.id; e.capitulo = t.capitulo; })}>{t.nombre}</button>)}
        </div>
        <dl><dt>Largo (a eje)</dt><dd>{fm(m.largo)}</dd><dt>Superficie por cara</dt><dd className="grande">{fm2(m.superficie)}</dd></dl>
        <div className="fila-campos">
          <NumCampo etiqueta="Espesor (cm)" valor={Math.round(el.espesor * 100)} cambiar={(v) => cambia('espesor', Math.max(1, v) / 100)} />
          <NumCampo etiqueta="Altura (m)" valor={el.altura} cambiar={(v) => cambia('altura', Math.max(0.1, v))} />
        </div>
      </>}
      {el.tipo === 'hueco' && <>
        <div className="fila-botones">
          {['ventana', 'puerta'].map((c) => <button key={c} className={'btn peq' + (el.clase === c ? ' on' : '')} onClick={() => cambia('clase', c)}>{c === 'ventana' ? 'Ventana' : 'Puerta'}</button>)}
        </div>
        <div className="fila-campos">
          <NumCampo etiqueta="Ancho (m)" valor={el.ancho} cambiar={(v) => cambia('ancho', Math.max(0.2, Math.min(L, v)))} />
          <NumCampo etiqueta="Alto (m)" valor={el.alto} cambiar={(v) => cambia('alto', Math.max(0.2, v))} />
        </div>
        <div className="fila-campos">
          <NumCampo etiqueta="Alféizar (m)" valor={el.alfeizar} cambiar={(v) => cambia('alfeizar', Math.max(0, v))} />
          <NumCampo etiqueta="Desde el inicio del muro (m)" valor={el.t0} cambiar={(v) => cambia('t0', Math.max(0, Math.min(L - el.ancho, v)))} />
        </div>
        <dl><dt>Superficie del hueco</dt><dd>{fm2(m.superficie)}</dd><dt>Muro</dt><dd>{muro ? nombreElemento(muro, planta) + ` (${fm(L)})` : '—'}</dd></dl>
      </>}
      {el.tipo === 'zona' && <>
        <div className="fila-botones">
          {TIPOS_ZONA.map((t) => <button key={t.id} className={'btn peq' + (el.tipoZona === t.id ? ' on' : '')} onClick={() => actualizar((o) => { const e = o.plantas[0].elementos.find((x) => x.id === el.id); e.tipoZona = t.id; e.capitulo = t.capitulo; e.cota = t.id === 'falso_techo' ? Math.min(2.6, planta.altura - 0.1) : 0; })}>{t.nombre}</button>)}
        </div>
        <dl><dt>Superficie</dt><dd className="grande">{fm2(m.superficie)}</dd><dt>Perímetro</dt><dd>{fm(perimetro(el.puntos) * planta.escala)}</dd></dl>
        {el.tipoZona === 'falso_techo' && <NumCampo etiqueta="Altura del falso techo (m)" valor={el.cota} cambiar={(v) => cambia('cota', v)} />}
      </>}
      {el.tipo === 'forjado' && <>
        <dl><dt>Superficie</dt><dd className="grande">{fm2(areaPoligono(el.puntos) * planta.escala ** 2)}</dd></dl>
        <NumCampo etiqueta="Canto (cm)" valor={Math.round(el.canto * 100)} cambiar={(v) => cambia('canto', Math.max(5, v) / 100)} />
      </>}
      <label className="campo"><span>Capítulo</span>
        <select value={el.capitulo} onChange={(e) => cambia('capitulo', e.target.value)}>{CAPITULOS.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
      </label>
      <label className="campo"><span>Fase de obra</span>
        <select value={el.fase} onChange={(e) => cambia('fase', e.target.value)}>{obra.fases.map((f) => <option key={f}>{f}</option>)}</select>
      </label>
      <button className="btn peligro ancho" onClick={borrar}>Borrar {etiquetaTipo[el.tipo].toLowerCase()}{el.tipo === 'muro' ? ' (y sus huecos)' : ''}</button>
    </div>
  );
}

// Campo numérico que acepta coma decimal y aplica el cambio al salir o pulsar Intro
function NumCampo({ etiqueta, valor, cambiar }) {
  const [t, setT] = useState(String(valor).replace('.', ','));
  useEffect(() => { setT(fmtCampo(valor)); }, [valor]);
  const aplicar = () => { const v = parseNum(t); if (Number.isFinite(v)) cambiar(v); else setT(fmtCampo(valor)); };
  return (
    <label className="campo"><span>{etiqueta}</span>
      <input inputMode="decimal" value={t} onChange={(e) => setT(e.target.value)} onBlur={aplicar} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
    </label>
  );
}
const fmtCampo = (v) => String(Math.round(v * 1000) / 1000).replace('.', ',');

// ---------- Diálogo propio (sin ventanas del navegador) ----------
function Dialogo({ d, cerrar }) {
  const [vals, setVals] = useState(() => Object.fromEntries((d.campos || []).map((c) => [c.id, String(c.valor ?? '').replace('.', ',')])));
  const ok = () => {
    const r = {};
    for (const c of d.campos || []) r[c.id] = c.tipo === 'numero' ? parseNum(vals[c.id]) : vals[c.id];
    cerrar(d.campos ? r : true);
  };
  return (
    <div className="modal-fondo" onClick={() => cerrar(null)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); ok(); }}>
        <h2>{d.titulo}</h2>
        {d.texto && <p>{d.texto}</p>}
        {(d.campos || []).map((c, i) => (
          <label key={c.id} className="campo"><span>{c.etiqueta}</span>
            <input autoFocus={i === 0} inputMode={c.tipo === 'numero' ? 'decimal' : 'text'} value={vals[c.id]} onChange={(e) => setVals({ ...vals, [c.id]: e.target.value })} />
          </label>
        ))}
        <div className="pie-modal">
          <span className="hueco" />
          <button type="button" className="btn" onClick={() => cerrar(null)}>Cancelar</button>
          <button type="submit" className={'btn ' + (d.peligro ? 'peligro' : 'primario')}>{d.ok || 'Aceptar'}</button>
        </div>
      </form>
    </div>
  );
}
