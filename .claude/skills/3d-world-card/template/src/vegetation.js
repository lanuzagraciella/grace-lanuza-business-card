// LAYER 4 — trees and shrubs, gathered into forests.
// Nothing is a model: every crown is made of many small textured cards.
//   conifer   ~30 whorls of drooping needle-branch cards round a trunk
//   broadleaf a few hundred leaf-cluster cards filling an ellipsoid crown
//   shrub     a low mound of leaf-cluster cards
// The cards are shaded as one round crown (darker inside, glowing at the rim
// when back-lit) so they read as soft volumes, not paper.
import * as THREE from 'three';
import { rng, fbm, smoothstep } from './noise.js';
import { CARD, LAYOUT, LOOK, DETAIL } from './config.js';
import { point, toCard, sideSign, nearLake, edgeDist, HW, HH } from './terrain.js';
import { LIGHT_GLSL, litMaterial, col } from './light.js';
import { WIND_GLSL } from './grass.js';

// ───────────────────────── painted textures ─────────────────────────
// channels: r = brightness, g = hue variation, b = how much light passes through, a = shape
const rgb = (r, g, b) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
function finish(cv, blur = 0.4) {
  const c2 = document.createElement('canvas');
  c2.width = cv.width; c2.height = cv.height;
  const x = c2.getContext('2d');
  x.filter = `blur(${blur}px)`;
  x.drawImage(cv, 0, 0);
  const t = new THREE.CanvasTexture(c2);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function needleTexture() {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const ctx = cv.getContext('2d');
  const r = rng(101);
  ctx.lineCap = 'round';
  const midY = 128;
  const twig = (x0, y0, ang, len, needle) => {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (let s = 3; s < len; s += 2.2 + r() * 1.8) {
      const f = s / len;
      for (const side of [-1, 1]) {
        if (r() < 0.1) continue;
        const nl = needle * (1 - 0.45 * f) * (0.5 + 0.95 * r());
        const na = ang + side * THREE.MathUtils.degToRad(48 + (r() * 2 - 1) * 16);
        ctx.strokeStyle = rgb(0.45 + 0.55 * r(), 0.5 + (r() - 0.5) * 0.7, 0.65);
        ctx.lineWidth = 1 + r();
        ctx.beginPath();
        ctx.moveTo(x0 + ca * s, y0 + sa * s);
        ctx.lineTo(x0 + ca * s + Math.cos(na) * nl, y0 + sa * s + Math.sin(na) * nl);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = rgb(0.36, 0.5, 0.1);
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + ca * len, y0 + sa * len); ctx.stroke();
  };
  // side shoots off the main twig, shorter toward the tip
  for (let x = 22; x < 420; x += 32 + r() * 16) {
    const f = x / 512;
    for (const s of [-1, 1]) {
      if (r() < 0.14) continue;
      const a = s * THREE.MathUtils.degToRad(36 + r() * 14);
      const reach = (midY - 10) / Math.abs(Math.sin(a));
      twig(x + r() * 8, midY, a, reach * (1 - 0.78 * f) * (0.7 + 0.3 * r()), 13);
    }
  }
  twig(0, midY, 0, 500, 15);
  return finish(cv, 0.3);
}

function leafTexture() {
  // 4 tiles of leaf clusters, 256px each
  const T = 256, tiles = 4;
  const cv = document.createElement('canvas');
  cv.width = T * tiles; cv.height = T;
  const ctx = cv.getContext('2d');
  const r = rng(202);
  const leaf = (len, w) => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const f = i / 24;
      pts.push([f * len, Math.sin(Math.PI * Math.pow(f, 0.8)) ** 0.85 * w]);
    }
    const bright = 0.6 + (r() * 2 - 1) * 0.28, hue = r();
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, -y) : ctx.moveTo(x, -y)));
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = rgb(bright, hue, 0.2);
    ctx.fill();
    ctx.save(); ctx.clip();
    ctx.strokeStyle = rgb(bright, hue, 0.95);            // thin edges let the light through
    ctx.lineWidth = w * 0.45;
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = rgb(Math.min(1, bright + 0.2), hue, 0.15);
    ctx.lineWidth = Math.max(1.1, w * 0.08);
    ctx.beginPath(); ctx.moveTo(len * 0.04, 0); ctx.lineTo(len * 0.92, 0); ctx.stroke();
  };
  for (let t = 0; t < tiles; t++) {
    ctx.save();
    ctx.beginPath(); ctx.rect(t * T, 0, T, T); ctx.clip();
    const n = 7 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) {
      ctx.save();
      const a = r() * Math.PI * 2;
      const d = r() * T * 0.16;
      ctx.translate(t * T + T / 2 + Math.cos(a) * d, T / 2 + Math.sin(a) * d);
      ctx.rotate(a + (r() - 0.5) * 1.2);
      const len = T * (0.28 + r() * 0.16);
      leaf(len, len * (0.2 + r() * 0.1));
      ctx.restore();
    }
    ctx.restore();
  }
  return finish(cv, 0.5);
}

