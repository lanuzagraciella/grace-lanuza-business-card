import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from './noise.js';
import { frontPoint, frontNormal, backPoint, backNormal, addOccluder, pondR, HW, HH } from './terrain.js';

const UP = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();

export function surface(face, x, y) {
  return face === 'front'
    ? { p: frontPoint(x, y), n: frontNormal(x, y) }
    : { p: backPoint(x, y), n: backNormal(x, y) };
}

// ───────────────────────── flowers ─────────────────────────
export function flowerGeometry() {
  const parts = [];
  const petals = 5;
  const ell = (cx, cy, rx, ry, rot, z, col) => {
    const n = 9, pos = [0 + cx, 0 + cy, z], cols = [...col];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const lx = Math.cos(a) * rx, ly = Math.sin(a) * ry;
      pos.push(cx + lx * Math.cos(rot) - ly * Math.sin(rot), cy + lx * Math.sin(rot) + ly * Math.cos(rot), z + 0.12 * (lx + rx));
      cols.push(...col);
    }
    const idx = [];
    for (let i = 1; i <= n; i++) idx.push(0, i, i + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx);
    return g;
  };
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    parts.push(ell(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.5, 0.33, a, 0, [1, 1, 1]));
  }
  // golden centre, a touch raised
  const c = ell(0, 0, 0.24, 0.24, 0, 0.1, [1.0, 0.78, 0.25]);
  parts.push(c);
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  g.computeVertexNormals();
  // force normals up so flowers read bright from above
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0, 1);
  return g;
}

export const FLOWER_COLORS = {
  white: '#fbf7ee',
  cream: '#f6ecd0',
  yellow: '#f4b72e',
  pink: '#f08aa3',
  blush: '#f6b9c6',
  lavender: '#9d93e6',
};

// items: [{p, n, size, color}]
export function buildFlowerMesh(items, geo = flowerGeometry()) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x1a1a10 });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  const r = rng(7);
  items.forEach((it, i) => {
    _q.setFromUnitVectors(Z, it.n);
    _q2.setFromAxisAngle(Z, r() * Math.PI * 2);
    _q.multiply(_q2);
    // small random tilt
    _q2.setFromAxisAngle(new THREE.Vector3(r() - 0.5, r() - 0.5, 0).normalize(), (r() - 0.5) * 0.6);
    _q.multiply(_q2);
    _s.setScalar(it.size);
    _m.compose(it.p, _q, _s);
    mesh.setMatrixAt(i, _m);
    mesh.setColorAt(i, _c.set(it.color));
  });
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

export function pickFlowerColor(r, mix = 'meadow') {
  const t = r();
  if (mix === 'letters') {
    if (t < 0.68) return FLOWER_COLORS.white;
    if (t < 0.82) return FLOWER_COLORS.cream;
    if (t < 0.9) return FLOWER_COLORS.blush;
    if (t < 0.96) return FLOWER_COLORS.yellow;
    return FLOWER_COLORS.lavender;
  }
  if (t < 0.38) return FLOWER_COLORS.yellow;
  if (t < 0.68) return FLOWER_COLORS.white;
  if (t < 0.84) return FLOWER_COLORS.lavender;
  return FLOWER_COLORS.pink;
}

