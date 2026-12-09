const { chromium, devices } = require('playwright');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const shot = async (ctxOpts, nombre, pasos) => {
    const ctx = await b.newContext(ctxOpts);
    const p = await ctx.newPage();
    const err = [];
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto('http://localhost:4173/');
    await p.getByText('Ver una obra de ejemplo ya trazada').click();
    await p.waitForTimeout(1200);
    await p.locator('.aviso').click().catch(() => {});
    await pasos(p);
    await p.screenshot({ path: `${OUT}/${nombre}.png` });
    if (err.length) console.log(nombre, 'ERRORES', err);
    await ctx.close();
  };
  const tablet = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
  await shot(tablet, 'ej-3d', async (p) => {
    await p.getByRole('tab', { name: /Maqueta 3D/ }).click(); await p.waitForTimeout(800);
    await p.locator('.interruptor', { hasText: 'Falsos techos' }).click(); await p.waitForTimeout(1000);
  });
  await shot(tablet, 'ej-materiales', async (p) => {
    await p.getByRole('tab', { name: /Maqueta 3D/ }).click(); await p.waitForTimeout(800);
    await p.getByRole('tab', { name: 'Materiales' }).click(); await p.waitForTimeout(800);
  });
  await shot(tablet, 'ej-corte-ral', async (p) => {
    await p.getByRole('tab', { name: /Maqueta 3D/ }).click(); await p.waitForTimeout(800);
    await p.getByRole('button', { name: 'Cortar a 1,20 m' }).click();
    await p.getByRole('button', { name: 'Planta', exact: true }).click(); await p.waitForTimeout(300);
    const l = await p.locator('.centro-lienzo').boundingBox();
    await p.getByRole('tab', { name: 'RAL', exact: true }).click(); await p.waitForTimeout(300);
    await p.mouse.click(l.x + l.width * 0.35, l.y + l.height * 0.4); await p.waitForTimeout(300);
    await p.getByRole('tab', { name: 'Superficie' }).click(); await p.waitForTimeout(800);
  });
  await shot(tablet, 'ej-plano', async (p) => { await p.getByRole('button', { name: 'Mover y elegir' }).click(); });
  await shot({ ...devices['Pixel 7'] }, 'ej-movil', async (p) => { await p.getByRole('tab', { name: /Maqueta 3D/ }).click(); await p.waitForTimeout(1500); });
  await b.close();
})();
