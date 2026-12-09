import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { produce } from 'immer';
import EditorPlano from './EditorPlano.jsx';
import Visor3D from './Visor3D.jsx';
import { PanelCapas, PanelRal, PanelMateriales, PanelSuperficie, EditorMaterial, ImportarPresupuesto, crearArrastre, RAL_MAP } from './Paneles.jsx';
import { nuevaObra, nuevaPlanta, nuevoHueco, TIPOS_MURO, TIPOS_ZONA, CAPITULOS, nombreElemento, medidas, etiquetaTipo, largoMuro } from './modelo.js';
import { plantaActiva, partirMuro, cambiarLargo } from './modelo.js';
import { cargarLocal, guardarLocal, exportarObra, leerArchivoObra, pedirPersistencia } from './almacen.js';
import { cargarPlano } from './plano.js';
import ImportarCad from './ImportarCad.jsx';
import { detectarMuros } from './deteccion.js';
import { PanelFotos, Comparador, Recortador, BarraTiempo } from './Fotos.jsx';
import { hoy } from './modelo.js';
import { BarraVisita, FichaVisita } from './Visita.jsx';
import { fichaPDF, cantidadesExcel, actaPDF } from './salidas.js';
import { comprimirImagen } from './util.js';
window.__detectarMuros = detectarMuros; // para pruebas automáticas
import { fmt, fm, fm2, parseNum, perimetro, areaPoligono } from './util.js';
import { Icono } from './iconos.jsx';

const HERRAMIENTAS = [
  { id: 'mover', nombre: 'Mover y elegir' },
  { id: 'calibrar', nombre: 'Calibrar' },
  { id: 'referencia', nombre: 'Punto común' },
  { id: 'muro', nombre: 'Muro' },
  { id: 'hueco', nombre: 'Hueco' },
  { id: 'zona', nombre: 'Zona' },
  { id: 'forjado', nombre: 'Forjado' },
  { id: 'pilar', nombre: 'Pilar' },
  { id: 'escalera', nombre: 'Escalera' },
  { id: 'barandilla', nombre: 'Barandilla' }
];

const TEMAS = [
  ['obra', 'Obra (el de antes)', '#f6f4ef', '#ffd400'],
  ['hormigon', 'Hormigón', '#dcdfe2', '#ff5b14'],
  ['cianotipo', 'Cianotipo', '#0d2137', '#8fe3ff'],
  ['estudio', 'Estudio', '#ffffff', '#1e6b57'],
  ['pizarra', 'Pizarra y latón', '#26302f', '#c99a3b']
];