// ───────────────────────── conifers ─────────────────────────
function starCone(radius, height, spikes, yBase, droop) {
  const pos = [];
  const apex = [0, yBase + height, 0];
  const ring = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const rr = i % 2 === 0 ? radius : radius * 0.55;
    const yy = yBase - (i % 2 === 0 ? droop : 0);
    ring.push([Math.cos(a) * rr, yy, Math.sin(a) * rr]);
  }
  const under = [0, yBase + height * 0.25, 0];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    pos.push(...apex, ...b, ...a);
    pos.push(...under, ...a, ...b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function treeGeometry() {
  const parts = [];
  const layers = 6;
  for (let i = 0; i < layers; i++) {
    const f = i / layers;
    const g = starCone(0.3 * (1 - f * 0.8), 0.32 - f * 0.08, 9, 0.12 + i * 0.15, 0.06);
    g.rotateY(i * 0.7);
    // vertex colours: deep green, lighter toward the top
    const col = new THREE.Color('#163218').lerp(new THREE.Color('#3a6330'), f * 0.9);
    const cols = [];
    for (let k = 0; k < g.attributes.position.count; k++) {
      const y = g.attributes.position.getY(k);
      const c = col.clone().multiplyScalar(0.8 + 0.5 * Math.min(1, Math.max(0, (y - 0.1) / 1.0)));
      cols.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    parts.push(g);
  }
  const trunk = new THREE.CylinderGeometry(0.035, 0.05, 0.3, 6).toNonIndexed();
  trunk.translate(0, 0.12, 0);
  const tc = [];
  for (let k = 0; k < trunk.attributes.position.count; k++) tc.push(0.28, 0.18, 0.1);
  trunk.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3));
  trunk.deleteAttribute('uv');
  trunk.deleteAttribute('normal');
  parts.push(trunk);
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

export function buildTrees(list) {
  const geo = treeGeometry();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  const r = rng(99);
  list.forEach((t, i) => {
    const { p, n } = surface(t.face, t.x, t.y);
    _q.setFromUnitVectors(UP, n);
    _q2.setFromAxisAngle(UP, r() * Math.PI * 2);
    _q.multiply(_q2);
    _s.set(t.s, t.s * (0.95 + r() * 0.35), t.s);
    _p.copy(p).addScaledVector(n, -0.03);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(i, _m);
    mesh.setColorAt(i, _c.setHSL(0.3 + r() * 0.05, 0.25, 0.5 + r() * 0.15).multiplyScalar(1.6));
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

// ───────────────────────── leafy bushes ─────────────────────────
function leafGeometry() {
  const g = new THREE.BufferGeometry();
  // a soft, slightly folded leaf
  const pos = [0, 0, 0, 0.5, 0.32, 0.06, 1, 0, 0, 0.5, -0.32, 0.06, 0.5, 0, -0.04];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0]);
  g.computeVertexNormals();
  return g;
}

// list: [{face,x,y,r,flat}]
export function buildBushes(list) {
  const r = rng(2024);
  const leaves = [], trunks = [];
  for (const b of list) {
    const { p, n } = surface(b.face, b.x, b.y);
    if (b.lift) {
      trunks.push({ base: p.clone(), n: n.clone(), len: b.lift + b.r * 0.6 });
      p.addScaledVector(n, b.lift);
    }
    _q.setFromUnitVectors(Z, n);
    const count = Math.round(70 + 900 * b.r * b.r);
    const flat = b.flat ?? 0.8;
    for (let i = 0; i < count; i++) {
      // fibonacci-ish point on an upper ellipsoid
      const u = r(), v = r();
      const th = u * Math.PI * 2;
      const ph = Math.acos(1 - v * 1.15);
      const lp = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.sin(ph) * Math.sin(th), Math.cos(ph) * flat);
      const depth = 0.75 + r() * 0.3;
      lp.multiplyScalar(b.r * depth);
      lp.z += b.r * 0.45 * flat;
      const wp = lp.clone().applyQuaternion(_q).add(p);
      const top = Math.max(0, Math.cos(ph));
      leaves.push({ wp, n: lp.clone().normalize().applyQuaternion(_q), top, size: 0.07 + r() * 0.05 });
    }
    addOccluder(b.face, b.x, b.y, b.r * 1.15, 0.5, b.r * 1.6 + (b.lift || 0));
  }
  const geo = leafGeometry();
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, leaves.length);
  const light = new THREE.Color('#d8df8a'), mid = new THREE.Color('#8fae4e'), dark = new THREE.Color('#3f6326');
  leaves.forEach((l, i) => {
    _q.setFromUnitVectors(Z, l.n);
    _q2.setFromEuler(new THREE.Euler((r() - 0.5) * 1.6, (r() - 0.5) * 1.6, r() * Math.PI * 2));
    _q.multiply(_q2);
    _s.setScalar(l.size);
    _m.compose(l.wp, _q, _s);
    mesh.setMatrixAt(i, _m);
    const c = dark.clone().lerp(mid, Math.min(1, l.top * 1.4)).lerp(light, Math.max(0, l.top - 0.45) * (0.6 + r() * 0.8));
    c.offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.08);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  const group = new THREE.Group();
  group.add(mesh);
  if (trunks.length) {
    const tg = new THREE.CylinderGeometry(0.6, 1, 1, 6);
    tg.translate(0, 0.5, 0);
    const tm = new THREE.InstancedMesh(tg, new THREE.MeshLambertMaterial({ color: 0x5b4029 }), trunks.length);
    trunks.forEach((t, i) => {
      _q.setFromUnitVectors(UP, t.n);
      _q2.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (r() - 0.5) * 0.25);
      _q.multiply(_q2);
      _m.compose(t.base, _q, _s.set(0.035, t.len, 0.035));
      tm.setMatrixAt(i, _m);
    });
    group.add(tm);
  }
  return group;
}

