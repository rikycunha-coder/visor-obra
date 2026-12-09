import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './estilos.css';

createRoot(document.getElementById('root')).render(<App />);

// Funcionamiento sin conexión: solo si la app está publicada en su propia web (no dentro de otra página)
if ('serviceWorker' in navigator && window.top === window.self && location.protocol === 'https:') {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {});
}
