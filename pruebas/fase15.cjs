// Prueba con un plano real (PDF de varias páginas, 1:50, sin cotas): escala automática, detección,
// edición directa (arrastrar muro), pilar, escalera, barandilla, maqueta y paseo.
// Uso: node pruebas/fase15.cjs plano.pdf página carpeta-capturas
const { chromium } = require('playwright');
const [PDF, PAG = '4', OUT = '/tmp'] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  await p.goto('http://localhost:4173/');
  await p.waitForSelector('text=Mi obra', { timeout: 20000 }).catch(() => {});
  await p.setInputFiles('input[accept^="application/pdf"]', PDF);
  await p.waitForSelector('.modal', { timeout: 30000 });
  await p.fill('.modal input', PAG);
  await p.click('.modal button[type=submit]');
  await p.waitForSelector('.herr.on >> text=Calibrar', { timeout: 60000 });
  await p.waitForTimeout(800);
  console.log('AVISO:', (await p.textContent('body')).match(/He leído[^.]*\./)?.[0] || 'sin escala automática');
  await p.screenshot({ path: OUT + '/10-escala.png' });
  // Encuadrar la planta (zona del edificio en la lámina)
  const encuadre = async (x0, y0, x1, y1) => {
    await p.evaluate(([x0, y0, x1, y1]) => {
      const v = window.__vistaPlano.current, r = document.querySelector('.lienzo').getBoundingClientRect();
      const s = Math.min(r.width / (x1 - x0), r.height / (y1 - y0));
      Object.assign(v, { s, x: (r.width - (x1 - x0) * s) / 2 - x0 * s, y: (r.height - (y1 - y0) * s) / 2 - y0 * s });
    }, [x0, y0, x1, y1]);
    const r = await p.locator('.lienzo').first().boundingBox();
    await p.mouse.move(r.x + 10, r.y + 10); await p.mouse.wheel(0, 1); await p.waitForTimeout(200);
  };
  const pant = async (pt) => p.evaluate(([x, y]) => { const v = window.__vistaPlano.current; const r = document.querySelector('.lienzo').getBoundingClientRect(); return [r.left + x * v.s + v.x, r.top + y * v.s + v.y]; }, pt);
  const clic = async (pt) => { const [x, y] = await pant(pt); await p.mouse.click(x, y); await p.waitForTimeout(120); };
  await encuadre(150, 580, 3300, 2000);
  await p.getByText('Detectar muros').click();
  await p.waitForSelector('text=Muros detectados', { timeout: 30000 });
  await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + '/11-deteccion.png' });
  await p.getByRole('button', { name: /Aceptar \d+ muros/ }).click();
  await p.waitForTimeout(300);
  // Elegir el tabique entre los dos baños y arrastrarlo 30 cm
  await p.getByRole('button', { name: 'Mover y elegir' }).click();
  await clic([1722, 1720]);
  await p.waitForTimeout(200);
  console.log('ELEGIDO:', (await p.textContent('.lateral')).replace(/\s+/g, ' ').slice(0, 90));
  await p.screenshot({ path: OUT + '/12-elegido.png' });
  const [x, y] = await pant([1722, 1720]);
  const esc = 0.0052526;
  const [x2] = await pant([1722 + 0.3 / esc, 1720]);
  await p.mouse.move(x, y); await p.mouse.down();
  for (let k = 1; k <= 10; k++) { await p.mouse.move(x + (x2 - x) * k / 10, y); await p.waitForTimeout(30); }
  await p.screenshot({ path: OUT + '/13-arrastrando.png' });
  await p.mouse.up();
  await p.waitForTimeout(200);
  // Pilar, escalera y barandilla
  await p.getByRole('button', { name: 'Pilar', exact: true }).click();
  await clic([2250, 1180]);
  await p.getByRole('button', { name: 'Escalera', exact: true }).click();
  await clic([2100, 1380]); await clic([2100, 1000]);
  await p.getByRole('button', { name: 'Barandilla', exact: true }).click();
  await clic([2640, 1060]); await clic([2900, 1300]); await clic([3050, 1560]);
  await p.getByRole('button', { name: 'Terminar barandilla' }).click();
  await p.getByRole('button', { name: 'Mover y elegir' }).click();
  await clic([2100, 1200]);
  console.log('ESCALERA:', (await p.textContent('.lateral')).replace(/\s+/g, ' ').slice(0, 160));
  await p.screenshot({ path: OUT + '/14-elementos.png' });
  await p.getByRole('tab', { name: /Maqueta 3D/ }).click();
  await p.waitForTimeout(1000);
  await p.screenshot({ path: OUT + '/15-3d.png' });
  await p.getByRole('button', { name: /Pasear/ }).click();
  await p.waitForTimeout(300);
  const av = p.getByRole('button', { name: 'Avanzar' });
  await av.hover(); await p.mouse.down(); await p.waitForTimeout(400); await p.mouse.up();
  await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + '/16-paseo.png' });
  console.log('ERRORES:', errores.length ? errores.join('\n') : 'ninguno');
  await b.close();
})();
