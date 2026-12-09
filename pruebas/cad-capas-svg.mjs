import { LibreDwg, Dwg_File_Type } from '@mlightcad/libredwg-web';
import fs from 'fs';
const { extraer, agruparDibujos, esCapaMuro, murosDesdeCad } = await import('/home/claude/visor/src/cad.js');
const lib = await LibreDwg.create('/home/claude/visor/node_modules/@mlightcad/libredwg-web/wasm');
const cad = extraer(lib.convert(lib.dwg_read_data(new Uint8Array(fs.readFileSync(process.argv[2])), Dwg_File_Type.DWG)));
const capas = process.argv[4].split(',');
const capasMuro = cad.capas.filter((c) => esCapaMuro(c.nombre)).map((c) => c.nombre);
const z = agruparDibujos(cad, capasMuro).find((g) => g.nombre === process.argv[3]);
const k = 120, X = (x) => (x - z.x0 + 0.5) * k, Y = (y) => (z.y1 + 0.5 - y) * k;
const col = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#9a6324', '#000'];
let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${(z.x1 - z.x0 + 1) * k}" height="${(z.y1 - z.y0 + 1) * k + 40}"><rect width="100%" height="100%" fill="#fff"/>`;
const den = (x, y) => x > z.x0 - 0.5 && x < z.x1 + 0.5 && y > z.y0 - 0.5 && y < z.y1 + 0.5;
capas.forEach((c, i) => {
  const capa = cad.capas.find((x) => x.visible === c)?.nombre;
  for (const l of cad.lineas) if (l.capa === capa && den(l.x1, l.y1)) s += `<line x1="${X(l.x1)}" y1="${Y(l.y1)}" x2="${X(l.x2)}" y2="${Y(l.y2)}" stroke="${col[i]}" stroke-width="1.5"/>`;
  for (const a of cad.arcos) if (a.capa === capa && den(a.cx + a.r * Math.cos(a.a0), a.cy + a.r * Math.sin(a.a0))) {
    let sw = (a.a1 - a.a0 + 2 * Math.PI) % (2 * Math.PI); if (sw < 1e-6) sw = 2 * Math.PI - 1e-3;
    const p = [X(a.cx + a.r * Math.cos(a.a0)), Y(a.cy + a.r * Math.sin(a.a0))], q = [X(a.cx + a.r * Math.cos(a.a0 + sw)), Y(a.cy + a.r * Math.sin(a.a0 + sw))];
    s += `<path d="M${p} A${a.r * k} ${a.r * k} 0 ${sw > Math.PI ? 1 : 0} 0 ${q}" fill="none" stroke="${col[i]}" stroke-width="1.5"/>`;
  }
  s += `<text x="${10 + i * 200}" y="${(z.y1 - z.y0 + 1) * k + 30}" fill="${col[i]}" font-size="20">${c}</text>`;
});
if (process.argv[5]) {
  const m = murosDesdeCad(cad, { zona: z, capasMuro: process.argv[5].split(',').map((c) => cad.capas.find((x) => x.visible === c)?.nombre), origen: { x: z.x0 - 0.5, y: z.y1 + 0.5 }, k });
  for (const w of m) s += `<line x1="${w.a[0]}" y1="${w.a[1]}" x2="${w.b[0]}" y2="${w.b[1]}" stroke="${w.cortina ? "rgba(0,120,255,.45)" : "rgba(255,140,0,.55)"}" stroke-width="${w.espesor * k}"/>`;
}
fs.writeFileSync(process.argv[6] || '/tmp/claude-0/real/capas.svg', s + '</svg>');