// ───────────────────────── foliage shader ─────────────────────────
const foliageVert = /* glsl */ `
${WIND_GLSL}
uniform float uTiles;
uniform float uOwnNormal;
uniform float uDroop;
uniform float uFlutter;
uniform float uGrowP;
in vec3 aCenter;
in vec3 aRadii;
in vec4 aBase;   // base xyz + signed height
in float aTile;
in vec4 aVary;   // hue, phase, stiffness, 1 = conifer (only top + branch tips move)
out vec2 vUv;
out vec3 vN;
out vec3 vCard;
out float vDepth;
out float vHue;
void main() {
  vUv = vec2((uv.x + aTile) / uTiles, uv.y);
  vHue = aVary.x;
  vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz;
  // grow up out of the ground
  p = aBase.xyz + (p - aBase.xyz) * uGrowP;
  vec3 c = aBase.xyz + (aCenter - aBase.xyz) * uGrowP;
  vec3 rel = (p - c) / max(aRadii * uGrowP, vec3(1e-4));
  vDepth = clamp(length(rel), 0.0, 1.0);
  vec3 ball = normalize(rel / max(aRadii, vec3(1e-4)) + vec3(0.0, 0.0, 1e-4));
  vec3 cardN = normalize(mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
  vec3 own = dot(cardN, ball) < 0.0 ? -cardN : cardN;
  vN = normalize(mix(ball, own, uOwnNormal));
  float hIn = clamp(abs(p.z - aBase.z) / max(abs(aBase.w), 1e-4), 0.0, 1.0);
  vec2 lean = windLean(aBase.xy, uTime, aVary.z, aVary.y);
  float gust = gustAt(aBase.xy, uTime);
  float bend = mix(hIn * hIn, pow(hIn, 4.0) + 0.5 * uv.x * hIn, aVary.w);
  p.xy += lean * abs(aBase.w) * bend;
  p.z -= sign(aBase.w) * gust * uDroop * abs(aBase.w) * uv.x * aVary.w;
  float ph = aVary.y * 6.2832 + float(gl_InstanceID) * 1.7;
  p += cardN * sin(uTime * 5.5 + ph) * uFlutter * uv.x * (1.0 + 3.0 * gust);
  vCard = p;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const foliageFrag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform sampler2D uMap;
uniform vec2 uMapSize;
uniform vec3 uLight;
uniform vec3 uTipLit;
uniform float uHueShift;
uniform float uLeafHue;
uniform float uBody;
in vec2 vUv;
in vec3 vN;
in vec3 vCard;
in float vDepth;
in float vHue;
out vec4 outColor;
void main() {
  vec4 tex = texture(uMap, vUv);
  vec2 dx = dFdx(vUv * uMapSize), dy = dFdy(vUv * uMapSize);
  float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
  float a = tex.a * (1.0 + lod * uBody);           // thin needles keep body when far away
  float alpha = clamp((a - 0.5) / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0);
  if (alpha < 0.5) discard;
  #ifndef DEPTH_PASS
  vec3 c = mix(uLight, uTipLit, 0.6 * smoothstep(0.7, 1.0, tex.r) * vDepth);
  c *= tex.r / 0.75;
  float hue = uHueShift * vHue + uLeafHue * (tex.g * 2.0 - 1.0);
  c *= vec3(1.0 + hue, 1.0, 1.0 - hue);
  c *= mix(0.4, 1.0, vDepth * vDepth);              // darker inside the crown
  lightAt = vCard;
  lightThrough = 0.35 + 0.55 * tex.b;
  lightLift = 0.012;
  c = shade(vN, c, normalize(uCamCard - vCard));
  outColor = vec4(c, 1.0);
  #else
  outColor = packDepthToRGBA(gl_FragCoord.z);
  #endif
}`;

