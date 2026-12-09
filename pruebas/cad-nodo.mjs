import { LibreDwg, Dwg_File_Type } from '@mlightcad/libredwg-web';
import fs from 'fs';
const { extraer, agruparDibujos, murosDesdeCad, esCapaMuro, recintosDesdeCad } = await import('/home/claude/visor/src/cad.js');
const lib = await LibreDwg.create('/home/claude/visor/node_modules/@mlightcad/libredwg-web/wasm');
const f = process.argv[2];
const d = lib.dwg_read_data(new Uint8Array(fs.readFileSync(f)), /dxf$/i.test(f) ? Dwg_File_Type.DXF : Dwg_File_Type.DWG);
const cad = extraer(lib.convert(d));
console.log('lineas', cad.lineas.length, 'arcos', cad.arcos.length, 'textos', cad.textos.length, 'faltan', cad.faltan);
const capasMuro = cad.capas.filter((c) => esCapaMuro(c.nombre)).map((c) => c.nombre);
console.log('capas muro', capasMuro);
const g = agruparDibujos(cad, capasMuro);
console.log('dibujos', g.map((r) => [r.x0, r.y0, r.x1, r.y1].map((v) => v.toFixed(1)).join(',')));
for (const zona of g.slice(0, 1)) {
  const origen = { x: zona.x0 - 1, y: zona.y1 + 1 }, k = 100;
  const m = murosDesdeCad(cad, { zona, capasMuro, origen, k });
  for (const w of m) console.log((w.curvo ? 'C ' : '  ') + [w.a, w.b].map((p) => `(${(p[0] / k + origen.x).toFixed(2)},${(origen.y - p[1] / k).toFixed(2)})`).join('-'), 'e', w.espesor, w.tabique ? 'tab' : '', JSON.stringify(w.huecos));
  console.log(recintosDesdeCad(cad, { zona, origen, k }));
}
