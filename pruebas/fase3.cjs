// Fase 3: opciones A/B, modo visita con decisiones, capturas, acta PDF, ficha PDF y Excel.
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2] || '/tmp';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  const bajar = async (accion, nombre) => {
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), accion()]);
    await d.saveAs(OUT + '/' + nombre); console.log('DESCARGA:', d.suggestedFilename(), fs.statSync(OUT + '/' + nombre).size, 'bytes');
  };
  await p.goto('http://localhost:4173/');
  await p.getByText('Ver una obra de ejemplo ya trazada').click();
  await p.waitForTimeout(1500);
  await p.getByRole('tab', { name: /Maqueta 3D/ }).click();
  await p.waitForTimeout(1200);
  const lz = await p.locator('.centro-lienzo .lienzo').boundingBox();
  const cx = lz.x + lz.width / 2, cy = lz.y + lz.height / 2;
  const suelo = [cx + 50, cy + 140], muro = [cx - 120, cy + 120];
  // Opción A = acabado actual del suelo; opción B = un RAL
  await p.mouse.click(...suelo); await p.waitForTimeout(400);
  await p.locator('.fila-opcion button', { hasText: 'Usar el acabado actual' }).first().click();
  await p.getByRole('tab', { name: 'RAL', exact: true }).click();
  await p.locator('.muestra-ral', { hasText: 'RAL 7035' }).first().click();
  await p.mouse.click(...suelo); await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'Terminar' }).click();
  await p.mouse.click(...suelo); await p.waitForTimeout(400);
  await p.locator('.fila-opcion button', { hasText: 'Usar el acabado actual' }).first().click();
  await p.waitForTimeout(200);
  console.log('OPCIONES:', (await p.textContent('.opciones-ab')).replace(/\s+/g, ' ').slice(0, 120));
  await p.screenshot({ path: OUT + '/40-opciones.png' });
  // Visita
  await p.getByRole('button', { name: 'Visita D.F.' }).click();
  await p.waitForSelector('.modal');
  await p.locator('.modal input').nth(1).fill('Arq. Puig, Aparejadora Vidal, Ricardo');
  await p.click('.modal button[type=submit]');
  await p.waitForTimeout(800);
  await p.mouse.click(...suelo); await p.waitForTimeout(400);
  await p.locator('.segmentos.ab button', { hasText: 'Opción A' }).click();
  await p.waitForTimeout(400);
  await p.locator('.quien .chip', { hasText: 'Arq. Puig' }).click();
  await p.fill('.nota-visita', 'Tarima en todo el dormitorio');
  await p.screenshot({ path: OUT + '/41-visita.png' });
  await p.getByRole('button', { name: '✔ Aprobado' }).click();
  await p.mouse.click(600, 470); await p.waitForTimeout(400);
  await p.fill('.nota-visita', 'Probar un blanco más cálido');
  await p.getByRole('button', { name: '✖ A cambiar' }).click();
  await p.getByRole('button', { name: 'Captura para el acta' }).click();
  await p.waitForTimeout(600);
  await p.screenshot({ path: OUT + '/42-visita-decidida.png' });
  console.log('BARRA:', (await p.textContent('.barra-visita')).replace(/\s+/g, ' '));
  await p.getByRole('button', { name: 'Terminar visita' }).click();
  await p.waitForSelector('.modal');
  await bajar(() => p.click('.modal button[type=submit]'), 'acta.pdf');
  // Salidas desde el menú
  const menu = async () => { await p.getByRole('button', { name: 'Menú de la obra' }).click(); await p.waitForTimeout(200); };
  await menu(); await bajar(() => p.getByRole('button', { name: 'Ficha PDF de acabados aprobados' }).click(), 'ficha-aprobados.pdf');
  await menu(); await bajar(() => p.getByRole('button', { name: 'Ficha PDF de todo lo propuesto' }).click(), 'ficha-todo.pdf');
  await menu(); await bajar(() => p.getByRole('button', { name: 'Cantidades por material en Excel' }).click(), 'cantidades.xlsx');
  console.log('ERRORES:', errores.length ? errores.join('\n') : 'ninguno');
  await b.close();
})();