const grow = { value: 0 };
export const foliageGrowth = grow;

function cardGeometry() {
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0.5, 0, 0);                // base at x = 0, so a branch card hangs off its twig
  return g;
}

function foliageMesh(cards, tex, tiles, colors, opts) {
  const geo = cardGeometry();
  const n = cards.length;
  const aCenter = new Float32Array(n * 3), aRadii = new Float32Array(n * 3), aBase = new Float32Array(n * 4);
  const aTile = new Float32Array(n), aVary = new Float32Array(n * 4);
  const mesh = new THREE.InstancedMesh(geo, null, n);
  cards.forEach((c, i) => {
    mesh.setMatrixAt(i, c.m);
    aCenter.set([c.center.x, c.center.y, c.center.z], i * 3);
    aRadii.set([c.radii.x, c.radii.y, c.radii.z], i * 3);
    aBase.set([c.base.x, c.base.y, c.base.z, c.height], i * 4);
    aTile[i] = c.tile;
    aVary.set([c.hue, c.phase, c.stiff, c.conifer ? 1 : 0], i * 4);
  });
  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(aCenter, 3));
  geo.setAttribute('aRadii', new THREE.InstancedBufferAttribute(aRadii, 3));
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(aBase, 4));
  geo.setAttribute('aTile', new THREE.InstancedBufferAttribute(aTile, 1));
  geo.setAttribute('aVary', new THREE.InstancedBufferAttribute(aVary, 4));
  mesh.material = litMaterial({
    vertexShader: foliageVert,
    fragmentShader: foliageFrag,
    alphaMap: true,
    uniforms: {
      uMap: { value: tex },
      uMapSize: { value: new THREE.Vector2(tex.image.width, tex.image.height) },
      uTiles: { value: tiles },
      uOwnNormal: { value: 0.4 },
      uDroop: { value: opts.droop ?? 0 },
      uFlutter: { value: opts.flutter ?? 0.004 },
      uGrowP: grow,
      uLight: col(colors.light),
      uTipLit: col(colors.tip),
      uHueShift: { value: 0.08 },
      uLeafHue: { value: 0.08 },
      uBody: { value: opts.body ?? 1 },
    },
  });
  // the depth pass discards on the same alpha
  mesh.material.userData.depth.fragmentShader = mesh.material.fragmentShader;
  mesh.frustumCulled = false;
  return mesh;
}

