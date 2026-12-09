import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base './' para que funcione en cualquier carpeta o dominio (GitHub Pages, Netlify, etc.)
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // lo registramos a mano en main.jsx (y solo si el navegador lo permite)
      workbox: { maximumFileSizeToCacheInBytes: 8 * 1024 * 1024, globPatterns: ['**/*.{js,css,html,svg,png,mjs,woff2}'] },
      manifest: {
        name: 'Visor de obra',
        short_name: 'Obra 3D',
        description: 'Maqueta 3D de obra con materiales y colores RAL para la visita con la D.F.',
        lang: 'es',
        theme_color: '#111111',
        background_color: '#f4f1ea',
        display: 'standalone',
        orientation: 'any',
        icons: [{ src: 'icono.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]
      }
    })
  ],
  build: { chunkSizeWarningLimit: 3000 }
});
