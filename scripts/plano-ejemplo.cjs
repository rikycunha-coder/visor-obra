// Genera public/ejemplo.pdf: planta de una vivienda tipo a escala 1:50 en A3 apaisado.
const { chromium } = require('playwright');
const K = 20; // mm por metro (1:50)
const OX = 80, OY = 60;
const R = (x, y, w, h, f = '#111') => `<rect x="${OX + x * K}" y="${OY + y * K}" width="${w * K}" height="${h * K}" fill="${f}"/>`;
const L = (x1, y1, x2, y2, w = 0.25) => `<line x1="${OX + x1 * K}" y1="${OY + y1 * K}" x2="${OX + x2 * K}" y2="${OY + y2 * K}" stroke="#111" stroke-width="${w}"/>`;
const T = (x, y, t, s = 5, a = 'middle') => `<text x="${OX + x * K}" y="${OY + y * K}" font-size="${s}" text-anchor="${a}" font-family="Arial">${t}</text>`;
const ventanaH = (x0, x1, y0, y1) => R(x0, y0, x1 - x0, y1 - y0, '#fff') + L(x0, y0, x1, y0) + L(x0, y1, x1, y1) + L(x0, (y0 + y1) / 2, x1, (y0 + y1) / 2, 0.35) + L(x0, y0, x0, y1) + L(x1, y0, x1, y1);
const ventanaV = (y0, y1, x0, x1) => R(x0, y0, x1 - x0, y1 - y0, '#fff') + L(x0, y0, x0, y1) + L(x1, y0, x1, y1) + L((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, 0.35) + L(x0, y0, x1, y0) + L(x0, y1, x1, y1);
const puerta = (hx, hy, r, a0, a1) => {
  const p = (a) => [OX + (hx + r * Math.cos(a)) * K, OY + (hy + r * Math.sin(a)) * K];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `<path d="M${OX + hx * K} ${OY + hy * K} L${x0} ${y0} A${r * K} ${r * K} 0 0 1 ${x1} ${y1}" fill="none" stroke="#111" stroke-width="0.25"/>`;
};
let s = '';
// Cerramientos (30 cm)
s += R(0, 0, 2.0, 0.3) + R(3.2, 0, 3.3, 0.3) + R(7.7, 0, 2.3, 0.3);            // norte
s += ventanaH(2.0, 3.2, 0, 0.3) + ventanaH(6.5, 7.7, 0, 0.3);
s += R(0, 7.7, 1.5, 0.3) + R(3.0, 7.7, 3.5, 0.3) + R(7.7, 7.7, 2.3, 0.3);        // sur
s += ventanaH(1.5, 3.0, 7.7, 8) + ventanaH(6.5, 7.7, 7.7, 8);
s += R(0, 0, 0.3, 8);                                                            // oeste
s += R(9.7, 0, 0.3, 5.6) + R(9.7, 6.5, 0.3, 1.5);                                // este con puerta de entrada
s += puerta(9.7, 5.6, 0.9, Math.PI / 2, Math.PI);
// Tabiques (10 cm)
s += R(4.95, 0.3, 0.1, 3.2) + R(4.95, 4.3, 0.1, 0.2);                            // salón | dormitorio
s += puerta(5.05, 3.5, 0.8, 0, Math.PI / 2);
s += R(0.3, 4.45, 1.7, 0.1) + R(2.8, 4.45, 3.2, 0.1) + R(6.8, 4.45, 2.9, 0.1);   // pasillo
s += puerta(2.0, 4.55, 0.8, 0, Math.PI / 2) + puerta(6.0, 4.45, 0.8, -Math.PI / 2, 0);
s += R(3.45, 4.55, 0.1, 3.15);                                                   // baño | cocina
// Textos
s += T(2.6, 2.4, 'SALÓN-COMEDOR') + T(2.6, 2.75, 'S = 19,6 m²', 3.5);
s += T(7.4, 2.4, 'DORMITORIO') + T(7.4, 2.75, 'S = 19,5 m²', 3.5);
s += T(1.9, 6.2, 'BAÑO') + T(1.9, 6.55, 'S = 9,7 m²', 3.5);
s += T(6.6, 6.2, 'COCINA') + T(6.6, 6.55, 'S = 19,0 m²', 3.5);
// Cotas
s += L(0, -1, 10, -1, 0.2) + L(0, -1.2, 0, -0.4, 0.2) + L(10, -1.2, 10, -0.4, 0.2) + T(5, -1.15, '10,00', 4.5);
s += L(-1, 0, -1, 8, 0.2) + L(-1.2, 0, -0.4, 0, 0.2) + L(-1.2, 8, -0.4, 8, 0.2);
s += `<text transform="translate(${OX - 1.15 * K} ${OY + 4 * K}) rotate(-90)" font-size="4.5" text-anchor="middle" font-family="Arial">8,00</text>`;
// Cajetín
const caj = `<rect x="300" y="245" width="110" height="42" fill="none" stroke="#111" stroke-width="0.5"/>
<text x="305" y="256" font-size="5" font-family="Arial" font-weight="bold">VIVIENDA TIPO · PLANTA BAJA</text>
<text x="305" y="265" font-size="4" font-family="Arial">Plano de ejemplo para el visor de obra</text>
<text x="305" y="274" font-size="4" font-family="Arial">Escala 1:50 (A3)   Cotas en metros</text>
<text x="305" y="283" font-size="3.5" font-family="Arial">Altura libre 2,70 m</text>`;
const html = `<html><body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="0 0 420 297">
<rect width="420" height="297" fill="#fff"/><rect x="8" y="8" width="404" height="281" fill="none" stroke="#111" stroke-width="0.6"/>${s}${caj}</svg></body></html>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent(html);
  await p.pdf({ path: process.argv[2], width: '420mm', height: '297mm', printBackground: true, pageRanges: '1' });
  await b.close();
})();