// trunks: tapered cylinders, bark dark at the root, lighter up the stem
const trunkVert = /* glsl */ `
${WIND_GLSL}
uniform float uGrowP;
in vec4 aBase;   // base xyz + signed height
in float aStiff;
out vec3 vN;
out vec3 vCard;
out float vUp;
void main() {
  vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz;
  p = aBase.xyz + (p - aBase.xyz) * uGrowP;
  float hIn = clamp(abs(p.z - aBase.z) / max(abs(aBase.w), 1e-4), 0.0, 1.0);
  p.xy += windLean(aBase.xy, uTime, aStiff, 0.0) * abs(aBase.w) * hIn * hIn;
  vN = normalize(mat3(instanceMatrix) * normal);
  vCard = p;
  vUp = position.z;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const trunkFrag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform vec3 uBarkDark;
uniform vec3 uBarkLight;
in vec3 vN;
in vec3 vCard;
in float vUp;
out vec4 outColor;
void main() {
  #ifndef DEPTH_PASS
  vec3 c = mix(uBarkDark, uBarkLight, smoothstep(0.0, 0.8, vUp) * 0.6);
  c *= contactShadow(vCard);
  lightAt = vCard;
  outColor = vec4(shade(vN, c, normalize(uCamCard - vCard)), 1.0);
  #endif
}`;
function trunkMesh(list) {
  const geo = new THREE.CylinderGeometry(0.35, 1, 1, 7, 1, true);
  geo.translate(0, 0.5, 0);
  geo.rotateX(Math.PI / 2);                // grows along +z
  const n = list.length;
  const aBase = new Float32Array(n * 4), aStiff = new Float32Array(n);
  const mesh = new THREE.InstancedMesh(geo, null, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  list.forEach((t, i) => {
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t.dir);
    m.compose(t.base, q, new THREE.Vector3(t.r, t.r, t.len));
    mesh.setMatrixAt(i, m);
    aBase.set([t.base.x, t.base.y, t.base.z, t.height], i * 4);
    aStiff[i] = t.stiff;
  });
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(aBase, 4));
  geo.setAttribute('aStiff', new THREE.InstancedBufferAttribute(aStiff, 1));
  mesh.material = litMaterial({
    vertexShader: trunkVert, fragmentShader: trunkFrag,
    uniforms: { uGrowP: grow, uBarkDark: col(LOOK.bark[0]), uBarkLight: col(LOOK.bark[1]) },
  });
  mesh.frustumCulled = false;
  return mesh;
}

// ───────────────────────── plants ─────────────────────────
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// matrix for a card: origin, x-axis (length), y-axis (width)
function cardMatrix(o, ax, ay) {
  const az = new THREE.Vector3().crossVectors(ax, ay).normalize().multiplyScalar(0.001);
  return new THREE.Matrix4().makeBasis(ax, ay, az).setPosition(o);
}

