import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/barlow-semi-condensed/500.css';
import '@fontsource/barlow-semi-condensed/600.css';
import '@fontsource/barlow-semi-condensed/700.css';
import '@fontsource-variable/manrope';
import '@fontsource-variable/schibsted-grotesk';
import './estilos.css';
import './temas.css';

// estilo elegido en este dispositivo (se aplica antes de pintar para que no parpadee)
document.documentElement.dataset.tema = localStorage.getItem('visor-tema') || 'obra';

createRoot(document.getElementById('root')).render(<App />);

// Funcionamiento sin conexión: solo si la app está publicada en su propia web (no dentro de otra página)
if ('serviceWorker' in navigator && window.top === window.self && location.protocol === 'https:') {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {});
}
