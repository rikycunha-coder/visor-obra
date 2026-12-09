// Ventana para traer un plano de AutoCAD: elegir las capas de muros y qué planta del archivo usar.
import { useMemo, useState } from 'react';
import { agruparDibujos, dibujarZona, esCapaMuro, nombreCapa } from './cad.js';

export default function ImportarCad({ cad, nombre, planta, cerrar, importar }) {
  const conGeometria = cad.capas.filter((c) => c.lineas + c.arcos > 0);
  const [capas, setCapas] = useState(() => conGeometria.filter((c) => esCapaMuro(c.nombre)).map((c) => c.nombre));
  const [verTodas, setVerTodas] = useState(false);
  const dibujos = useMemo(() => agruparDibujos(cad, capas), [cad, capas]);
  const miniaturas = useMemo(() => dibujos.map((z) => dibujarZona(cad, z, { capasMuro: capas, ancho: 360, margen: 0.5 }).src), [cad, dibujos, capas]);
  const cambiar = (n) => setCapas(capas.includes(n) ? capas.filter((x) => x !== n) : [...capas, n]);
  const lista = verTodas ? conGeometria : conGeometria.filter((c) => capas.includes(c.nombre) || esCapaMuro(c.nombre) || c.lineas + c.arcos > 20);
  const xref = (n) => n.replace(/\.dwg$/i, '') + '.dwg';

  return (
    <div className="modal-fondo">
      <div className="modal grande importar-cad" role="dialog" aria-label="Importar plano de AutoCAD">
        <h2>Plano de AutoCAD</h2>
        <p className="ayuda">{nombre}. Se abre aquí mismo, sin enviarlo a ningún sitio. Las medidas salen del archivo: no hace falta calibrar.</p>

        {cad.faltan.length > 0 && (
          <div className="aviso-cad">
            <b>Faltan referencias externas.</b> Este archivo enlaza otros dibujos que no vienen dentro:
            <ul>{cad.faltan.map((f) => <li key={f}>{xref(f)}</li>)}</ul>
            Si los muros están en ellos, en AutoCAD escribe <b>REFX</b>, botón derecho sobre cada referencia, <b>Unir</b> y luego <b>Insertar</b>. Guarda y vuelve a subir el archivo.
          </div>
        )}

        <h3>1. Capas donde están los muros</h3>
        <p className="ayuda">Marca las capas de muros y tabiques. Las cotas, textos y sombreados no hacen falta.</p>
        <div className="capas-cad">
          {lista.map((c) => (
            <button key={c.nombre} className={'chip-capa' + (capas.includes(c.nombre) ? ' on' : '')} onClick={() => cambiar(c.nombre)} aria-pressed={capas.includes(c.nombre)}>
              {nombreCapa(c.nombre)} <small>{c.lineas + c.arcos}</small>
            </button>
          ))}
          {!verTodas && lista.length < conGeometria.length && <button className="chip-capa mas" onClick={() => setVerTodas(true)}>Ver todas las capas ({conGeometria.length})</button>}
        </div>

        <h3>2. Elige el dibujo de «{planta.nombre}»</h3>
        {!capas.length && <p className="ayuda">Marca al menos una capa de muros.</p>}
        {capas.length > 0 && !dibujos.length && <p className="ayuda">No hay líneas en las capas marcadas. Prueba con otras capas{cad.faltan.length ? ' o une las referencias externas' : ''}.</p>}
        <div className="dibujos-cad">
          {dibujos.map((z, i) => (
            <button key={i} className="dibujo-cad" onClick={() => importar({ zona: z, capasMuro: capas })}>
              <img src={miniaturas[i]} alt="" />
              <span>{z.nombre || `Dibujo ${i + 1}`} <small>{(z.x1 - z.x0).toFixed(0)} × {(z.y1 - z.y0).toFixed(0)} m</small></span>
            </button>
          ))}
        </div>
        <div className="fila-botones"><button className="btn" onClick={cerrar}>Cancelar</button></div>
      </div>
    </div>
  );
}
