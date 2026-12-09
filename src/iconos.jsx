// Iconos sencillos de trazo grueso, legibles con sol y a distancia.
const P = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  plano: 'M4 5h16v14H4zM4 12h8v7M12 5v4',
  cubo: 'M12 3 20 7.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12 4 7.5',
  deshacer: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  mover: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
  calibrar: 'M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
  muro: 'M3 6h18v12H3zM3 12h18M9 6v6M15 12v6',
  hueco: 'M4 3h16v18H4zM8 7h8v8H8zM12 7v8M8 11h8',
  zona: 'M4 5 19 4l1 15-14 1zM8 9h4M8 13h8',
  forjado: 'M2 9h20v5H2zM5 14v6M19 14v6',
  detectar: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10M12 7v10',
  subir: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  pilar: 'M8 3h8v18H8zM8 7h8M8 17h8',
  barandilla: 'M3 8h18M5 8v12M12 8v12M19 8v12M3 20h18',
  escalera: 'M3 21h5v-4h4v-4h4V9h5'
};
export function Icono({ n }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[n] || ''} />
    </svg>
  );
}