export function buildForests(avoid) {
  const r = rng(5);
  const needles = [], leaves = [], trunks = [], spots = [], plants = [], conifers = [];
  const stiff = { conifer: 30, broadleaf: 20, shrub: 8 };

  // frame for a plant standing on a face: "up" is straight out of that face
  const frame = (face, x, y) => {
    const base = point(face, x, y);
    const s = sideSign(face);
    const tilt = THREE.MathUtils.degToRad(4) * r();
    const ta = r() * Math.PI * 2;
    const up = V(Math.sin(tilt) * Math.cos(ta), Math.sin(tilt) * Math.sin(ta), s * Math.cos(tilt)).normalize();
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), up));
    m.multiply(new THREE.Matrix4().makeRotationZ(r() * Math.PI * 2));
    m.setPosition(base);
    return { base, up, m, s };
  };
  const push = (arr, F, local, center, radii, height, extra) => {
    arr.push({
      m: F.m.clone().multiply(local),
      center: center.clone().applyMatrix4(F.m),
      radii, base: F.base, height: height * F.s, ...extra,
    });
  };

  function conifer(face, x, y, h, crown) {
    const F = frame(face, x, y);
    const hue = r() * 2 - 1, phase = r();
    trunks.push({ base: F.base, dir: F.up, r: 0.012 + 0.006 * (h / 0.85), len: h * 0.93, height: h * F.s, stiff: stiff.conifer });
    const cr = crown / 2;
    const center = V(0, 0, h * 0.55), radii = V(cr, cr, h * 0.5);
    const whorls = Math.max(6, Math.round((28 + r() * 8) * Math.min(1, h / 0.85) * (0.6 + 0.4 * DETAIL)));
    let rot = r() * Math.PI * 2;
    for (let j = 0; j < whorls; j++) {
      const f = whorls > 1 ? j / (whorls - 1) : 0;
      const z = h * (0.14 + 0.76 * f);
      const reach = cr * (1 - 0.8 * f) * (0.9 + 0.2 * r());
      const per = Math.max(5, Math.round((9 + r() * 3) * (0.6 + 0.4 * DETAIL)));
      rot += Math.PI / per + r() * 0.6;
      for (let b = 0; b < per; b++) {
        const az = rot + (b / per) * Math.PI * 2 + (r() - 0.5) * 0.35;
        const droop = THREE.MathUtils.degToRad(12 + r() * 13) * (1 - 0.5 * f);
        const dir = V(Math.cos(az) * Math.cos(droop), Math.sin(az) * Math.cos(droop), -Math.sin(droop));
        const perp = V(-Math.sin(az), Math.cos(az), 0);
        const flat = new THREE.Vector3().crossVectors(dir, perp);
        const roll = (b % 2 ? Math.PI / 2 : 0) + (r() - 0.5) * 0.7;
        const wv = perp.clone().multiplyScalar(Math.cos(roll)).addScaledVector(flat, Math.sin(roll));
        const len = reach * (0.8 + 0.4 * r());
        push(needles, F, cardMatrix(V(0, 0, z), dir.multiplyScalar(len), wv.multiplyScalar(len * 0.55 * (b % 2 ? 1 : 1.5))),
          center, radii, h, { tile: 0, hue, phase, stiff: stiff.conifer, conifer: true });
      }
    }
    for (const a of [rot, rot + Math.PI / 2]) {        // the leader at the very top
      const L = h * 0.16;
      push(needles, F, cardMatrix(V(0, 0, h * 0.86), V(0, 0, L), V(Math.cos(a), Math.sin(a), 0).multiplyScalar(L * 0.5)),
        center, radii, h, { tile: 0, hue, phase, stiff: stiff.conifer, conifer: true });
    }
    spots.push({ face, x, y, r: cr * 1.1, k: 0.9 });
    plants.push({ face, x, y, r: cr });
    conifers.push({ face, x, y, base: F.base.clone(), up: F.up.clone(), h, cr });
  }

  function leafy(face, x, y, h, crown, { shrub = false, cards } = {}) {
    const F = frame(face, x, y);
    const hue = r() * 2 - 1, phase = r();
    const cr = crown / 2;
    const center = shrub ? V(0, 0, h * 0.5) : V(0, 0, h * 0.68);
    const radii = shrub ? V(cr, cr, h * 0.55) : V(cr, cr, h * 0.3);
    if (!shrub) trunks.push({ base: F.base, dir: F.up, r: 0.015 + 0.005 * r(), len: h * 0.62, height: h * F.s, stiff: stiff.broadleaf });
    const st = shrub ? stiff.shrub : stiff.broadleaf;
    const n = Math.round(cards * (0.5 + 0.5 * DETAIL));
    for (let i = 0; i < n; i++) {
      const d = V(r() * 2 - 1, r() * 2 - 1, r() * 2 - 0.7).normalize();
      const pos = V(d.x * radii.x, d.y * radii.y, d.z * radii.z).multiplyScalar(0.35 + 0.65 * Math.sqrt(r())).add(center);
      const nrm = d.clone().add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.9)).normalize();
      const size = (shrub ? 0.03 : 0.032) + r() * 0.02;
      const ref = Math.abs(nrm.z) < 0.9 ? V(0, 0, 1) : V(1, 0, 0);
      const ax = new THREE.Vector3().crossVectors(ref, nrm).normalize().applyAxisAngle(nrm, r() * Math.PI * 2);
      const ay = new THREE.Vector3().crossVectors(nrm, ax);
      push(leaves, F, cardMatrix(pos.clone().addScaledVector(ax, -size / 2), ax.multiplyScalar(size), ay.multiplyScalar(size)),
        center, radii, h, { tile: Math.floor(r() * 4), hue, phase, stiff: st, conifer: false });
    }
    spots.push({ face, x, y, r: cr * (shrub ? 1.3 : 1.05), k: shrub ? 0.8 : 0.85 });
    plants.push({ face, x, y, r: cr });
  }

  // ── fill each forest region ──
  for (const face of ['front', 'back']) {
    for (const reg of LAYOUT.forests[face]) {
      const [cx, cy] = toCard(face, reg.c);
      const ang = THREE.MathUtils.degToRad(reg.deg) * sideSign(face);
      const inside = (x, y) => {
        const dx = x - cx, dy = y - cy;
        const u = (dx * Math.cos(ang) + dy * Math.sin(ang)) / reg.r[0];
        const v = (-dx * Math.sin(ang) + dy * Math.cos(ang)) / reg.r[1];
        const d = Math.hypot(u, v);
        return d / (1 + 0.22 * fbm(x * 2.0 + cx, y * 2.0, 2));
      };
      const placed = [];
      const free = (x, y, rad) => placed.every((p) => Math.hypot(p.x - x, p.y - y) > (p.r + rad) * 0.62);
      const ok = (x, y, edge, pad) => edgeDist(x, y) > edge && !(face === 'front' && nearLake(x, y, 0.1)) && !avoid(face, x, y, pad);
      const sample = (want, fn, maxD = 1) => {
        let n = 0;
        for (let tries = 0; tries < want * 60 && n < want; tries++) {
          const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * maxD;
          const x = cx + (Math.cos(a) * reg.r[0] * Math.cos(ang) - Math.sin(a) * reg.r[1] * Math.sin(ang)) * rr;
          const y = cy + (Math.cos(a) * reg.r[0] * Math.sin(ang) + Math.sin(a) * reg.r[1] * Math.cos(ang)) * rr;
          if (Math.abs(x) > HW || Math.abs(y) > HH) continue;
          const d = inside(x, y);
          if (d > maxD) continue;
          if (fn(x, y, d)) n++;
        }
      };
      // canopy trees: tallest in the middle of the wood, a lower skyline at its edges
      sample(reg.trees, (x, y, d) => {
        const inner = 1 - smoothstep(0.4, 1.0, d);
        const h = THREE.MathUtils.lerp(0.35, 0.85, 0.35 + 0.65 * inner * (0.7 + 0.3 * r()));
        const crown = THREE.MathUtils.lerp(0.12, 0.3, (h - 0.35) / 0.5) * (0.85 + 0.3 * r());
        if (!ok(x, y, 0.15, 0.25) || !free(x, y, crown / 2)) return false;
        placed.push({ x, y, r: crown / 2 });
        if (r() < 0.75) conifer(face, x, y, h, crown);
        else leafy(face, x, y, h * 0.8, crown * 1.15, { cards: Math.max(70, (280 + r() * 80) * (crown / 0.3) ** 2) });
        return true;
      });
      sample(reg.understory, (x, y) => {
        const h = 0.18 + r() * 0.17, crown = 0.1 + r() * 0.06;
        if (!ok(x, y, 0.12, 0.2) || !free(x, y, crown / 2)) return false;
        placed.push({ x, y, r: crown / 2 });
        if (r() < 0.5) conifer(face, x, y, h, crown); else leafy(face, x, y, h, crown, { cards: 16 + r() * 8 });
        return true;
      });
      // shrubs gather along the wood's edge, undergrowth beneath
      sample(reg.shrubs, (x, y, d) => {
        if (d < 0.7) return false;
        const h = 0.07 + r() * 0.07, crown = h * (1.2 + 0.6 * r());
        if (!ok(x, y, 0.06, 0.12) || !free(x, y, crown / 2)) return false;
        placed.push({ x, y, r: crown / 2 });
        leafy(face, x, y, h, crown, { shrub: true, cards: 30 + r() * 10 });
        return true;
      }, 1.15);
      sample(reg.undergrowth, (x, y) => {
        const h = 0.05 + r() * 0.05, crown = h * (1.3 + 0.5 * r());
        if (!ok(x, y, 0.06, 0.1)) return false;
        leafy(face, x, y, h, crown, { shrub: true, cards: 22 + r() * 8 });
        return true;
      });
    }
  }

  const group = new THREE.Group();
  const needleMesh = foliageMesh(needles, needleTexture(), 1, { light: LOOK.conifer, tip: LOOK.coniferTip }, { droop: 0.012, flutter: 0.0015, body: 2 });
  const leafMesh = foliageMesh(leaves, leafTexture(), 4, { light: LOOK.leaf, tip: LOOK.leafTip }, { flutter: 0.004, body: 1 });
  const trunkM = trunkMesh(trunks);
  group.add(needleMesh, leafMesh, trunkM);
  return { group, casters: [needleMesh, leafMesh, trunkM], spots, plants, conifers, counts: { needles: needles.length, leaves: leaves.length, trunks: trunks.length } };
}