// ───────────────────────── layout ─────────────────────────
// Mirrors the composition of the reference: bushes top-left + along the top,
// conifers down the right side, pond right-centre, name lower-left.
export function layout(avoid) {
  const r = rng(3);
  const bushes = [], trees = [];
  const ok = (face, x, y, pad) => {
    if (Math.abs(x) > HW - 0.12 || Math.abs(y) > HH - 0.12) return false;
    if (face === 'front' && pondR(x, y) < 1.25 + pad) return false;
    return !avoid(face, x, y, pad);
  };
  const tryAdd = (arr, item, pad) => {
    if (!ok(item.face, item.x, item.y, pad)) return;
    arr.push(item);
  };

  // FRONT — big bushes top-left
  const bigTL = [[-3.0, 1.55, 0.42, 0.45], [-2.35, 1.3, 0.4, 0.3], [-2.85, 0.75, 0.36, 0], [-1.75, 1.6, 0.32, 0.4], [-2.2, 0.55, 0.3, 0],
    [-1.55, 1.0, 0.26, 0], [-3.15, 0.2, 0.24, 0], [-1.15, 1.55, 0.22, 0]];
  bigTL.forEach(([x, y, s, lift]) => tryAdd(bushes, { face: 'front', x, y, r: s, flat: 0.85, lift }, 0));
  // leafy trees beside the pond (right side, like the mockup)
  [[3.0, -0.35, 0.34, 0.35], [2.6, -1.25, 0.26, 0]].forEach(([x, y, s, lift]) => tryAdd(bushes, { face: 'front', x, y, r: s, flat: 0.85, lift }, 0));
  // ivy-like clumps scattered along the top band and around
  for (let i = 0; i < 70; i++) {
    const x = -1.6 + r() * 4.6, y = 0.6 + r() * 1.35;
    tryAdd(bushes, { face: 'front', x, y, r: 0.09 + r() * 0.12, flat: 0.55 }, 0.05);
  }
  for (let i = 0; i < 22; i++) {
    const x = 1.0 + r() * 2.3, y = -1.85 + r() * 0.9;
    tryAdd(bushes, { face: 'front', x, y, r: 0.08 + r() * 0.1, flat: 0.5 }, 0.05);
  }
  // conifers down the right edge + a couple tucked top-left
  for (let i = 0; i < 16; i++) {
    const x = 2.65 + r() * 0.45, y = -0.85 + r() * 2.35;
    tryAdd(trees, { face: 'front', x, y, s: 0.6 + r() * 0.35 }, 0);
  }
  [[-3.05, 1.55, 0.6], [-2.5, 1.65, 0.5], [3.05, -1.55, 0.5]].forEach(([x, y, s]) => tryAdd(trees, { face: 'front', x, y, s }, 0));

  // BACK (u = -x as seen when flipped)
  const B = (u, v) => ({ x: -u, y: v });
  [[-3.0, 1.55, 0.4], [-2.35, 1.4, 0.36], [-1.7, 1.55, 0.3], [-2.75, 0.85, 0.3], [-1.2, 1.2, 0.24], [-0.6, 1.5, 0.22]]
    .forEach(([u, v, s]) => tryAdd(bushes, { face: 'back', ...B(u, v), r: s, flat: 0.85 }, 0));
  for (let i = 0; i < 55; i++) {
    const u = -0.8 + r() * 3.6, v = 1.0 + r() * 0.9;
    tryAdd(bushes, { face: 'back', ...B(u, v), r: 0.08 + r() * 0.12, flat: 0.55 }, 0.05);
  }
  for (let i = 0; i < 18; i++) {
    const u = 1.8 + r() * 1.5, v = -1.85 + r() * 1.0;
    tryAdd(bushes, { face: 'back', ...B(u, v), r: 0.08 + r() * 0.1, flat: 0.5 }, 0.05);
  }
  [[-3.1, 1.05, 0.75], [-3.1, 0.5, 0.6], [2.8, -1.45, 0.85], [3.1, -0.85, 0.7], [3.1, -1.65, 0.6], [3.1, 1.6, 0.6], [2.45, -1.7, 0.55]]
    .forEach(([u, v, s]) => tryAdd(trees, { face: 'back', ...B(u, v), s }, 0));

  for (const t of trees) addOccluder(t.face, t.x, t.y, 0.32 * t.s, 0.6, 1.1 * t.s);

  const rocks = [];
  [['front', -0.95, 0.75, 0.11], ['front', -0.75, 0.68, 0.07], ['front', 0.05, -1.55, 0.08], ['front', 2.55, 0.85, 0.09],
    ['back', 2.45, 0.85, 0.1], ['back', -0.3, 1.25, 0.08]]
    .forEach(([face, x, y, s]) => { if (!avoid(face, x, y, 0) && (face !== 'front' || pondR(x, y) > 1.15)) rocks.push({ face, x, y, s }); });
  return { bushes, trees, rocks };
}
