// LAYER 5b — soft, realistic clouds: each cloud is a cluster of camera-facing
// puffs, lit warm on top and cool-shadowed underneath, drifting slowly.
import * as THREE from 'three';
import { rng } from './noise.js';

function puffTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const r = rng(31);
  // many overlapping soft blobs => cauliflower edge
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2, d = r() * S * 0.22;
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
    const rad = S * (0.12 + r() * 0.16);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
  }
  // erode with fine noise for wispy texture
  const img = ctx.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) img.data[i + 3] *= 0.82 + r() * 0.18;
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildClouds() {
  const group = new THREE.Group();
  const tex = puffTexture();
  const r = rng(12);
  const top = new THREE.Color('#fffdf8'), mid = new THREE.Color('#f8eeec'), under = new THREE.Color('#d9ccd8');
  const defs = [
    { x: 1.95, y: 1.05, z: 1.15, sx: 0.4, sy: 0.17, n: 44 },
    { x: 2.35, y: 0.35, z: 0.85, sx: 0.26, sy: 0.13, n: 30 },
    { x: -2.15, y: 0.95, z: 0.75, sx: 0.28, sy: 0.13, n: 28 },
  ];
  const clouds = [];
  for (const d of defs) {
    const c = new THREE.Group();
    const mats = [];
    for (let i = 0; i < d.n; i++) {
      // points in a flattened ellipsoid with a flat-ish base
      const u = r() * 2 - 1, v = r() * 2 - 1;
      const px = u * d.sx, py = v * d.sy;
      const fall = 1 - (u * u * 0.6 + v * v * 0.4);
      const pz = Math.max(0, fall) * 0.16 * (0.4 + r() * 0.6);
      const sz = (0.15 + r() * 0.16) * (0.6 + 0.6 * Math.max(0, fall));
      const k = Math.min(1, pz / 0.15);
      const col = under.clone().lerp(mid, Math.min(1, k * 1.6)).lerp(top, Math.max(0, k - 0.4) * 1.6);
      const m = new THREE.SpriteMaterial({ map: tex, color: col, transparent: true, depthWrite: false, toneMapped: false, opacity: 0, rotation: r() * Math.PI * 2 });
      const s = new THREE.Sprite(m);
      s.position.set(px, py, pz);
      s.scale.setScalar(sz);
      c.add(s);
      mats.push(m);
    }
    c.position.set(d.x, d.y, d.z);
    group.add(c);
    clouds.push({ c, d, mats });
  }
  const update = (t, appear = 1) => {
    clouds.forEach(({ c, d, mats }, i) => {
      c.position.x = d.x + Math.sin(t * 0.06 + i * 2.1) * 0.15;
      c.position.y = d.y + Math.cos(t * 0.045 + i) * 0.05;
      const o = Math.min(1, Math.max(0, appear * 1.4 - i * 0.2));
      for (const m of mats) m.opacity = o;
    });
    group.visible = appear > 0.001;
  };
  return { group, update };
}
