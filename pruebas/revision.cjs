// Revisión de la propuesta: quitar todos, recuperar uno tocándolo, añadir uno a mano, aceptar.
const { chromium } = require('playwright');
const [PDF, PAG = '4', OUT = '/tmp'] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errores = [];
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('http://localhost:4173/');
  await p.setInputFiles('input[accept^="application/pdf"]', PDF);
  await p.waitForSelector('.modal', { timeout: 30000 });
  await p.fill('.modal input', PAG); await p.click('.modal button[type=submit]');
  await p.waitForSelector('.herr.on >> text=Calibrar', { timeout: 60000 });
  await p.evaluate(() => { const v = window.__vistaPlano.current, r = document.querySelector('.lienzo').getBoundingClientRect(); const [x0, y0, x1, y1] = [150, 580, 3300, 2000]; const s = Math.min(r.width / (x1 - x0), r.height / (y1 - y0)); Object.assign(v, { s, x: (r.width - (x1 - x0) * s) / 2 - x0 * s, y: (r.height - (y1 - y0) * s) / 2 - y0 * s }); });
  const pant = async (pt) => p.evaluate(([x, y]) => { const v = window.__vistaPlano.current; const r = document.querySelector('.lienzo').getBoundingClientRect(); return [r.left + x * v.s + v.x, r.top + y * v.s + v.y]; }, pt);
  const clic = async (pt) => { const [x, y] = await pant(pt); await p.mouse.click(x, y); await p.waitForTimeout(150); };
  await p.getByText('Detectar muros').click();
  await p.waitForSelector('text=Muros detectados', { timeout: 30000 });
  await p.getByRole('button', { name: 'Quitar todos' }).click();
  await clic([1060, 1930]);           // muro de abajo: recuperarlo
  await clic([1722, 1720]);           // tabique entre baños: recuperarlo
  await p.getByRole('button', { name: /Añadir un muro/ }).click();
  await clic([2900, 1200]); await clic([2900, 1500]);  // uno nuevo a mano
  await p.getByRole('button', { name: 'Seguir revisando la propuesta' }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/20-revision.png' });
  console.log('PANEL:', (await p.textContent('.lateral')).replace(/\s+/g, ' ').slice(0, 120));
  await p.getByRole('button', { name: /Aceptar \d+ muros/ }).click();
  await p.waitForTimeout(300);
  console.log('AVISO:', (await p.textContent('body')).match(/\d+ muros y \d+ huecos añadidos/)?.[0]);
  console.log('ERRORES:', errores.join(' | ') || 'ninguno');
  await b.close();
})();
