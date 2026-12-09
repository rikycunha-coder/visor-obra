// Guardado en el propio dispositivo (IndexedDB) y exportar/importar la obra completa en un archivo.
const DB = 'visor-obra', STORE = 'obras', CLAVE = 'actual';

function abrir() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function guardarLocal(obra) {
  const db = await abrir();
  await new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(obra, CLAVE);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
  db.close();
}
export async function cargarLocal() {
  try {
    const db = await abrir();
    const v = await new Promise((res, rej) => {
      const r = db.transaction(STORE).objectStore(STORE).get(CLAVE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    db.close();
    return v || null;
  } catch {
    return null;
  }
}
// Pide al navegador que no borre los datos aunque falte espacio
export async function pedirPersistencia() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}

// --- Descargar un archivo. Si la app está dentro de claude.ai se usa su permiso de descargas. ---
let descargasClaude;
export async function descargar(nombre, blob) {
  if (window.claude?.use) {
    if (descargasClaude === undefined) {
      try { descargasClaude = await window.claude.use('downloads'); } catch { descargasClaude = null; }
    }
    if (descargasClaude) {
      await descargasClaude.save({ filename: nombre, data: blob });
      return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportarObra(obra) {
  const datos = { formato: 'visor-obra', version: 1, exportada: new Date().toISOString(), obra };
  const blob = new Blob([JSON.stringify(datos)], { type: 'application/json' });
  const limpio = obra.nombre.replace(/[^\wáéíóúñü -]/gi, '').trim().replace(/\s+/g, '_') || 'obra';
  const d = new Date();
  const f = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return descargar(`${limpio}_${f}.obra.json`, blob);
}

export async function leerArchivoObra(file) {
  const txt = await file.text();
  let datos;
  try { datos = JSON.parse(txt); } catch { throw new Error('El archivo no es una obra válida.'); }
  if (datos?.formato !== 'visor-obra' || !datos.obra?.plantas) throw new Error('El archivo no es una obra exportada desde este visor.');
  return datos.obra;
}
