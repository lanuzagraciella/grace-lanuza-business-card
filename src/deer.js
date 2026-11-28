// A stag standing in the meadow on the back of the card: branching antlers,
// russet coat with a fawn's rows of white spots along its back, grey throat,
// pale belly, dark lower legs. Built from simple shapes and lit by the shared
// light; its head turns now and then, its ears and tail flick.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIGHT_GLSL, litMaterial } from './light.js';
import { point, toCard } from './terrain.js';

const S = 0.3;                // shoulder height in card units (the whole card is 2 tall)
// display-space colours, like every other shader here
const D = (h) => new THREE.Color(h).convertLinearToSRGB();
const COAT = D('#8f5a36'), COAT_DARK = D('#5e3a22'), BELLY = D('#e3d2b5'), MANE = D('#6f6359'),
  FACE = D('#8a6a52'), MUZZLE = D('#b9a58f'), DARK = D('#1d1510'), LEG = D('#5a3a24'),
  EAR_IN = D('#cdb29c'), ANTLER = D('#a8977c'), ANTLER_TIP = D('#ece3d0');

// part: 0 body, 1 head + antlers (turns), 2 tail, 3/4 left/right ear
function piece(geo, color, part, { spots = 0, belly = 0, tint = null } = {}) {
  geo.deleteAttribute('uv');
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.copy(color);
    if (tint) tint(c, g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
    if (belly) c.lerp(BELLY, belly * THREE.MathUtils.smoothstep(-g.attributes.normal.getZ(i), 0.2, 0.8));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('aSpots', new THREE.BufferAttribute(new Float32Array(n).fill(spots), 1));
  return g;
}
const ell = (rx, ry, rz, x, y, z, seg = 20) => {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
  g.scale(rx, ry, rz); g.translate(x, y, z);
  return g;
};
function limb(a, b, r0, r1, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}
// a tapering branch along a list of points
function branch(pts, r0, r1, colorFn, part) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const f0 = i / (pts.length - 1), f1 = (i + 1) / (pts.length - 1);
    const ra = r0 + (r1 - r0) * f0, rb = r0 + (r1 - r0) * f1;
    out.push(piece(limb(pts[i], pts[i + 1], ra, rb, 7), colorFn(f1), part));
    if (i > 0) out.push(piece(ell(ra, ra, ra, ...pts[i], 8), colorFn(f0), part));  // smooth joints
  }
  out.push(piece(ell(r1 * 1.1, r1 * 1.1, r1 * 1.6, ...pts[pts.length - 1], 8), colorFn(1), part)); // rounded tip
  return out;
}

