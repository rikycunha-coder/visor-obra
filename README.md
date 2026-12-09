# Visor de obra · Fase 1

Aplicación web (PWA) para convertir el plano de una planta en una maqueta 3D por capas, con colores RAL
y materiales de la obra, pensada para la visita semanal con la Dirección Facultativa.

## Arrancar en tres pasos

1. Instala Node.js 20 o superior (https://nodejs.org).
2. En esta carpeta: `npm install`
3. `npm run dev` y abre en la tablet o el PC la dirección que aparece (por ejemplo `http://192.168.1.20:5173`).

Para publicarla en una web: `npm run build` y sube la carpeta `dist/` a cualquier alojamiento estático con HTTPS
(GitHub Pages, Netlify, Cloudflare Pages). Con HTTPS se puede instalar como app y funciona sin conexión.

## Qué hace la Fase 1

- Subir el plano en PDF o imagen (DWG/IFC: sacar PDF desde AutoCAD). Calibrar la escala con dos puntos.
- Trazar muros (cerramiento, tabique, estructural), huecos (ventana, puerta), zonas (pavimento, falso techo) y forjados.
  Imán a extremos y ángulos rectos, lupa bajo el dedo. Al acometer un muro en T, el muro se parte.
- Detección automática de muros rellenos, puertas y ventanas como propuesta revisable.
- Maqueta 3D: capas por capítulo y fase, aislar, corte por altura, vista explosionada.
- Carta RAL Classic (215 colores) con buscador y favoritos, y aviso de color orientativo.
- Biblioteca de materiales con despiece a escala (pieza, junta, aparejo) y foto de textura comprimida.
  Importación de partidas desde el presupuesto (.bc3 FIEBDC-3 o Excel/CSV).
- Aplicar color o material tocando o arrastrando sobre la maqueta. Mediciones en m² por acabado.
- Guardado automático en el dispositivo (IndexedDB). Exportar/importar la obra completa en un archivo `.obra.json`.

## Fuentes

- Valores RAL: `src/ral.js` (sRGB de la lista pública de colores RAL, vía paquete npm `ral-colors` 1.0.1, MIT).
- Plano y obra de ejemplo: `public/ejemplo.pdf`, `public/ejemplo.obra.json` (generados con `scripts/`).

## Pruebas

`npm run build && npx vite preview --port 4173` y en otra terminal `node pruebas/e2e.cjs /tmp`.
