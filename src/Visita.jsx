// Fase 3: opciones A/B por superficie y modo visita con la Dirección Facultativa.
import { useState } from 'react';
import { nombreElemento, etiquetaCara, recintoDe, decisionDe, hoy } from './modelo.js';
import { uid } from './util.js';
import { describirAcabado } from './salidas.js';

const buscar = (o, id) => { for (const p of o.plantas) { const e = p.elementos.find((x) => x.id === id); if (e) return { p, e }; } return {}; };
const Muestra = ({ color, grande }) => <span className={'muestra-ac' + (grande ? ' grande' : '')} style={{ background: color || '#fff' }} />;
const igual = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

// ---------- Opciones A/B (en el panel de la superficie) ----------
export function OpcionesAB({ el, cara, obra, actualizar }) {
  const op = el.opciones?.[cara] || {};
  const actual = el.caras[cara];
  const guardar = (k) => actualizar((o) => { const { e } = buscar(o, el.id); if (!e) return; e.opciones = e.opciones || {}; e.opciones[cara] = { ...(e.opciones[cara] || {}), [k]: actual }; });
  const quitar = (k) => actualizar((o) => { const { e } = buscar(o, el.id); if (e?.opciones?.[cara]) delete e.opciones[cara][k]; });
  const ver = (k) => actualizar((o) => { const { e } = buscar(o, el.id); if (e) e.caras[cara] = op[k]; });
  return (
    <div className="opciones-ab">
      <h3>Opciones para la D.F.</h3>
      {['A', 'B'].map((k) => {
        const d = op[k] !== undefined ? describirAcabado(op[k], obra) : null;
        return (
          <div key={k} className={'fila-opcion' + (d && igual(op[k], actual) ? ' on' : '')}>
            <b className="letra">{k}</b>
            {d ? <><Muestra color={d.color} /><span className="txt">{d.texto}</span>
              <button className="btn peq" onClick={() => ver(k)}>Ver</button>
              <button className="btn peq" onClick={() => quitar(k)} aria-label={`Quitar opción ${k}`}>✕</button></>
              : <><span className="txt gris">Vacía</span><button className="btn peq" disabled={!actual} onClick={() => guardar(k)}>Usar el acabado actual</button></>}
          </div>
        );
      })}
      <p className="ayuda">Aplica un material o RAL, guárdalo como A; aplica otro y guárdalo como B. En la visita se alternan con un toque.</p>
    </div>
  );
}

// ---------- Barra superior del modo visita ----------
export function BarraVisita({ visita, captura, terminar }) {
  const ap = visita.decisiones.filter((d) => d.resultado === 'aprobado').length;
  return (
    <div className="barra-visita">
      <b>Visita D.F. · {new Date(visita.fecha + 'T12:00:00').toLocaleDateString('es-ES')}</b>
      <span>{visita.decisiones.length} decisiones ({ap} aprobadas) · {visita.capturas.length} capturas</span>
      <span className="hueco" />
      <button className="btn" onClick={captura}>Captura para el acta</button>
      <button className="btn primario" onClick={terminar}>Terminar visita</button>
    </div>
  );
}

// ---------- Ficha de la superficie tocada, en la visita ----------
export function FichaVisita({ obra, visita, seleccion, actualizar, cerrar, avisar }) {
  const [nota, setNota] = useState('');
  const [quien, setQuien] = useState(visita.asistentes[0] || '');
  const { p, e: el } = seleccion ? buscar(obra, seleccion.elId) : {};
  if (!el) return <div className="ficha-visita vacia">Toca una superficie de la maqueta para verla y decidir.</div>;
  const cara = seleccion.cara || Object.keys(el.caras)[0];
  const ac = describirAcabado(el.caras[cara], obra);
  const op = el.opciones?.[cara] || {};
  const rec = recintoDe(p, el, cara);
  const previa = decisionDe(obra, el.id, cara);
  const decidir = (resultado) => {
    const d = {
      id: uid('d'), elId: el.id, cara, plantaId: p.id, planta: p.nombre, superficie: `${nombreElemento(el, p)} · ${etiquetaCara[cara]}`,
      acabado: el.caras[cara] || null, acabadoTexto: ac.texto, resultado, nota: nota.trim(), quien, cuando: new Date().toISOString()
    };
    actualizar((o) => {
      const v = o.visitas.find((x) => x.id === visita.id);
      v.decisiones.push(d);
      // lo aprobado queda también como estado con fecha (se ve en la línea de tiempo)
      if (resultado === 'aprobado') {
        const { e } = buscar(o, el.id);
        e.estados = e.estados || {};
        const h = (e.estados[cara] = e.estados[cara] || []);
        const reg = { estado: 'aprobado', fecha: visita.fecha || hoy(), nota: `D.F.${quien ? ' (' + quien + ')' : ''}${d.nota ? ': ' + d.nota : ''}` };
        const i = h.findIndex((x) => x.fecha === reg.fecha);
        if (i >= 0) h[i] = reg; else h.push(reg);
        h.sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
      }
    });
    setNota('');
    avisar(resultado === 'aprobado' ? `Aprobado: ${ac.texto}` : `Marcado «a cambiar»${d.nota ? ': ' + d.nota : ''}`);
  };
  const ver = (k) => actualizar((o) => { const { e } = buscar(o, el.id); if (e) e.caras[cara] = op[k]; });
  return (
    <div className="ficha-visita">
      <div className="cab-ficha">
        <div>
          <h2>{nombreElemento(el, p)} · {etiquetaCara[cara]}</h2>
          <span className="gris">{p.nombre}{rec ? ` · ${nombreElemento(rec, p)}` : ''}</span>
        </div>
        <button className="btn peq" onClick={cerrar}>Cerrar</button>
      </div>
      <div className="acabado-grande">
        <Muestra color={ac.color} grande />
        <div><b>{ac.texto}</b>{ac.ref && <div className="gris">{ac.ref}</div>}{el.caras[cara]?.tipo === 'ral' && <div className="aviso-ral">Color orientativo: manda la muestra física.</div>}</div>
      </div>
      {(op.A !== undefined || op.B !== undefined) && (
        <div className="segmentos ab">
          {['A', 'B'].filter((k) => op[k] !== undefined).map((k) => (
            <button key={k} className={igual(op[k], el.caras[cara]) ? 'on' : ''} onClick={() => ver(k)}>Opción {k}: {describirAcabado(op[k], obra).texto}</button>
          ))}
        </div>
      )}
      {previa && <p className="previa">Última decisión: <b className={previa.resultado}>{previa.resultado === 'aprobado' ? 'Aprobado' : 'A cambiar'}</b> el {new Date(previa.cuando).toLocaleDateString('es-ES')}{previa.quien ? ` por ${previa.quien}` : ''}{previa.nota ? ` · «${previa.nota}»` : ''}</p>}
      {visita.asistentes.length > 0 && (
        <div className="quien">Decide: {visita.asistentes.map((a) => <button key={a} className={'chip' + (quien === a ? ' on' : '')} onClick={() => setQuien(a)}>{a}</button>)}</div>
      )}
      <input className="nota-visita" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (p. ej. «más claro», «otra referencia»)" />
      <div className="botones-decision">
        <button className="btn-decision ok" onClick={() => decidir('aprobado')}>✔ Aprobado</button>
        <button className="btn-decision mal" onClick={() => decidir('cambiar')}>✖ A cambiar</button>
      </div>
    </div>
  );
}