function stagGeometry() {
  const P = [];
  const add = (...g) => P.push(...g);
  // ── body (deer units: shoulder height 1, x forward, z up) ──
  const flankShade = (c, x, y, z) => c.lerp(COAT_DARK, THREE.MathUtils.smoothstep(z, 0.95, 1.05) * 0.35);
  add(piece(ell(0.44, 0.21, 0.23, 0, 0, 0.8), COAT, 0, { spots: 1, belly: 0.9, tint: flankShade }));
  add(piece(ell(0.25, 0.2, 0.26, 0.3, 0, 0.82), COAT, 0, { spots: 1, belly: 0.5, tint: flankShade }));
  add(piece(ell(0.26, 0.21, 0.25, -0.3, 0, 0.86), COAT, 0, { spots: 1, belly: 0.7, tint: flankShade }));
  // neck, with the grey mane underneath
  add(piece(limb([0.32, 0, 0.92], [0.55, 0, 1.33], 0.15, 0.085, 12), COAT, 1, {
    tint: (c, x, y, z) => c.lerp(MANE, THREE.MathUtils.smoothstep(x - z * 0.55, -0.32, -0.12) * 0.85),
  }));
  add(piece(ell(0.13, 0.1, 0.2, 0.4, 0, 1.0), MANE, 1));   // shaggy throat
  // head
  add(piece(ell(0.17, 0.1, 0.11, 0.62, 0, 1.4), FACE, 1));
  add(piece(ell(0.13, 0.068, 0.07, 0.76, 0, 1.35), MUZZLE, 1));
  add(piece(ell(0.035, 0.045, 0.03, 0.87, 0, 1.36, 10), DARK, 1));             // nose
  for (const s of [-1, 1]) {
    add(piece(ell(0.022, 0.018, 0.022, 0.68, s * 0.085, 1.44, 10), DARK, 1));  // eyes
    // ears, held out sideways
    const ear = ell(0.05, 0.016, 0.105, 0, 0, 0.1, 12); ear.rotateX(s * 1.15); ear.translate(0.56, s * 0.08, 1.48);
    add(piece(ear, FACE, s < 0 ? 3 : 4));
    const inner = ell(0.032, 0.006, 0.075, 0, 0, 0.1, 10); inner.rotateX(s * 1.15); inner.translate(0.575, s * 0.088, 1.485);
    add(piece(inner, EAR_IN, s < 0 ? 3 : 4));
  }
  // ── antlers: a main beam sweeping up and back, brow / bez / trez tines forward, a crown on top ──
  const ac = (f) => ANTLER.clone().lerp(ANTLER_TIP, Math.pow(f, 1.4));
  for (const s of [-1, 1]) {
    const Y = (v) => s * v;
    const beam = [[0.56, Y(0.06), 1.5], [0.53, Y(0.16), 1.68], [0.47, Y(0.27), 1.9], [0.42, Y(0.34), 2.12], [0.4, Y(0.36), 2.3]];
    add(...branch(beam, 0.034, 0.018, ac, 1));
    add(...branch([[0.555, Y(0.1), 1.58], [0.66, Y(0.14), 1.62], [0.75, Y(0.15), 1.7]], 0.02, 0.009, (f) => ac(0.4 + 0.6 * f), 1));   // brow
    add(...branch([[0.52, Y(0.19), 1.74], [0.62, Y(0.22), 1.84], [0.68, Y(0.23), 1.96]], 0.018, 0.008, (f) => ac(0.5 + 0.5 * f), 1)); // bez
    add(...branch([[0.45, Y(0.3), 1.98], [0.55, Y(0.33), 2.08], [0.6, Y(0.34), 2.2]], 0.016, 0.007, (f) => ac(0.6 + 0.4 * f), 1));   // trez
    add(...branch([[0.4, Y(0.36), 2.3], [0.36, Y(0.33), 2.42], [0.33, Y(0.3), 2.5]], 0.014, 0.006, (f) => ac(0.8 + 0.2 * f), 1));   // crown
    add(...branch([[0.41, Y(0.36), 2.28], [0.48, Y(0.42), 2.4], [0.5, Y(0.45), 2.48]], 0.013, 0.006, (f) => ac(0.8 + 0.2 * f), 1));
    add(piece(ell(0.04, 0.04, 0.025, 0.56, Y(0.06), 1.49, 10), COAT_DARK, 1));   // burr at the base
  }
  // ── legs: haunch, hock / knee, slim dark cannon, black hooves ──
  const legTint = (c, x, y, z) => c.lerp(LEG, THREE.MathUtils.smoothstep(z, 0.62, 0.3));
  for (const y of [-0.11, 0.11]) {
    // front
    add(piece(limb([0.3, y, 0.74], [0.32, y, 0.42], 0.075, 0.05, 10), COAT, 0, { tint: legTint }));
    add(piece(ell(0.045, 0.045, 0.05, 0.32, y, 0.42, 10), LEG, 0));
    add(piece(limb([0.32, y, 0.42], [0.3, y, 0.06], 0.036, 0.03, 8), LEG, 0, { tint: (c) => c.lerp(DARK, 0.25) }));
    add(piece(limb([0.3, y, 0.0], [0.31, y, 0.07], 0.038, 0.032, 8), DARK, 0));
    // hind: thick haunch angling back to the hock
    add(piece(ell(0.14, 0.09, 0.2, -0.32, y * 1.05, 0.72), COAT, 0, { belly: 0.3 }));
    add(piece(limb([-0.33, y, 0.68], [-0.22, y, 0.4], 0.075, 0.045, 10), COAT, 0, { tint: legTint }));
    add(piece(ell(0.042, 0.042, 0.05, -0.22, y, 0.4, 10), LEG, 0));
    add(piece(limb([-0.22, y, 0.4], [-0.29, y, 0.06], 0.034, 0.029, 8), LEG, 0, { tint: (c) => c.lerp(DARK, 0.25) }));
    add(piece(limb([-0.29, y, 0.0], [-0.28, y, 0.07], 0.037, 0.031, 8), DARK, 0));
  }
  // tail
  add(piece(ell(0.04, 0.035, 0.08, -0.55, 0, 0.93, 10), COAT_DARK, 2, { belly: 1 }));
  const g = mergeGeometries(P);
  g.scale(S, S, S);
  return g;
}

