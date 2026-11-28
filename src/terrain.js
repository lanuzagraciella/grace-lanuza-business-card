import * as THREE from 'three';
import { fbm, smoothstep } from './noise.js';
import { CARD, POND } from './config.js';

const { W, H, T } = CARD;
export const HW = W / 2, HH = H / 2, HT = T / 2;

// Back-face QR zone in card coordinates (back face is mirrored in x: x = -u)
export const QR_ZONE = { u0: -3.05, u1: -1.05, v0: -1.7, v1: 0.3 };

export function pondR(x, y) {
  const dx = (x - POND.x) / POND.rx, dy = (y - POND.y) / POND.ry;
  const a = Math.atan2(dy, dx);
  const wob = 1 + 0.07 * Math.sin(3 * a + 1.2) + 0.05 * Math.sin(5 * a + 2.1) + 0.03 * Math.sin(8 * a);
  return Math.sqrt(dx * dx + dy * dy) / wob;
}

function edgeDist(x, y) {
  return Math.min(HW - Math.abs(x), HH - Math.abs(y));
}

function bevel(x, y) {
  const d = edgeDist(x, y);
  return -0.16 * (1 - smoothstep(0, 0.38, d)) ** 2;
}

// Height above the front face plane (z = +HT)
export function hFront(x, y) {
  let h = 0.13 * fbm(x * 0.3 + 3.1, y * 0.3 - 1.7, 3) + 0.05 * fbm(x * 1.1, y * 1.1, 2);
  // fuller hills along the top band where the bushes live
  h += 0.1 * smoothstep(0.2, 1.4, y) * (0.6 + 0.4 * fbm(x * 0.5, 9.0, 2));
  // gentle lift under the conifers on the right
  h += 0.08 * smoothstep(2.2, 3.2, x);
  // pond hollow
  const r = pondR(x, y);
  h -= 0.36 * smoothstep(1.55, 0.75, r);
  // calmer, flatter lawn under the name
  h *= 1 - 0.55 * smoothstep(0.9, 0.0, Math.hypot((x + 1.6) / 2.0, (y + 1.0) / 0.9));
  return h * smoothstep(0.0, 0.35, edgeDist(x, y)) + bevel(x, y);
}

// Height "outward" from the back face plane (z = -HT), in card x,y
export function hBack(x, y) {
  let h = 0.12 * fbm(x * 0.33 - 5.2, y * 0.33 + 2.4, 3) + 0.04 * fbm(x * 1.2 + 7, y * 1.2, 2);
  h += 0.08 * smoothstep(0.0, 1.5, y);
  const u = -x;
  const inQr = u > QR_ZONE.u0 - 0.25 && u < QR_ZONE.u1 + 0.25 && y > QR_ZONE.v0 - 0.25 && y < QR_ZONE.v1 + 0.25;
  if (inQr) h *= 0.15;
  return h * smoothstep(0.0, 0.35, edgeDist(x, y)) + bevel(x, y);
}

// World(card-local) position on the front surface
export function frontPoint(x, y, out = new THREE.Vector3()) {
  return out.set(x, y, HT + hFront(x, y));
}
export function backPoint(x, y, out = new THREE.Vector3()) {
  return out.set(x, y, -HT - hBack(x, y));
}

const E = 0.01;
export function frontNormal(x, y, out = new THREE.Vector3()) {
  const dx = (hFront(x + E, y) - hFront(x - E, y)) / (2 * E);
  const dy = (hFront(x, y + E) - hFront(x, y - E)) / (2 * E);
  return out.set(-dx, -dy, 1).normalize();
}
export function backNormal(x, y, out = new THREE.Vector3()) {
  const dx = (hBack(x + E, y) - hBack(x - E, y)) / (2 * E);
  const dy = (hBack(x, y + E) - hBack(x, y - E)) / (2 * E);
  return out.set(dx, dy, -1).normalize();
}

