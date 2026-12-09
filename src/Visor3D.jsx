// Maqueta 3D (Three.js). Se reconstruye a partir de lo trazado; cada cara es una "superficie"
// que se puede tocar para seleccionarla o para aplicarle un color RAL o un material.
import { useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { dist } from './util.js';
import { huecosDe } from './modelo.js';
import { texturaMaterial } from './texturas.js';
import { RAL } from './ral.js';

const RAL_HEX = Object.fromEntries(RAL.map(([c, , h]) => [c, h]));
const BASE = { cerramientos: '#c9c3b8', tabiqueria: '#dcd8d0', estructura: '#a9a49b', forjado: '#9d9a94', pavimento: '#ddd6c8', falso_techo: '#f3f1ec', marco: '#6b6f73' };
// Altura extra de cada grupo en la vista explosionada (m)
const NIVEL = { forjado: 0, pavimento: 1, muro: 2, falso_techo: 3.2 };

export function visible(el, capas) {
  if (capas.capitulos[el.capitulo] === false) return false;
  if (capas.fases[el.fase] === false) return false;
  if (capas.aislar && el.capitulo !== capas.aislar) return false;
  return true;
}

const Visor3D = forwardRef(function Visor3D({ obra, planta, capas, seleccion, onTocar }, ref) {
  const caja = useRef(null);
  const t = useRef(null); // { renderer, scene, camera, controls, modelo, plano, render }

  // ---------- Montaje (una vez) ----------
  useEffect(() => {
    const c = caja.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.localClippingEnabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    c.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e9e6df');
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
    camera.position.set(12, 14, 16);
    scene.add(new THREE.HemisphereLight('#ffffff', '#8a8378', 1.6));
    const sol = new THREE.DirectionalLight('#fff6e8', 1.8);
    sol.position.set(8, 20, 6);
    scene.add(sol);
    const rejilla = new THREE.GridHelper(200, 200, '#bdb7ab', '#d3cec4');
    rejilla.position.y = -0.35;
    scene.add(rejilla);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    const modelo = new THREE.Group();
    scene.add(modelo);
    const plano = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
    let pend = false;
    const render = () => {
      if (pend) return;
      pend = true;
      requestAnimationFrame(() => { pend = false; if (controls.update()) render(); renderer.render(scene, camera); });
    };
    controls.addEventListener('change', render);
    const ajustar = () => {
      const w = c.clientWidth, h = c.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      render();
    };
    const ro = new ResizeObserver(ajustar);
    ro.observe(c);
    t.current = { renderer, scene, camera, controls, modelo, plano, render, encuadrado: false };
    ajustar();
    return () => { ro.disconnect(); controls.dispose(); renderer.dispose(); c.removeChild(renderer.domElement); };
  }, []);

  // ---------- Construir la maqueta ----------
  useEffect(() => {
    const T = t.current;
    const { modelo, render } = T;
    for (const ch of [...modelo.children]) { modelo.remove(ch); ch.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); }
    const esc = planta.escala;
    if (!esc) { render(); return; }
    const corte = capas.corte;
    T.plano.constant = corte == null ? 1000 : planta.cota + corte;
    const clip = [T.plano];
    const mats = new Map(obra.materiales.map((m) => [m.id, m]));
    const selId = seleccion?.elId ? `${seleccion.elId}:${seleccion.cara || ''}` : null;

    const material = (acabado, base, surfId, doble = false) => {
      const p = { roughness: 0.85, metalness: 0, clippingPlanes: clip, side: doble ? THREE.DoubleSide : THREE.FrontSide, color: base };
      if (acabado?.tipo === 'ral' && RAL_HEX[acabado.ral]) p.color = RAL_HEX[acabado.ral];
      if (acabado?.tipo === 'material' && mats.get(acabado.id)) {
        p.map = texturaMaterial(mats.get(acabado.id), render);
        p.color = '#ffffff';
      }
      return new THREE.MeshStandardMaterial(p);
    };
    const esSel = (surfId) => surfId && (selId === surfId || (seleccion?.elId && !seleccion.cara && surfId.startsWith(seleccion.elId + ':')));
    // Selección: rayado fino de cinta de obra + contorno, para no alterar el color que se está enseñando
    const marcar = (mesh) => {
      const ov = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ map: rayado(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide, clippingPlanes: clip }));
      ov.raycast = () => {};
      const borde = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: '#ff2d55', depthTest: false, clippingPlanes: clip }));
      borde.renderOrder = 10; borde.raycast = () => {};
      mesh.add(ov, borde);
    };
    const P = (p) => [p[0] * esc, p[1] * esc];
    const desplazar = (tipo) => (capas.explosion ? NIVEL[tipo] * 1.0 : 0);

    // Forjados
    for (const e of planta.elementos.filter((x) => x.tipo === 'forjado' && visible(x, capas))) {
      const sh = new THREE.Shape(e.puntos.map((p) => new THREE.Vector2(...P(p))));
      const geo = new THREE.ExtrudeGeometry(sh, { depth: e.canto, bevelEnabled: false });
      escalarUV(geo);
      const mesh = new THREE.Mesh(geo, material(e.caras.sup, BASE.forjado, `${e.id}:sup`));
      mesh.rotation.x = Math.PI / 2;
      mesh.position.y = planta.cota + desplazar('forjado');
      mesh.userData.surf = { elId: e.id, cara: 'sup' };
      if (esSel(`${e.id}:sup`)) marcar(mesh);
      modelo.add(mesh);
    }
    // Zonas (pavimentos y falsos techos)
    for (const e of planta.elementos.filter((x) => x.tipo === 'zona' && visible(x, capas))) {
      const sh = new THREE.Shape(e.puntos.map((p) => new THREE.Vector2(...P(p))));
      const geo = new THREE.ShapeGeometry(sh);
      const mesh = new THREE.Mesh(geo, material(e.caras.sup, BASE[e.tipoZona] || BASE.pavimento, `${e.id}:sup`, true));
      mesh.rotation.x = Math.PI / 2;
      const ft = e.tipoZona === 'falso_techo';
      mesh.position.y = planta.cota + (ft ? e.cota : 0.015) + desplazar(ft ? 'falso_techo' : 'pavimento');
      mesh.userData.surf = { elId: e.id, cara: 'sup' };
      if (esSel(`${e.id}:sup`)) marcar(mesh);
      modelo.add(mesh);
    }
    // Muros con sus huecos
    const verCarp = capas.capitulos.carpinteria !== false && (!capas.aislar || capas.aislar === 'carpinteria');
    for (const e of planta.elementos.filter((x) => x.tipo === 'muro')) {
      const verMuro = visible(e, capas);
      const huecos = huecosDe(planta, e.id).filter((h) => capas.fases[h.fase] !== false);
      if (!verMuro && !(verCarp && huecos.length)) continue;
      const a = P(e.a), b = P(e.b);
      const L = dist(a, b);
      if (L < 0.01) continue;
      const g = new THREE.Group();
      g.position.set(a[0], planta.cota + desplazar('muro'), a[1]);
      g.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      modelo.add(g);
      const hs = huecosDe(planta, e.id).map((h) => {
        const ancho = Math.min(h.ancho, L), t0 = Math.max(0, Math.min(L - ancho, h.t0));
        const alto = Math.min(h.alto, e.altura - h.alfeizar);
        return { h, x0: t0, x1: t0 + ancho, y0: h.alfeizar, y1: h.alfeizar + alto };
      }).filter((k) => k.y1 > k.y0 + 0.01);
      if (verMuro) {
        const forma = (espejo) => {
          const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(L, 0), new THREE.Vector2(L, e.altura), new THREE.Vector2(0, e.altura)]);
          for (const k of hs) {
            const x0 = espejo ? L - k.x1 : k.x0, x1 = espejo ? L - k.x0 : k.x1;
            s.holes.push(new THREE.Path([new THREE.Vector2(x0, k.y0), new THREE.Vector2(x0, k.y1), new THREE.Vector2(x1, k.y1), new THREE.Vector2(x1, k.y0)]));
          }
          return s;
        };
        const cuerpo = new THREE.Mesh(new THREE.ExtrudeGeometry(forma(false), { depth: e.espesor, bevelEnabled: false }), material(null, BASE[e.capitulo] || BASE.tabiqueria));
        cuerpo.position.z = -e.espesor / 2;
        cuerpo.userData.surf = { elId: e.id, cara: 'A' };
        g.add(cuerpo);
        const caraA = new THREE.Mesh(new THREE.ShapeGeometry(forma(false)), material(e.caras.A, BASE[e.capitulo] || BASE.tabiqueria, `${e.id}:A`));
        caraA.position.z = e.espesor / 2 + 0.003;
        caraA.userData.surf = { elId: e.id, cara: 'A' };
        const caraB = new THREE.Mesh(new THREE.ShapeGeometry(forma(true)), material(e.caras.B, BASE[e.capitulo] || BASE.tabiqueria, `${e.id}:B`));
        caraB.rotation.y = Math.PI;
        caraB.position.set(L, 0, -e.espesor / 2 - 0.003);
        caraB.userData.surf = { elId: e.id, cara: 'B' };
        if (esSel(`${e.id}:A`)) marcar(caraA);
        if (esSel(`${e.id}:B`)) marcar(caraB);
        g.add(caraA, caraB);
      }
      // Carpintería: marco perimetral + vidrio u hoja
      if (verCarp) for (const k of hs) {
        if (!visible(k.h, { ...capas, aislar: null })) continue;
        const surf = { elId: k.h.id, cara: 'marco' };
        const mm = material(k.h.caras.marco, BASE.marco, `${k.h.id}:marco`);
        const pr = 0.06, prof = Math.min(0.08, e.espesor * 0.8);
        const w = k.x1 - k.x0, h = k.y1 - k.y0, cx = (k.x0 + k.x1) / 2, cy = (k.y0 + k.y1) / 2;
        const barras = [[w, pr, cx, k.y1 - pr / 2], [pr, h, k.x0 + pr / 2, cy], [pr, h, k.x1 - pr / 2, cy]];
        if (k.h.clase !== 'puerta') barras.push([w, pr, cx, k.y0 + pr / 2]);
        for (const [bw, bh, x, y] of barras) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, prof), mm);
          m.position.set(x, y, 0); m.userData.surf = surf; g.add(m);
          if (esSel(`${k.h.id}:marco`)) marcar(m);
        }
        if (k.h.clase === 'puerta') {
          const hoja = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * pr, h - pr, 0.04), mm);
          hoja.position.set(cx, k.y0 + (h - pr) / 2, 0); hoja.userData.surf = surf; g.add(hoja);
        } else {
          const vidrio = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * pr, h - 2 * pr), new THREE.MeshStandardMaterial({ color: '#9fc3d9', transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide, clippingPlanes: clip }));
          vidrio.position.set(cx, cy, 0); vidrio.userData.surf = surf; g.add(vidrio);
        }
      }
    }
    // Encuadrar la primera vez que hay geometría
    if (!T.encuadrado && modelo.children.length) { encuadrar(); T.encuadrado = true; }
    render();
  }, [obra.materiales, planta, capas, seleccion]);

  function encuadrar(cenital = false) {
    const T = t.current;
    const box = new THREE.Box3().setFromObject(T.modelo);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.z, 4);
    T.controls.target.copy(c);
    if (cenital) T.camera.position.set(c.x, c.y + r * 1.25, c.z + 0.01);
    else T.camera.position.set(c.x + r * 0.7, c.y + r * 0.95, c.z + r * 1.1);
    T.controls.update();
    T.render();
  }

  // ---------- Tocar / soltar sobre la maqueta ----------
  const ray = new THREE.Raycaster();
  function superficieEn(clientX, clientY) {
    const T = t.current;
    const r = T.renderer.domElement.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(v, T.camera);
    const hits = ray.intersectObjects(T.modelo.children, true).filter((h) => h.point.y <= T.plano.constant + 1e-3 && h.object.userData.surf);
    return hits[0]?.object.userData.surf || null;
  }
  useImperativeHandle(ref, () => ({
    superficieEn,
    encuadrar,
    captura: () => { const T = t.current; T.renderer.render(T.scene, T.camera); return T.renderer.domElement.toDataURL('image/jpeg', 0.9); }
  }));

  const toque = useRef(null);
  return (
    <div className="lienzo" ref={caja}
      onPointerDown={(e) => { toque.current = [e.clientX, e.clientY]; }}
      onPointerUp={(e) => {
        const p = toque.current; toque.current = null;
        if (!p || Math.hypot(e.clientX - p[0], e.clientY - p[1]) > 8) return;
        onTocar(superficieEn(e.clientX, e.clientY));
      }}>
      <div className="zoom-btns">
        <button className="btn-redondo txt" onClick={() => encuadrar(false)}>3D</button>
        <button className="btn-redondo txt" onClick={() => encuadrar(true)}>Planta</button>
      </div>
    </div>
  );
});
export default Visor3D;

function escalarUV() {}

let texRayado = null;
function rayado() {
  if (texRayado) return texRayado;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,45,85,0.85)'; g.lineWidth = 7;
  for (const o of [-64, 0, 64]) { g.beginPath(); g.moveTo(o, 64); g.lineTo(o + 64, 0); g.stroke(); }
  texRayado = new THREE.CanvasTexture(c);
  texRayado.wrapS = texRayado.wrapT = THREE.RepeatWrapping;
  texRayado.repeat.set(3, 3); // una raya cada ~33 cm
  return texRayado;
}
