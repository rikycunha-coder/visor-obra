// Escalera: se traza libre (sin imán a esquinas) y luego se mueve, se alarga y se ensancha.
const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errores = [];
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('http://localhost:4173/');
  await p.getByText('Ver una obra de ejemplo ya trazada').click();
  await p.waitForTimeout(1500);
  const esc = () => p.evaluate(() => { const o = window.__obra?.(); return null; });
  const lz = await p.locator('.centro-lienzo .lienzo').boundingBox();
  const v = await p.evaluate(() => window.__vistaPlano.current);
  // punto en el plano -> pantalla
  const pant = (x, y) => [lz.x + x * v.s + v.x, lz.y + y * v.s + v.y];
  await p.locator('.herr', { hasText: 'Escalera' }).click();
  // muy cerca de la esquina interior del salón (antes se pegaba a ella)
  const [x0, y0] = await p.evaluate(() => [0, 0]);
  const A = [lz.x + 240, lz.y + 300], B = [lz.x + 247, lz.y + 420];
  await p.mouse.click(...A); await p.waitForTimeout(200);
  await p.mouse.click(...B); await p.waitForTimeout(400);
  const leer = () => p.evaluate(() => { const o = JSON.parse(localStorage.getItem('dbg') || 'null'); return o; });
  const el = async () => p.evaluate(() => {
    const v = window.__vistaPlano.current;
    return window.__ultimaEscalera ? null : v;
  });
  console.log('AVISO:', await p.locator('.aviso').textContent().catch(() => ''));
  await p.screenshot({ path: OUT + '/esc-1.png' });
  // elegir y arrastrar la esquina
  await p.locator('.herr', { hasText: 'Mover y elegir' }).click();
  const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
  await p.mouse.click(mx, my); await p.waitForTimeout(300);
  console.log('PANEL:', (await p.locator('.panel-lateral, .lateral, aside').first().textContent().catch(() => '')).slice(0, 160));
  await p.screenshot({ path: OUT + '/esc-2-elegida.png' });
  // mover entera
  await p.mouse.move(mx, my); await p.mouse.down(); await p.mouse.move(mx + 40, my, { steps: 5 }); await p.mouse.up();
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/esc-3-movida.png' });
  // esquina de abajo a la derecha: más ancha y más larga
  const lado = await p.evaluate(() => 0);
  const c = [mx + 40 + 21 * 1, B[1]];
  await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0] + 30, c[1] + 25, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(300);
  console.log('MEDIDAS:', await p.locator('text=/peldaños ·/').first().textContent());
  await p.screenshot({ path: OUT + '/esc-4-esquina.png' });
  // alargar por la punta de arriba
  await p.mouse.move(mx + 40, A[1]); await p.mouse.down(); await p.mouse.move(mx + 40, A[1] - 40, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(300);
  console.log('MEDIDAS2:', await p.locator('text=/peldaños ·/').first().textContent());
  console.log('ERRORES:', errores.length ? errores : 'ninguno');
  await b.close();
})();