const vert = /* glsl */ `
uniform float uTime;
uniform float uGrowP;
uniform float uS;
uniform mat4 uToCard;
in vec3 aCol;
in float aPart;
in float aSpots;
out vec3 vCard;
out vec3 vN;
out vec3 vCol;
out vec3 vLocal;
out float vSpots;
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
void main() {
  vec3 p = position / uS, n = normal;      // work in deer units
  float look = sin(uTime * 0.3) * 0.4 * smoothstep(0.2, 0.8, sin(uTime * 0.11) * 0.5 + 0.5);
  float nod = 0.1 * smoothstep(0.85, 1.0, sin(uTime * 0.19 + 1.0));
  mat3 H = rotZ(look) * rotY(nod);
  vec3 neck = vec3(0.36, 0.0, 0.95);
  if (aPart > 2.5) {             // ears flick, then follow the head
    float side = aPart > 3.5 ? 1.0 : -1.0;
    vec3 piv = vec3(0.56, side * 0.08, 1.48);
    mat3 R = rotX(side * 0.5 * pow(max(sin(uTime * 2.3 + side * 1.7), 0.0), 18.0));
    p = piv + R * (p - piv); n = R * n;
    p = neck + H * (p - neck); n = H * n;
  } else if (aPart > 1.5) {      // tail
    vec3 piv = vec3(-0.52, 0.0, 0.98);
    mat3 R = rotX(0.6 * pow(max(sin(uTime * 1.6), 0.0), 12.0));
    p = piv + R * (p - piv); n = R * n;
  } else if (aPart > 0.5) {      // head, neck, antlers
    p = neck + H * (p - neck); n = H * n;
  }
  vLocal = p;
  p *= uS * uGrowP;
  vec4 c = uToCard * vec4(p, 1.0);
  vCard = c.xyz;
  vN = normalize(mat3(uToCard) * n);
  vCol = aCol;
  vSpots = aSpots;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const frag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
in vec3 vCard;
in vec3 vN;
in vec3 vCol;
in vec3 vLocal;
in float vSpots;
out vec4 outColor;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  #ifndef DEPTH_PASS
  vec3 c = vCol;
  // a fawn's coat: rows of small white spots running along the back and down the flanks
  if (vSpots > 0.5) {
    float side = abs(vLocal.y);
    float around = atan(side, vLocal.z - 0.78);          // 0 on the spine, larger down the flank
    vec2 q = vec2(vLocal.x * 11.0, around * 7.5);
    q.x += floor(q.y) * 0.5;                              // offset alternate rows
    vec2 id = floor(q), f = fract(q) - 0.5;
    vec2 o = (vec2(h21(id), h21(id + 7.0)) - 0.5) * 0.35;
    float d = length((f - o) * vec2(1.0, 1.25));
    float rad = 0.16 + 0.08 * h21(id + 3.0);
    float zone = (1.0 - smoothstep(0.9, 1.25, around)) * step(0.06, around) * step(0.28, h21(id + 11.0));
    zone *= smoothstep(-0.5, -0.35, vLocal.x) * (1.0 - smoothstep(0.38, 0.48, vLocal.x));
    c = mix(c, vec3(0.94, 0.9, 0.82), (1.0 - smoothstep(rad - 0.05, rad, d)) * zone);
  }
  lightAt = vCard;
  lightThrough = 0.06;
  vec3 v = normalize(uCamCard - vCard);
  vec3 n = normalize(vN);
  if (dot(n, v) < -0.2) n = -n;
  vec3 col = shade(n, c, v);
  col += c * 0.18 * pow(1.0 - max(dot(n, v), 0.0), 2.5) * lightSun;   // soft fur rim
  outColor = vec4(col, 1.0);
  #endif
}`;

export const DEER_SPOT = [0.6, 0.72];   // as-seen uv on the back

export function buildFawn(growth) {
  const geo = stagGeometry();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, null);
  const [x, y] = toCard('back', DEER_SPOT);
  mesh.position.copy(point('back', x, y));
  // stand on the back face (local up → card −z), turned three-quarters toward the viewer
  mesh.quaternion.setFromEuler(new THREE.Euler(Math.PI, 0, 0.75));
  mesh.updateMatrix();
  mesh.material = litMaterial({
    vertexShader: vert, fragmentShader: frag,
    uniforms: { uGrowP: growth, uS: { value: S }, uToCard: { value: mesh.matrix.clone() } },
  });
  mesh.frustumCulled = false;
  return { mesh, x, y, r: 0.3 };
}
