// Fase 2: foto fijada a la maqueta, comparación (calco, deslizador, lado a lado), estados con fecha,
// línea de tiempo y textura sacada de una foto. Uso: node pruebas/fase2.cjs carpeta-capturas
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const OUT = process.argv[2] || '/tmp';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errores = [];
  p.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  await p.goto('http://localhost:4173/');
  await p.getByText('Ver una obra de ejemplo ya trazada').click();
  await p.waitForTimeout(1500);
  await p.getByRole('tab', { name: /Maqueta 3D/ }).click();
  await p.waitForTimeout(1200);
  const lz = await p.locator('.centro-lienzo .lienzo').boundingBox();
  const cx = lz.x + lz.width / 2, cy = lz.y + lz.height / 2;
  const girar = async () => { await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx - 160, cy + 40, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(600); };
  // "Foto de obra": la maqueta desde un punto de vista, retocada para que parezca otra imagen
  await girar();
  await p.screenshot({ path: OUT + '/foto-base.png', clip: lz });
  execFileSync('python3', ['-c', `
from PIL import Image, ImageEnhance, ImageFilter
im = Image.open('${OUT}/foto-base.png').convert('RGB')
im = ImageEnhance.Color(im).enhance(0.5); im = ImageEnhance.Contrast(im).enhance(1.3)
r, g, b = im.split(); im = Image.merge('RGB', (r.point(lambda v: min(255, v + 18)), g, b.point(lambda v: max(0, v - 12))))
im.filter(ImageFilter.GaussianBlur(0.8)).save('${OUT}/foto-obra.jpg', quality=85)`]);
  // volver a la vista general
  await p.getByRole('button', { name: '3D', exact: true }).click();
  await p.waitForTimeout(500);
  await p.getByRole('tab', { name: 'Fotos' }).click();
  await p.setInputFiles('.lateral input[type=file]', OUT + '/foto-obra.jpg');
  await p.waitForSelector('text=Fijar aquí', { timeout: 20000 });
  await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + '/30-anclar-antes.png' });
  await girar(); // ponemos la maqueta como la foto
  await p.screenshot({ path: OUT + '/31-anclar-calco.png' });
  await p.getByRole('button', { name: 'Fijar aquí' }).click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: OUT + '/32-deslizador.png' });
  await p.getByRole('button', { name: 'Lado a lado' }).click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: OUT + '/33-lado.png' });
  // Textura sacada de la foto
  await p.getByRole('button', { name: 'Sacar textura' }).click();
  const rc = await p.locator('.recorte').boundingBox();
  await p.mouse.move(rc.x + rc.width * 0.42, rc.y + rc.height * 0.62); await p.mouse.down();
  await p.mouse.move(rc.x + rc.width * 0.55, rc.y + rc.height * 0.75, { steps: 6 }); await p.mouse.up();
  await p.screenshot({ path: OUT + '/34-recorte.png' });
  await p.getByRole('button', { name: 'Usar este trozo' }).click();
  await p.waitForSelector('text=Nuevo material', { timeout: 10000 });
  await p.getByRole('button', { name: /^Guardar/ }).click();
  await p.waitForTimeout(300);
  await p.waitForTimeout(300);
  await p.locator('.barra-comparar button', { hasText: 'Cerrar' }).click();
  await p.waitForTimeout(300);
  // Estados con fecha en dos superficies
  await p.getByRole('button', { name: '3D', exact: true }).click();
  await p.waitForTimeout(600);
  const estados = async (x, y, lista) => {
    await p.mouse.click(x, y); await p.waitForTimeout(400);
    for (const [fecha, est] of lista) {
      await p.locator('.estados input[type=date]').first().fill(fecha);
      await p.locator('.btn-estado', { hasText: est }).first().click();
      await p.waitForTimeout(150);
    }
  };
  await estados(cx - 120, cy + 120, [['2026-10-15', 'Previsto'], ['2026-11-02', 'Aprobado'], ['2026-11-20', 'En ejecución'], ['2026-12-05', 'Terminado']]);
  console.log('SUPERFICIE 1:', (await p.textContent('.estados')).replace(/\s+/g, ' ').slice(0, 140));
  await p.screenshot({ path: OUT + '/35-estados.png' });
  await estados(cx + 50, cy + 140, [['2026-10-15', 'Previsto'], ['2026-11-10', 'Propuesto'], ['2026-11-25', 'Pedido']]);
  // Línea de tiempo
  await p.getByRole('button', { name: 'Línea de tiempo' }).click();
  await p.waitForTimeout(400);
  const fecha = async () => (await p.textContent('.fecha-tiempo')).trim();
  await p.getByRole('button', { name: 'Fecha anterior con cambios' }).click();
  await p.getByRole('button', { name: 'Fecha anterior con cambios' }).click();
  await p.waitForTimeout(600);
  console.log('FECHA obra:', await fecha());
  await p.screenshot({ path: OUT + '/36-tiempo-obra.png' });
  await p.getByRole('button', { name: 'Colores de estado' }).click();
  await p.waitForTimeout(600);
  await p.screenshot({ path: OUT + '/37-tiempo-estados.png' });
  for (let i = 0; i < 6; i++) await p.getByRole('button', { name: 'Fecha anterior con cambios' }).click();
  await p.waitForTimeout(600);
  console.log('FECHA inicio:', await fecha());
  await p.screenshot({ path: OUT + '/38-tiempo-inicio.png' });
  const mats = await p.evaluate(() => document.querySelectorAll('.lista-mat > *').length);
  console.log('ERRORES:', errores.length ? errores.join('\n') : 'ninguno');
  await b.close();
})();