// ── baked shade (soft shadows under trees/bushes, darker hollows) ──
const occluders = { front: [], back: [] };
// sun comes from upper-left; shadows fall to lower-right on both faces
export function addOccluder(face, x, y, radius, strength, height) {
  const sx = face === 'front' ? 0.35 : -0.35;
  occluders[face].push({ x: x + sx * height, y: y - 0.45 * height, r2: radius * radius, s: strength });
}
export function shadeAt(face, x, y) {
  let s = 1;
  for (const o of occluders[face]) {
    const dx = x - o.x, dy = y - o.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < o.r2 * 6) s *= 1 - o.s * Math.exp(-d2 / o.r2);
  }
  const h = face === 'front' ? hFront(x, y) : hBack(x, y);
  s *= 0.78 + 0.22 * smoothstep(-0.25, 0.12, h);
  if (face === 'front') {
    const r = pondR(x, y);
    s *= 0.8 + 0.2 * smoothstep(1.0, 1.45, r);
  }
  return s;
}

// ── body mesh (hidden under the grass: dark green, no soil) ──
export function buildBody() {
  const step = 0.06;
  const nx = Math.round(W / step), ny = Math.round(H / step);
  const pos = [], idx = [];
  const grid = (fn, flip) => {
    const base = pos.length / 3;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const x = -HW + (i / nx) * W, y = -HH + (j / ny) * H;
        const p = fn(x, y);
        pos.push(p.x, p.y, p.z);
      }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        if (flip) idx.push(a, c, b, b, c, d);
        else idx.push(a, b, c, b, d, c);
      }
    return base;
  };
  const fb = grid((x, y) => frontPoint(x, y), false);
  const bb = grid((x, y) => backPoint(x, y), true);
  // side strips stitched from the edge vertices
  const vid = (base, i, j) => base + j * (nx + 1) + i;
  const strip = (pairs) => {
    for (let k = 0; k < pairs.length - 1; k++) {
      const [f0, b0] = pairs[k], [f1, b1] = pairs[k + 1];
      idx.push(f0, b0, f1, f1, b0, b1);
    }
  };
  const bottom = [], top = [], left = [], right = [];
  for (let i = 0; i <= nx; i++) {
    bottom.push([vid(fb, i, 0), vid(bb, i, 0)]);
    top.push([vid(fb, nx - i, ny), vid(bb, nx - i, ny)]);
  }
  for (let j = 0; j <= ny; j++) {
    right.push([vid(fb, nx, j), vid(bb, nx, j)]);
    left.push([vid(fb, 0, ny - j), vid(bb, 0, ny - j)]);
  }
  strip(bottom); strip(right); strip(top); strip(left);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.MeshLambertMaterial({ color: 0x24401a, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m);
  return mesh;
}

// ── surface sampler used by grass / scattered flowers ──
// returns {face, x, y, p: Vector3, n: Vector3}
export function sampleSurface(r, weights = { front: 0.52, back: 0.4, side: 0.08 }) {
  const t = r();
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  if (t < weights.front) {
    const x = (r() * 2 - 1) * HW, y = (r() * 2 - 1) * HH;
    return { face: 'front', x, y, p: frontPoint(x, y, p), n: frontNormal(x, y, n) };
  }
  if (t < weights.front + weights.back) {
    const x = (r() * 2 - 1) * HW, y = (r() * 2 - 1) * HH;
    return { face: 'back', x, y, p: backPoint(x, y, p), n: backNormal(x, y, n) };
  }
  // sides: pick by perimeter length
  const per = 2 * (W + H);
  let s = r() * per;
  let x, y, nx = 0, ny = 0;
  if (s < W) { x = -HW + s; y = -HH; ny = -1; }
  else if ((s -= W) < W) { x = -HW + s; y = HH; ny = 1; }
  else if ((s -= W) < H) { x = -HW; y = -HH + s; nx = -1; }
  else { s -= H; x = HW; y = -HH + s; nx = 1; }
  const zt = HT + hFront(x, y), zb = -HT - hBack(x, y);
  const v = r();
  const z = zb + (zt - zb) * v;
  // round the normal toward the faces near the rims
  const nz = v > 0.8 ? (v - 0.8) * 3.5 : v < 0.2 ? -(0.2 - v) * 3.5 : 0;
  n.set(nx, ny, nz).normalize();
  return { face: 'side', x, y, p: p.set(x, y, z), n };
}
