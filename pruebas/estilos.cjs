const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp';
(async () => {
  const b = await chromium.launch();
  const errores = [];
  for (const tema of ['obra', 'hormigon', 'cianotipo', 'estudio', 'pizarra']) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(tema + ' ' + e.message));
    await p.goto('http://localhost:4173/');
    await p.evaluate((t) => localStorage.setItem('visor-tema', t), tema);
    await p.reload();
    await p.getByText('Ver una obra de ejemplo ya trazada').click();
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `${OUT}/${tema}-1-plano.png` });
    await p.getByRole('tab', { name: /Maqueta 3D/ }).click();
    await p.waitForTimeout(1500);
    const lz = await p.locator('.centro-lienzo .lienzo').boundingBox();
    await p.mouse.click(lz.x + lz.width / 2 + 50, lz.y + lz.height / 2 + 140); await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/${tema}-2-maqueta.png` });
    await p.getByRole('button', { name: 'Menú de la obra' }).click(); await p.waitForTimeout(300);
    await p.locator('.menu-caja h3', { hasText: 'Estilo de la app' }).scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${OUT}/${tema}-3-menu.png` });
    await p.keyboard.press('Escape'); await p.mouse.click(5, 795); await p.waitForTimeout(200);
    if (await p.locator('.menu').count()) await p.locator('.menu').click({ position: { x: 5, y: 790 } });
    await p.getByRole('button', { name: 'Visita D.F.' }).click();
    await p.waitForSelector('.modal');
    await p.locator('.modal input').nth(1).fill('Arq. Puig, Ricardo');
    await p.click('.modal button[type=submit]'); await p.waitForTimeout(800);
    await p.mouse.click(lz.x + lz.width / 2 + 50, lz.y + lz.height / 2 + 140); await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/${tema}-4-visita.png` });
    await ctx.close();
  }
  console.log('ERRORES:', errores.length ? errores : 'ninguno');
  await b.close();
})();