export default function App() {
  const [obra, setObraEstado] = useState(null);
  const historial = useRef({ atras: [], adelante: [] });
  const [vista, setVista] = useState('plano');
  const [herramienta, setHerramienta] = useState('mover');
  const [opciones, setOpciones] = useState({ tipoMuro: 'cerramiento', tipoZona: 'pavimento', tipoHueco: 'ventana', altura: 2.7, orto: true, pilarAncho: 0.3, pilarFondo: 0.3, escaleraAncho: 1.0, barandillaAlto: 1.0 });
  const [seleccion, setSeleccion] = useState(null);
  const [capas, setCapas] = useState({ capitulos: {}, fases: {}, aislar: null, corte: null, explosion: false });
  const [pestana, setPestana] = useState('capas');
  const [tiempo, setTiempo] = useState({ activa: false, fecha: hoy(), modo: 'obra' });
  const [fotoComp, setFotoComp] = useState(null); // { id, anclando }
  const [recorteFoto, setRecorteFoto] = useState(null);
  const [visitaId, setVisitaId] = useState(null);
  const [pincel, setPincel] = useState(null);
  const [propuestas, setPropuestas] = useState([]);
  const [guardado, setGuardado] = useState('');
  const [aviso, setAviso] = useState(null);
  const [dialogo, setDialogo] = useState(null);
  const [editorMat, setEditorMat] = useState(undefined);
  const [plantillaMat, setPlantillaMat] = useState(null);
  const [importando, setImportando] = useState(false);
  const [menu, setMenu] = useState(false);
  const [verPlantas, setVerPlantas] = useState(false);
  const [ocupado, setOcupado] = useState('');
  const [importCad, setImportCad] = useState(null); // { cad, nombre }
  const [tema, setTemaEstado] = useState(() => document.documentElement.dataset.tema || 'cianotipo');
  function setTema(t) { setTemaEstado(t); document.documentElement.dataset.tema = t; try { localStorage.setItem('visor-tema', t); } catch {} }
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

  // sinHistorial: para los arrastres (muro, hueco…): solo el primer paso guarda el «deshacer»
  const actualizar = useCallback((fn, sinHistorial = false) => {
    setObraEstado((prev) => {
      const sig = produce(prev, fn);
      if (sig !== prev && !sinHistorial) {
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

  const planta = obra ? plantaActiva(obra) : null;
  useEffect(() => { if (planta) setOpciones((o) => ({ ...o, altura: planta.altura })); }, [planta?.altura]); // eslint-disable-line

  if (!obra) return <div className="cargando">Abriendo la obra guardada…</div>;

  // ---------- Plano ----------
  const subirPlano = async (file) => {
    if (!file) return;
    if (/\.(dwg|dxf)$/i.test(file.name)) {
      setOcupado('Abriendo el plano de AutoCAD…');
      try {
        const { leerCad } = await import('./cad.js');
        const cad = await leerCad(file);
        setImportCad({ cad, nombre: file.name });
      } catch (e) { avisar(e.message || 'No se pudo abrir el archivo.', 'error'); }
      finally { setOcupado(''); }
      return;
    }
    setOcupado('Preparando el plano…');
    try {
      const plano = await cargarPlano(file, async (total) => {
        setOcupado('');
        const r = await pedir({ titulo: `El PDF tiene ${total} páginas`, texto: `¿En qué página está el plano de «${planta.nombre}»?`, campos: [{ id: 'n', etiqueta: `Página (1 a ${total})`, tipo: 'numero', valor: 1 }], ok: 'Usar esta página' });
        setOcupado('Preparando el plano…');
        return r?.n;
      });
      if (!plano) return;
      const habia = planta.plano;
      actualizar((o) => {
        const p = plantaActiva(o);
        p.plano = { src: plano.src, w: plano.w, h: plano.h, nombreArchivo: plano.nombreArchivo, papelPorPx: plano.papelPorPx || null, escalaTexto: plano.escalaTexto || null };
        if (!habia) { p.escala = null; p.calibracion = null; p.elementos = []; }
        // Si el cajetín dice la escala (1:50…), calibramos con ella; luego se puede comprobar con una cota
        if (!habia && plano.papelPorPx && plano.escalaTexto) { p.escala = plano.papelPorPx * plano.escalaTexto; p.calibracion = { porEscala: plano.escalaTexto }; }
      });
      setHerramienta('calibrar');
      if (!habia && plano.papelPorPx && plano.escalaTexto) avisar(`He leído «1:${plano.escalaTexto}» en el plano y ya está calibrado. Compruébalo marcando una medida que conozcas (una puerta, un pilar).`);
      else avisar(habia && planta.escala ? 'Plano cambiado. Revisa la escala con «Calibrar» si el nuevo plano tiene otro tamaño.' : 'Plano cargado. Calibra la escala: marca dos puntos de una medida conocida, o elige la escala del plano (1:50, 1:100) en el panel.');
    } catch (e) {
      avisar(e.message, 'error');
    } finally { setOcupado(''); }
  };
  const importarDeCad = async ({ zona, capasMuro }) => {
    const { cad, nombre } = importCad;
    if (planta.elementos.length) {
      const r = await pedir({ titulo: '¿Cambiar el plano de esta planta?', texto: `«${planta.nombre}» ya tiene ${planta.elementos.length} elementos trazados sobre otro plano. Con el plano de AutoCAD cambian las posiciones, así que se borrarán.`, ok: 'Borrar y usar el DWG', peligro: true });
      if (!r) return;
    }
    setImportCad(null);
    setOcupado('Dibujando el plano y buscando muros…');
    try {
      const { dibujarZona, murosDesdeCad } = await import('./cad.js');
      const dib = dibujarZona(cad, zona, { capasMuro });
      const muros = murosDesdeCad(cad, { zona, capasMuro, origen: dib.origen, k: dib.k });
      actualizar((o) => {
        const p = plantaActiva(o);
        p.plano = { src: dib.src, w: dib.w, h: dib.h, nombreArchivo: nombre, deCad: true };
        p.escala = dib.escala; p.calibracion = { porCad: true }; p.elementos = [];
      });
      setSeleccion(null); setVista('plano'); setHerramienta('mover');
      setPropuestas(muros.map((w) => ({ ...w, descartada: false })));
      const nh = muros.reduce((s, w) => s + w.huecos.length, 0);
      avisar(muros.length ? `Plano de AutoCAD a escala exacta. He encontrado ${muros.length} tramos de muro y ${nh} huecos (en naranja). Toca los que sobren para quitarlos y luego acepta.` : 'Plano cargado a escala exacta, pero no he encontrado dobles líneas de muro en esas capas. Puedes trazarlos a mano con «Muro».');
    } catch (e) { avisar('No se pudo importar: ' + e.message, 'error'); }
    finally { setOcupado(''); }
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
      // Solo se busca en la parte del plano que se ve en pantalla: así el cajetín, el marco o los
      // detalles de otras láminas no salen como muros. Con zoom se elige qué zona leer.
      const v = window.__vistaPlano?.current;
      const zona = v?.w ? [-v.x / v.s, -v.y / v.s, (v.w - v.x) / v.s, (v.h - v.y) / v.s] : null;
      const r = await detectarMuros(planta.plano.src, planta.escala, { zona });
      setPropuestas(r.map((w) => ({ ...w, descartada: false })));
      setHerramienta('mover'); setSeleccion(null);
      avisar(r.length ? `He encontrado ${r.length} posibles muros (en naranja) en la parte del plano que se ve. Toca los que sobren para descartarlos y luego acepta.` : 'No he encontrado muros en la zona que se ve. Acerca el zoom a la planta o trázalos a mano con «Muro».');
    } catch (e) { avisar('La detección ha fallado: ' + e.message, 'error'); }
    finally { setOcupado(''); }
  };
  const aceptarPropuestas = () => {
    const ok = propuestas.filter((w) => !w.descartada);
    actualizar((o) => {
      const p = plantaActiva(o);
      for (const w of ok) {
        const tipo = w.cortina ? TIPOS_MURO[0] : w.tabique ? TIPOS_MURO[1] : w.espesor >= 0.2 ? TIPOS_MURO[0] : TIPOS_MURO[1];
        const m = nuevoMuroDe(w, tipo, p.altura);
        p.elementos.push(m);
        for (const h of w.huecos || []) {
          const hu = nuevoHueco(m.id, h.t0, h.clase);
          hu.ancho = h.ancho;
          if (h.cortina) { hu.alfeizar = 0; hu.alto = Math.max(0.5, p.altura - 0.05); hu.nombre = 'Muro cortina'; }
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
      const p = plantaActiva(o);
      p.elementos = p.elementos.filter((e) => e.id !== seleccion.elId && e.muroId !== seleccion.elId);
    });
    setSeleccion(null);
  };

  // ---------- Aplicar RAL / material ----------
  const aplicar = (surf, item) => {
    if (!surf) return false;
    actualizar((o) => {
      const el = o.plantas.flatMap((p) => p.elementos).find((e) => e.id === surf.elId);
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
  // ---------- Visita con la D.F. ----------
  const visita = visitaId && obra.visitas?.find((v) => v.id === visitaId);
  const empezarVisita = async () => {
    if (!obra.plantas.some((p) => p.escala)) { avisar('Primero traza la planta: la visita se hace sobre la maqueta 3D.'); return; }
    const ultima = obra.visitas?.at(-1);
    const r = await pedir({ titulo: 'Empezar visita con la D.F.', texto: 'Las decisiones quedarán registradas con la hora y quién las toma.', campos: [
      { id: 'fecha', etiqueta: 'Fecha de la visita (aaaa-mm-dd)', valor: hoy() },
      { id: 'asistentes', etiqueta: 'Asistentes, separados por comas', valor: ultima?.asistentes.join(', ') || 'Dirección de obra, Dirección de ejecución, Encargado' }
    ], ok: 'Empezar visita' });
    if (!r) return;
    const v = { id: 'v' + Date.now().toString(36), fecha: /^\d{4}-\d{2}-\d{2}$/.test(r.fecha || '') ? r.fecha : hoy(), asistentes: (r.asistentes || '').split(',').map((x) => x.trim()).filter(Boolean), decisiones: [], capturas: [] };
    actualizar((o) => { o.visitas = [...(o.visitas || []), v]; });
    setVisitaId(v.id); setVista('3d'); setPincel(null); setSeleccion(null); setFotoComp(null); setTiempo((t) => ({ ...t, activa: false })); setPropuestas([]);
  };
  const capturaActa = async () => {
    const src = visor.current?.captura();
    if (!src) return;
    const r = await comprimirImagen(src, 1600, 0.82);
    actualizar((o) => { o.visitas.find((x) => x.id === visitaId).capturas.push({ src: r.src, w: r.w, h: r.h, cuando: new Date().toISOString(), nota: '' }); });
    avisar('Captura guardada para el acta.');
  };
  const terminarVisita = async () => {
    const v = visita;
    setVisitaId(null); setSeleccion(null);
    const r = await pedir({ titulo: 'Visita terminada', texto: `${v.decisiones.length} decisiones y ${v.capturas.length} capturas guardadas. ¿Descargas el acta en PDF?`, ok: 'Descargar acta' });
    if (r) await salida(() => actaPDF(obra, v), 'Acta descargada.');
  };
  const salida = async (fn, ok) => {
    setOcupado('Preparando el documento…');
    try { const n = await fn(); avisar(typeof ok === 'function' ? ok(n) : ok); } catch (e) { avisar('No se pudo generar: ' + e.message, 'error'); } finally { setOcupado(''); }
  };

  // ---------- Fotos ----------
  const comparar = (id) => {
    const f = obra.fotos?.find((x) => x.id === id);
    if (!f) return;
    if (f.vista) visor.current?.irAVista(f.vista);
    setFotoComp({ id, anclando: !f.vista });
  };
  const anclar = (id) => {
    const f = obra.fotos?.find((x) => x.id === id);
    if (f?.vista) visor.current?.irAVista(f.vista);
    setFotoComp({ id, anclando: true });
  };
  const fijarFoto = () => {
    const v = visor.current?.vistaActual();
    if (!v || !fotoComp) return;
    actualizar((o) => { const f = o.fotos.find((x) => x.id === fotoComp.id); if (f) { f.vista = v; f.plantaId = planta.id; } });
    setFotoComp({ id: fotoComp.id, anclando: false });
    avisar('Foto fijada. Aparece en la maqueta como una pirámide: tócala para volver a este punto de vista y comparar.');
  };
  const tocar3D = (surf) => {
    if (surf?.foto) { comparar(surf.foto); return; }
    // si se toca algo de otra planta, esa pasa a ser la planta activa
    const otra = surf && obra.plantas.find((p) => p.elementos.some((e) => e.id === surf.elId));
    if (otra && otra.id !== planta.id) cambiarPlanta(otra.id);
    if (pincel && surf) { aplicar(surf, pincel); return; }
    setSeleccion(surf);
    if (surf) setPestana('superficie');
  };

  function cambiarPlanta(id) {
    cadenaRef.current = null; setCadena(null); setPropuestas([]);
    setObraEstado((prev) => ({ ...prev, plantaActiva: id }));
  }
  const nSel = seleccion && planta.elementos.find((e) => e.id === seleccion.elId);
  const hayPlano = !!planta.plano;

  return (
    <div className={'app vista-' + vista + (visita ? ' en-visita' : '')}>
      {/* ---------- Barra superior ---------- */}
      {visita && <BarraVisita visita={visita} captura={capturaActa} terminar={terminarVisita} />}
      <header className="barra" hidden={!!visita}>
        <button className="btn-icono" onClick={() => setMenu(!menu)} aria-label="Menú de la obra"><Icono n="menu" /></button>
        <div className="titulo-obra">
          <b>{obra.nombre}</b>
          <button className="selector-planta" onClick={() => setVerPlantas(true)}>{planta.nombre} ▾ <small>{obra.plantas.length > 1 ? `${obra.plantas.length} plantas` : 'Añadir plantas'}</small></button>
        </div>
        <div className="segmentado" role="tablist">
          <button role="tab" aria-selected={vista === 'plano'} className={vista === 'plano' ? 'on' : ''} onClick={() => setVista('plano')}><Icono n="plano" /> Plano</button>
          <button role="tab" aria-selected={vista === '3d'} className={vista === '3d' ? 'on' : ''} onClick={() => { setVista('3d'); setPropuestas([]); }} disabled={!planta.escala}><Icono n="cubo" /> Maqueta 3D</button>
        </div>
        <span className="hueco" />
        <button className="btn-visita" onClick={empezarVisita}>Visita D.F.</button>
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
              if (r) actualizar((o) => { o.nombre = r.nombre || o.nombre; plantaActiva(o).nombre = r.planta || plantaActiva(o).nombre; if (r.altura > 0) plantaActiva(o).altura = r.altura; });
            }}>Nombre y altura de planta</button>
            <button className="btn ancho" onClick={() => { setMenu(false); entradaPlano.current.click(); }}>{hayPlano ? 'Cambiar el plano (se mantiene lo trazado)' : 'Subir plano'}</button>
            <h3>Para la D.F. y la oficina</h3>
            <button className="btn ancho" onClick={() => { setMenu(false); salida(() => fichaPDF(obra, true), (n) => `Ficha descargada (${n} superficies aprobadas).`); }}>Ficha PDF de acabados aprobados</button>
            <button className="btn ancho" onClick={() => { setMenu(false); salida(() => fichaPDF(obra, false), (n) => `Ficha descargada (${n} superficies).`); }}>Ficha PDF de todo lo propuesto</button>
            <button className="btn ancho" onClick={() => { setMenu(false); salida(() => cantidadesExcel(obra), (n) => `Excel descargado (${n} acabados).`); }}>Cantidades por material en Excel</button>
            {(obra.visitas || []).slice(-4).reverse().map((v) => (
              <button key={v.id} className="btn ancho" onClick={() => { setMenu(false); salida(() => actaPDF(obra, v), 'Acta descargada.'); }}>Acta de la visita del {new Date(v.fecha + 'T12:00:00').toLocaleDateString('es-ES')} ({v.decisiones.length} decisiones)</button>
            ))}
            <h3>Estilo de la app</h3>
            <div className="temas">
              {TEMAS.map(([id, nombre, c1, c2]) => (
                <button key={id} className={'tema-op' + (tema === id ? ' on' : '')} onClick={() => setTema(id)} aria-pressed={tema === id}>
                  <span className="tema-muestra" style={{ background: c1 }}><i style={{ background: c2 }} /></span>{nombre}
                </button>
              ))}
            </div>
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
            <h1>Sube el plano de «{planta.nombre}»</h1>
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
                {herramienta === 'muro' ? <>
                  <p><b>Añadiendo los que faltan.</b> Toca donde empieza el muro y donde acaba. Se quedan guardados aunque luego descartes la propuesta.</p>
                  <button className="btn primario ancho" onClick={() => { cadenaRef.current = null; setCadena(null); setHerramienta('mover'); }}>Seguir revisando la propuesta</button>
                </> : <>
                  <p><b>{propuestas.filter((w) => !w.descartada).length}</b> de {propuestas.length} marcados (naranja). Toca un muro en el plano para quitarlo (se pone gris) o volver a ponerlo.</p>
                  <div className="fila-botones">
                    <button className="btn" onClick={() => setPropuestas(propuestas.map((w) => ({ ...w, descartada: true })))}>Quitar todos</button>
                    <button className="btn" onClick={() => setPropuestas(propuestas.map((w) => ({ ...w, descartada: false })))}>Marcar todos</button>
                  </div>
                  <p className="ayuda">Si son pocos los buenos, pulsa «Quitar todos» y toca solo los que quieras.</p>
                  <button className="btn ancho" onClick={() => { setSeleccion(null); setHerramienta('muro'); }}>+ Añadir un muro que no ha detectado</button>
                  <button className="btn primario ancho" onClick={aceptarPropuestas}>Aceptar {propuestas.filter((w) => !w.descartada).length} muros</button>
                  <button className="btn ancho" onClick={() => setPropuestas([])}>Descartar la propuesta</button>
                </>}
              </div>
            ) : nSel ? (
              <Propiedades el={nSel} planta={planta} obra={obra} actualizar={actualizar} borrar={borrarSeleccion} cerrar={() => setSeleccion(null)} />
            ) : (
              <OpcionesHerramienta herramienta={herramienta} opciones={opciones} setOpciones={setOpciones} planta={planta} obra={obra} actualizar={actualizar} avisar={avisar} />
            )}
          </aside>
        </main>
      )}

      {/* ---------- Vista 3D ---------- */}
      {vista === '3d' && (
        <main className="cuerpo">
          <div className="centro-lienzo">
            <Visor3D ref={visor} obra={obra} planta={planta} capas={capas} seleccion={seleccion} onTocar={tocar3D} tiempo={tiempo} fotoActiva={fotoComp?.id} tema={tema} />
            {visita && !fotoComp && <FichaVisita key={seleccion ? seleccion.elId + seleccion.cara : 'nada'} obra={obra} visita={visita} seleccion={seleccion} actualizar={actualizar} cerrar={() => setSeleccion(null)} avisar={avisar} />}
            {!tiempo.activa && !fotoComp && !visita && <button className="btn boton-tiempo" onClick={() => setTiempo({ ...tiempo, activa: true })}>Línea de tiempo</button>}
            {tiempo.activa && !fotoComp && <BarraTiempo obra={obra} tiempo={tiempo} setTiempo={setTiempo} />}
            {fotoComp && obra.fotos?.find((f) => f.id === fotoComp.id) && (
              <Comparador key={fotoComp.id + fotoComp.anclando} foto={obra.fotos.find((f) => f.id === fotoComp.id)} anclando={fotoComp.anclando} visor={visor}
                fijar={fijarFoto} cerrar={() => setFotoComp(null)} usarTextura={(f) => setRecorteFoto(f.src)} />
            )}
            {pincel && (
              <div className="pincel">
                <span className="muestra" style={{ background: pincel.tipo === 'ral' ? RAL_MAP[pincel.ral]?.hex : obra.materiales.find((m) => m.id === pincel.id)?.color }} />
                <span>Aplicando <b>{nombreItem(pincel)}</b>: toca las superficies.</span>
                <button className="btn" onClick={() => setPincel(null)}>Terminar</button>
              </div>
            )}
          </div>
          <aside className="lateral ancho" hidden={!!visita}>
            <div className="pestanas" role="tablist">
              {[['capas', 'Capas'], ['ral', 'RAL'], ['materiales', 'Materiales'], ['fotos', 'Fotos'], ['superficie', 'Superficie']].map(([k, n]) => (
                <button key={k} role="tab" aria-selected={pestana === k} className={pestana === k ? 'on' : ''} onClick={() => setPestana(k)}>{n}</button>
              ))}
            </div>
            {pestana === 'capas' && <PanelCapas planta={planta} obra={obra} capas={capas} setCapas={setCapas} />}
            {pestana === 'ral' && <PanelRal obra={obra} actualizar={actualizar} pincel={pincel} arrastre={arrastre} />}
            {pestana === 'materiales' && <PanelMateriales obra={obra} actualizar={actualizar} pincel={pincel} arrastre={arrastre} abrirEditor={(m) => setEditorMat(m)} abrirImportar={() => setImportando(true)} />}
            {pestana === 'fotos' && <PanelFotos obra={obra} planta={planta} actualizar={actualizar} avisar={avisar} setOcupado={setOcupado} comparar={comparar} anclar={anclar} tiempo={tiempo} />}
            {pestana === 'superficie' && <PanelSuperficie obra={obra} planta={planta} seleccion={seleccion} setSeleccion={setSeleccion} actualizar={actualizar} irA={setPestana} />}
          </aside>
        </main>
      )}

      {editorMat !== undefined && (
        <EditorMaterial inicial={editorMat} plantilla={plantillaMat} fotos={obra.fotos || []} cerrar={() => { setEditorMat(undefined); setPlantillaMat(null); }}
          guardar={(m) => { actualizar((o) => { const i = o.materiales.findIndex((x) => x.id === m.id); if (i >= 0) o.materiales[i] = m; else o.materiales.push(m); }); setEditorMat(undefined); setPlantillaMat(null); }}
          borrar={async (id) => {
            const r = await pedir({ titulo: '¿Borrar este material?', texto: 'Las superficies que lo tengan aplicado se quedarán sin acabado.', ok: 'Borrar', peligro: true });
            if (!r) return;
            actualizar((o) => {
              o.materiales = o.materiales.filter((m) => m.id !== id);
              for (const e of plantaActiva(o).elementos) for (const k in e.caras) if (e.caras[k]?.id === id) e.caras[k] = null;
            });
            setEditorMat(undefined);
          }} />
      )}
      {recorteFoto && (
        <Recortador src={recorteFoto} titulo="Trozo de foto para un material nuevo" cerrar={() => setRecorteFoto(null)}
          usar={(src) => { setRecorteFoto(null); setPlantillaMat({ textura: src, nombre: 'Material sacado de foto', piezaAncho: 100, piezaAlto: 100, junta: 0, aparejo: 'continuo' }); setEditorMat(null); }} />
      )}
      {importando && (
        <ImportarPresupuesto cerrar={() => setImportando(false)} yaImportados={new Set(obra.materiales.map((m) => m.codigoPartida).filter(Boolean))}
          importar={(mats) => { actualizar((o) => { o.materiales.push(...mats); }); setImportando(false); avisar(`${mats.length} materiales añadidos a la paleta.`); }} />
      )}
      {verPlantas && <PanelPlantas obra={obra} planta={planta} actualizar={actualizar} cambiarPlanta={cambiarPlanta} pedir={pedir} cerrar={() => setVerPlantas(false)}
        alCrear={(id) => { cambiarPlanta(id); setVista('plano'); setSeleccion(null); }} />}
      {importCad && <ImportarCad cad={importCad.cad} nombre={importCad.nombre} planta={planta} cerrar={() => setImportCad(null)} importar={importarDeCad} />}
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

// ---------- Plantas de la obra ----------
function PanelPlantas({ obra, planta, actualizar, cambiarPlanta, pedir, cerrar, alCrear }) {
  const ordenadas = [...obra.plantas].sort((a, b) => b.cota - a.cota);
  const datos = async (pl) => {
    const arriba = [...obra.plantas].sort((a, b) => b.cota - a.cota)[0];
    return pedir({ titulo: pl ? `Datos de ${pl.nombre}` : 'Nueva planta', campos: [
      { id: 'nombre', etiqueta: 'Nombre (Soterrani, Planta 1, Coberta…)', valor: pl?.nombre ?? `Planta ${obra.plantas.length}` },
      { id: 'cota', etiqueta: 'Cota del suelo respecto a planta baja (m)', tipo: 'numero', valor: pl?.cota ?? Math.round((arriba.cota + arriba.altura + 0.3) * 100) / 100 },
      { id: 'altura', etiqueta: 'Altura libre (m)', tipo: 'numero', valor: pl?.altura ?? arriba.altura }
    ], ok: pl ? 'Guardar' : 'Crear planta' });
  };
  const nueva = async (copiar) => {
    const r = await datos(null);
    if (!r) return;
    const p = nuevaPlanta(r.nombre || 'Planta');
    p.cota = Number.isFinite(r.cota) ? r.cota : 0;
    p.altura = r.altura > 0 ? r.altura : 2.7;
    if (copiar) {
      // misma escala, plano y muros/huecos de la planta actual (sin acabados) para ajustar lo que cambie
      p.plano = planta.plano; p.escala = planta.escala; p.calibracion = planta.calibracion; p.origen = planta.origen;
      const ids = new Map();
      for (const e of planta.elementos) if (e.tipo === 'muro') ids.set(e.id, 'm' + Math.random().toString(36).slice(2, 10));
      p.elementos = planta.elementos.filter((e) => e.tipo === 'muro' || e.tipo === 'hueco').map((e) => {
        const c = JSON.parse(JSON.stringify(e));
        c.id = e.tipo === 'muro' ? ids.get(e.id) : 'h' + Math.random().toString(36).slice(2, 10);
        if (e.tipo === 'hueco') c.muroId = ids.get(e.muroId);
        if (e.tipo === 'muro') c.altura = p.altura;
        for (const k in c.caras) c.caras[k] = null;
        return c;
      });
    }
    actualizar((o) => { o.plantas.push(p); });
    alCrear(p.id);
    cerrar();
  };
  return (
    <div className="modal-fondo" onClick={cerrar}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Plantas de la obra</h2>
        <p className="ayuda">De arriba abajo. Toca una para trabajar en ella. Cada planta tiene su plano y su escala.</p>
        {ordenadas.map((pl) => (
          <div key={pl.id} className={'fila-planta' + (pl.id === planta.id ? ' activa' : '')}>
            <button className="nombre" onClick={() => { cambiarPlanta(pl.id); cerrar(); }}>
              <b>{pl.nombre}</b>
              <span>cota {fmt(pl.cota)} m · altura {fmt(pl.altura)} m · {pl.elementos.length} elementos{pl.plano ? '' : ' · sin plano'}</span>
            </button>
            <button className="btn peq" onClick={async () => {
              const r = await datos(pl);
              if (r) actualizar((o) => { const x = o.plantas.find((q) => q.id === pl.id); x.nombre = r.nombre || x.nombre; if (Number.isFinite(r.cota)) x.cota = r.cota; if (r.altura > 0) x.altura = r.altura; });
            }}>Datos</button>
            {obra.plantas.length > 1 && <button className="btn peq peligro" onClick={async () => {
              const ok = await pedir({ titulo: `¿Borrar ${pl.nombre}?`, texto: 'Se borrará su plano y todo lo trazado en ella. Se puede deshacer.', ok: 'Borrar planta', peligro: true });
              if (!ok) return;
              const resto = obra.plantas.find((q) => q.id !== pl.id);
              actualizar((o) => { o.plantas = o.plantas.filter((q) => q.id !== pl.id); });
              cambiarPlanta(resto.id);
            }}>Borrar</button>}
          </div>
        ))}
        <div className="fila-botones">
          <button className="btn primario" onClick={() => nueva(false)}>Añadir planta con su plano</button>
          <button className="btn" disabled={!planta.escala} onClick={() => nueva(true)}>Añadir copiando muros de «{planta.nombre}»</button>
        </div>
        <div className="pie-modal"><span className="hueco" /><button className="btn" onClick={cerrar}>Cerrar</button></div>
      </div>
    </div>
  );
}

// ---------- Barra de ayuda bajo el plano ----------
function BarraAyuda({ herramienta, cadena, planta, cadenaRef, setCadena }) {
  let texto = '';
  const n = cadena?.puntos.length || 0;
  if (herramienta === 'mover') texto = 'Toca un elemento para verlo y cambiarlo. Arrastra para moverte por el plano; pellizca con dos dedos para hacer zoom.';
  if (herramienta === 'calibrar') texto = planta.escala ? `Escala actual: 1 m = ${fmt(1 / planta.escala, 0)} píxeles. Para recalibrar, marca otros dos puntos.` : 'Marca los dos extremos de una cota que conozcas (cuanto más larga, mejor) y escribe su medida real.';
  if (herramienta === 'muro') texto = n ? 'Toca el siguiente punto. Toca el primero para cerrar, o pulsa «Terminar».' : 'Toca donde empieza el muro. El dedo se ve en la lupa; al levantarlo se coloca el punto.';
  if (herramienta === 'referencia') texto = 'Toca un punto que esté en el mismo sitio en todas las plantas (esquina del núcleo de escalera, un pilar). Sirve para alinear las plantas en 3D.';
  if (herramienta === 'hueco') texto = 'Toca encima de un muro para poner una ventana o una puerta.';
  if (herramienta === 'pilar') texto = 'Toca donde va el centro del pilar. Luego puedes cambiar sus medidas o arrastrarlo.';
  if (herramienta === 'escalera') texto = n ? 'Toca donde termina el tramo (desembarco).' : 'Toca donde arranca la escalera (primer peldaño).';
  if (herramienta === 'barandilla') texto = n ? 'Toca el siguiente punto y pulsa «Terminar» al acabar.' : 'Toca donde empieza la barandilla.';
  if (herramienta === 'zona' || herramienta === 'forjado') texto = n < 3 ? `Toca las esquinas del ${herramienta === 'zona' ? 'recinto' : 'forjado'} una a una (${n} de al menos 3).` : 'Sigue tocando esquinas o toca la primera para cerrar.';
  return (
    <div className="barra-ayuda">
      <span>{texto}</span>
      {cadena && herramienta === 'muro' && <button className="btn primario" onClick={() => { cadenaRef.current = null; setCadena(null); }}>Terminar muro</button>}
      {cadena && herramienta === 'barandilla' && n >= 2 && <button className="btn primario" onClick={() => cadenaRef.cerrar?.()}>Terminar barandilla</button>}
      {cadena && (herramienta === 'zona' || herramienta === 'forjado') && n >= 3 && <button className="btn primario" onClick={() => cadenaRef.cerrar?.()}>Cerrar contorno</button>}
      {cadena && <button className="btn" onClick={() => { cadenaRef.current = null; setCadena(null); }}>Cancelar</button>}
    </div>
  );
}

// ---------- Opciones de la herramienta activa ----------
function OpcionesHerramienta({ herramienta, opciones, setOpciones, planta, actualizar, avisar }) {
  const set = (k, v) => setOpciones({ ...opciones, [k]: v });
  return (
    <div className="panel-cuerpo">
      <h2>{HERRAMIENTAS.find((h) => h.id === herramienta)?.nombre}</h2>
      {herramienta === 'mover' && <p>Elige una herramienta a la izquierda para trazar, o toca algo del plano para cambiarlo.</p>}
      {herramienta === 'referencia' && <p>Marca el mismo punto en cada planta para que las plantas queden una encima de otra en la maqueta. Si todos los planos salen del mismo archivo y con el mismo encuadre, no hace falta.</p>}
      {herramienta === 'calibrar' && <>
        <p>La escala convierte el dibujo en metros reales. Todas las medidas y m² salen de aquí.</p>
        <p className="dato">{!planta.escala ? 'Sin calibrar' : planta.calibracion?.porEscala ? <>Calibrado con la escala <b>1:{planta.calibracion.porEscala}</b></> : <>Calibrado: <b>{fmt(planta.calibracion?.distancia)} m</b> de referencia</>}</p>
        {planta.plano?.papelPorPx ? <>
          <h3>O usa la escala del plano</h3>
          <p className="ayuda">Vale si el PDF se sacó «a escala» (sin «ajustar a página»).{planta.plano.escalaTexto ? ` En el cajetín pone 1:${planta.plano.escalaTexto}.` : ''}</p>
          <div className="fila-botones">
            {[50, 100, 20, 200].map((n) => (
              <button key={n} className={'btn' + (planta.calibracion?.porEscala === n ? ' primario' : '')} onClick={() => {
                actualizar((o) => { const p = plantaActiva(o); p.escala = p.plano.papelPorPx * n; p.calibracion = { porEscala: n }; });
                avisar(`Escala 1:${n} aplicada. Comprueba una medida conocida para estar seguro.`);
              }}>1:{n}</button>
            ))}
          </div>
        </> : <p className="ayuda">Si el plano es un PDF, vuelve a subirlo para poder elegir la escala 1:50 o 1:100 directamente.</p>}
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
      {herramienta === 'pilar' && <>
        <div className="fila-campos">
          <NumCampo etiqueta="Ancho (cm)" valor={Math.round(opciones.pilarAncho * 100)} cambiar={(v) => set('pilarAncho', Math.max(5, v) / 100)} />
          <NumCampo etiqueta="Fondo (cm)" valor={Math.round(opciones.pilarFondo * 100)} cambiar={(v) => set('pilarFondo', Math.max(5, v) / 100)} />
        </div>
        <p className="ayuda">Va de suelo a techo de la planta. Se cuenta por unidades y por m² de sus caras (para pintura o revestimiento).</p>
      </>}
      {herramienta === 'escalera' && <>
        <NumCampo etiqueta="Ancho del tramo (m)" valor={opciones.escaleraAncho} cambiar={(v) => set('escaleraAncho', Math.max(0.5, v))} />
        <p className="ayuda">Marca el arranque y el final del tramo. Los peldaños salen de la altura de la planta (unos 17,5 cm cada uno).</p>
      </>}
      {herramienta === 'barandilla' && <>
        <NumCampo etiqueta="Altura (m)" valor={opciones.barandillaAlto} cambiar={(v) => set('barandillaAlto', Math.max(0.3, v))} />
        <p className="ayuda">Se mide en metros lineales.</p>
      </>}
    </div>
  );
}

// Recuento de carpinterías por código (FE-01, PT-03…) en toda la planta
function ResumenCodigos({ planta }) {
  const r = new Map();
  for (const h of planta.elementos) if (h.tipo === 'hueco' && h.codigo) r.set(h.codigo, (r.get(h.codigo) || 0) + 1);
  if (!r.size) return null;
  return <p className="ayuda">En esta planta: {[...r.entries()].sort().map(([k, n]) => `${k} × ${n}`).join(' · ')}</p>;
}

// ---------- Propiedades del elemento seleccionado ----------
function Propiedades({ el, planta, obra, actualizar, borrar, cerrar }) {
  const cambia = (k, v) => actualizar((o) => { const e = plantaActiva(o).elementos.find((x) => x.id === el.id); if (e) e[k] = v; });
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
          {TIPOS_MURO.map((t) => <button key={t.id} className={'btn peq' + (el.tipoMuro === t.id ? ' on' : '')} onClick={() => actualizar((o) => { const e = plantaActiva(o).elementos.find((x) => x.id === el.id); e.tipoMuro = t.id; e.capitulo = t.capitulo; })}>{t.nombre}</button>)}
        </div>
        <dl><dt>Superficie por cara</dt><dd className="grande">{fm2(m.superficie)}</dd></dl>
        <p className="ayuda">Arrastra los círculos amarillos para estirarlo o girarlo, o arrastra el muro para moverlo en paralelo. Los muros que se tocan le siguen.</p>
        <div className="fila-campos">
          <NumCampo etiqueta="Largo a eje (m)" valor={Math.round(m.largo * 100) / 100} cambiar={(v) => actualizar((o) => cambiarLargo(plantaActiva(o), el.id, v))} />
          <button className="btn" onClick={() => actualizar((o) => { const p = plantaActiva(o); const w = p.elementos.find((x) => x.id === el.id); partirMuro(p, el.id, [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]); })}>Partir en dos</button>
        </div>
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
        <div className="fila-campos">
          <label className="campo"><span>Código de carpintería</span><input value={el.codigo || ''} placeholder={el.clase === 'puerta' ? 'PT-01' : 'FE-01'} onChange={(e) => cambia('codigo', e.target.value.toUpperCase())} /></label>
          {el.clase !== 'puerta' && <button className={'btn' + (el.persiana ? ' on' : '')} onClick={() => actualizar((o) => { const h = plantaActiva(o).elementos.find((x) => x.id === el.id); h.persiana = !h.persiana; if (h.persiana) h.caras.persiana = h.caras.persiana ?? null; else delete h.caras.persiana; })}>{el.persiana ? 'Con persiana' : 'Sin persiana'}</button>}
        </div>
        <ResumenCodigos planta={planta} />
        <dl><dt>Superficie del hueco</dt><dd>{fm2(m.superficie)}</dd><dt>Muro</dt><dd>{muro ? nombreElemento(muro, planta) + ` (${fm(L)})` : '—'}</dd></dl>
      </>}
      {el.tipo === 'zona' && <>
        <div className="fila-botones">
          {TIPOS_ZONA.map((t) => <button key={t.id} className={'btn peq' + (el.tipoZona === t.id ? ' on' : '')} onClick={() => actualizar((o) => { const e = plantaActiva(o).elementos.find((x) => x.id === el.id); e.tipoZona = t.id; e.capitulo = t.capitulo; e.cota = t.id === 'falso_techo' ? Math.min(2.6, planta.altura - 0.1) : 0; })}>{t.nombre}</button>)}
        </div>
        <dl><dt>Superficie</dt><dd className="grande">{fm2(m.superficie)}</dd><dt>Perímetro</dt><dd>{fm(perimetro(el.puntos) * planta.escala)}</dd></dl>
        {el.tipoZona === 'pavimento' && <button className={'btn ancho' + (el.caras.rodapie !== undefined ? ' on' : '')} onClick={() => actualizar((o) => { const z = plantaActiva(o).elementos.find((x) => x.id === el.id); if (z.caras.rodapie !== undefined) delete z.caras.rodapie; else z.caras.rodapie = null; })}>{el.caras.rodapie !== undefined ? `Con rodapié: ${fm(m.perimetro)}` : 'Añadir rodapié (por el perímetro)'}</button>}
        {el.tipoZona === 'falso_techo' && <NumCampo etiqueta="Altura del falso techo (m)" valor={el.cota} cambiar={(v) => cambia('cota', v)} />}
      </>}
      {el.tipo === 'pilar' && <>
        <dl><dt>Medidas</dt><dd>{m.texto}</dd><dt>Superficie de caras</dt><dd className="grande">{fm2(m.superficie)}</dd><dt>Volumen</dt><dd>{fmt(m.volumen, 3)} m³</dd></dl>
        <div className="fila-campos">
          <NumCampo etiqueta="Ancho (cm)" valor={Math.round(el.ancho * 100)} cambiar={(v) => cambia('ancho', Math.max(5, v) / 100)} />
          <NumCampo etiqueta="Fondo (cm)" valor={Math.round(el.fondo * 100)} cambiar={(v) => cambia('fondo', Math.max(5, v) / 100)} />
          <NumCampo etiqueta="Altura (m)" valor={el.altura} cambiar={(v) => cambia('altura', Math.max(0.1, v))} />
        </div>
      </>}
      {el.tipo === 'escalera' && <>
        <dl><dt>Medidas</dt><dd>{m.texto}</dd><dt>Contrahuella</dt><dd>{fmt(el.altura / m.peldanos * 100, 1)} cm</dd><dt>Huella</dt><dd>{fmt(m.largo / m.peldanos * 100, 1)} cm</dd></dl>
        <div className="fila-campos">
          <NumCampo etiqueta="Ancho (m)" valor={el.ancho} cambiar={(v) => cambia('ancho', Math.max(0.5, v))} />
          <NumCampo etiqueta="Altura a salvar (m)" valor={el.altura} cambiar={(v) => cambia('altura', Math.max(0.2, v))} />
        </div>
      </>}
      {el.tipo === 'barandilla' && <>
        <dl><dt>Largo</dt><dd className="grande">{fm(m.largo)}</dd></dl>
        <NumCampo etiqueta="Altura (m)" valor={el.altura} cambiar={(v) => cambia('altura', Math.max(0.3, v))} />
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
