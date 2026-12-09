// Importar un DWG/DXF: elegir capas y dibujo, comprobar muros propuestos y aceptarlos.
const { chromium } = require('playwright');
const ARCH = process.argv[2], OUT = process.argv[3] || '/tmp', DIB = Number(process.argv[4] || 1);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errores = [];
  p.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  await p.goto('http://localhost:4173/');
  await p.waitForTimeout(800);
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => document.querySelector('input[type=file][accept*=dwg]').click())]);
  await fc.setFiles(ARCH);
  await p.waitForSelector('.importar-cad', { timeout: 60000 });
  await p.waitForTimeout(800);
  console.log('CAPAS:', (await p.locator('.chip-capa.on').allTextContents()).join(' | '));
  console.log('DIBUJOS:', await p.locator('.dibujo-cad').count(), 'AVISO:', (await p.locator('.aviso-cad').count()) ? 'faltan referencias' : 'no');
  await p.screenshot({ path: OUT + '/dwg-1-ventana.png' });
  if (await p.locator('.dibujo-cad').count()) {
    await p.locator('.dibujo-cad').nth(DIB - 1).click();
    await p.waitForTimeout(1500);
    const d = await p.locator('.modal').count();
    if (d) { await p.click('.modal button.peligro, .modal button[type=submit]'); await p.waitForTimeout(1500); }
    console.log('AVISO:', await p.locator('.aviso').textContent().catch(() => ''));
    await p.screenshot({ path: OUT + '/dwg-2-propuesta.png' });
    await p.getByRole('button', { name: /^Aceptar \d+ muros/ }).click();
    await p.waitForTimeout(800);
    console.log('AVISO2:', await p.locator('.aviso').textContent().catch(() => ''));
    await p.screenshot({ path: OUT + '/dwg-3-aceptado.png' });
    await p.getByRole('tab', { name: /Maqueta 3D/ }).click();
    await p.waitForTimeout(2000);
    await p.screenshot({ path: OUT + '/dwg-4-3d.png' });
  }
  console.log('ERRORES:', errores.length ? errores : 'ninguno');
  await b.close();
})();
