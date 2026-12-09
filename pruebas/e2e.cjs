// Prueba de punta a punta con el plano de ejemplo: calibrar, detectar, zonas, materiales, 3D, exportar.
const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, acceptDownloads: true });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  await p.goto('http://localhost:4173/');
  await p.getByText('Probar con un plano de ejemplo').click();
  await p.waitForSelector('.herr.on >> text=Calibrar', { timeout: 20000 });
  await p.waitForTimeout(600);
  // px de imagen por mm de papel (A3 de 420 mm renderizado a 4000 px)
  const pxmm = 4000 / 420;
  const img = (xm, ym) => [(80 + xm * 20) * pxmm, (60 + ym * 20) * pxmm]; // metros de obra -> px de plano
  const pant = async (pt) => p.evaluate(([x, y]) => { const v = window.__vistaPlano.current; const r = document.querySelector('.lienzo').getBoundingClientRect(); return [r.left + x * v.s + v.x, r.top + y * v.s + v.y]; }, pt);
  const clic = async (pt) => { const [x, y] = await pant(pt); await p.mouse.click(x, y); await p.waitForTimeout(80); };
  await p.screenshot({ path: OUT + '/01-plano.png' });
  // Calibrar sobre la cota de 10,00 m
  await clic(img(0, -1)); await clic(img(10, -1));
  await p.waitForSelector('.modal');
  await p.fill('.modal input', '10');
  await p.click('.modal button[type=submit]');
  await p.waitForTimeout(300);
  // Detectar muros
  await p.getByText('Detectar muros').click();
  await p.waitForSelector('text=Muros detectados', { timeout: 20000 });
  await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + '/02-deteccion.png' });
  const prop = await p.textContent('.lateral');
  console.log('PROPUESTA:', prop.slice(0, 120));
  await p.getByRole('button', { name: /Aceptar \d+ muros/ }).click();
  await p.waitForTimeout(300);
  // Zonas (pavimento) de los cuatro recintos, por el interior de los muros
  await p.getByRole('button', { name: 'Zona', exact: true }).click();
  const recintos = [[[0.3, 0.3], [4.95, 0.3], [4.95, 4.45], [0.3, 4.45]], [[5.05, 0.3], [9.7, 0.3], [9.7, 4.45], [5.05, 4.45]], [[0.3, 4.55], [3.45, 4.55], [3.45, 7.7], [0.3, 7.7]], [[3.55, 4.55], [9.7, 4.55], [9.7, 7.7], [3.55, 7.7]]];
  for (const r of recintos) { for (const q of r) await clic(img(...q)); await clic(img(...r[0])); }
  await p.waitForTimeout(200);
  // Un falso techo en el baño
  await p.locator('.opcion', { hasText: 'Falso techo' }).click();
  for (const q of recintos[2]) await clic(img(...q));
  await p.getByRole('button', { name: 'Cerrar contorno' }).click();
  // Forjado bajo toda la vivienda
  await p.getByRole('button', { name: 'Forjado', exact: true }).click();
  for (const q of [[0, 0], [10, 0], [10, 8], [0, 8]]) await clic(img(...q));
  await p.getByRole('button', { name: 'Cerrar contorno' }).click();
  // Seleccionar un muro para ver propiedades
  await p.getByRole('button', { name: 'Mover y elegir' }).click();
  await clic(img(4.0, 0.15));
  await p.waitForTimeout(200);
  await p.screenshot({ path: OUT + '/03-trazado.png' });
  const props = await p.textContent('.lateral');
  console.log('PROPIEDADES:', props.replace(/\s+/g, ' ').slice(0, 200));
  // Pasar a 3D
  await p.getByRole('tab', { name: /Maqueta 3D/ }).click();
  await p.waitForTimeout(800);
  await p.screenshot({ path: OUT + '/04-3d.png' });
  // Crear un material
  await p.getByRole('tab', { name: 'Materiales' }).click();
  await p.getByRole('button', { name: 'Nuevo material' }).click();
  await p.fill('.modal input >> nth=0', 'Porcelánico gris 60×60');
  await p.getByRole('button', { name: 'Guardar' }).click();
  // Importar presupuesto BC3 de prueba
  await p.getByRole('button', { name: 'Importar del presupuesto' }).click();
  await p.setInputFiles('.modal input[type=file]', __dirname + '/presupuesto-prueba.bc3');
  await p.waitForTimeout(300);
  console.log('IMPORT:', (await p.textContent('.modal')).replace(/\s+/g, ' ').slice(0, 260));
  await p.screenshot({ path: OUT + '/05-importar.png' });
  await p.getByRole('button', { name: /Importar \d+ materiales/ }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/06-materiales.png' });
  // Arrastrar el primer material sobre el suelo (centro de la vista)
  const lienzo = await p.locator('.centro-lienzo').boundingBox();
  const tarjeta = await p.locator('.tarjeta-mat').nth(1).boundingBox();
  await p.mouse.move(tarjeta.x + 40, tarjeta.y + 30);
  await p.mouse.down();
  for (let i = 1; i <= 15; i++) await p.mouse.move(tarjeta.x + 40 - (tarjeta.x + 40 - (lienzo.x + lienzo.width * 0.45)) * i / 15, tarjeta.y + 30 + ((lienzo.y + lienzo.height * 0.5) - (tarjeta.y + 30)) * i / 15);
  await p.mouse.up();
  await p.waitForTimeout(500);
  console.log('AVISO tras arrastrar:', await p.locator('.aviso').textContent().catch(() => '-'));
  // Pincel RAL: elegir 7016 y tocar varias superficies
  await p.getByRole('tab', { name: 'RAL', exact: true }).click();
  await p.fill('.buscador', '7016');
  await p.locator('.muestra-ral').first().click();
  for (const [fx, fy] of [[0.3, 0.3], [0.62, 0.32], [0.75, 0.45], [0.2, 0.55]]) { await p.mouse.click(lienzo.x + lienzo.width * fx, lienzo.y + lienzo.height * fy); await p.waitForTimeout(150); }
  await p.getByRole('button', { name: 'Terminar' }).click();
  await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + '/07-acabados.png' });
  // Superficie
  await p.mouse.click(lienzo.x + lienzo.width * 0.45, lienzo.y + lienzo.height * 0.5);
  await p.waitForTimeout(300);
  console.log('SUPERFICIE:', (await p.textContent('.lateral')).replace(/\s+/g, ' ').slice(0, 400));
  await p.screenshot({ path: OUT + '/08-superficie.png' });
  // Capas: corte + explosionada
  await p.getByRole('tab', { name: 'Capas' }).click();
  await p.getByRole('button', { name: 'Cortar a 1,20 m' }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/09-corte.png' });
  await p.getByRole('button', { name: 'Quitar corte' }).click();
  await p.getByRole('button', { name: 'Vista explosionada' }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/10-explosionada.png' });
  await p.getByRole('button', { name: 'Vista explosionada' }).click();
  // Exportar
  await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Menú de la obra' }).click();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exportar obra completa' }).click()]);
  await dl.saveAs(OUT + '/obra-exportada.obra.json');
  console.log('EXPORTADO:', dl.suggestedFilename());
  // Recargar: debe seguir guardado
  await p.reload();
  await p.waitForTimeout(1200);
  console.log('TRAS RECARGAR:', (await p.textContent('.barra')).replace(/\s+/g, ' '));
  console.log('ERRORES:', errores.length ? errores.join('\n') : 'ninguno');
  await b.close();
})().catch((e) => { console.error('FALLO', e); process.exit(1); });
