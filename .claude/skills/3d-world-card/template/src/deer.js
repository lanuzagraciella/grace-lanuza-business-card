// A stag grazing in the meadow on the back of the card.
// Branching antlers, russet coat with a fawn's rows of white spots along its
// back, grey throat, pale belly and rump, dark lower legs.
// It lowers its head into the grass to graze, lifts it with a tuft hanging from
// its mouth and chews it down, looks around, then grazes again. Ears and tail flick.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIGHT_GLSL, litMaterial } from './light.js';
import { point, toCard } from './terrain.js';

const S = 0.3;                // shoulder height in card units (the whole card is 2 tall)
const D = (h) => new THREE.Color(h).convertLinearToSRGB();    // display-space colours
const COAT = D('#7f5539'), COAT_DARK = D('#4f3321'), BELLY = D('#e2d1b4'), MANE = D('#6c6058'),
  FACE = D('#86654c'), MUZZLE = D('#957c66'), CHIN = D('#e9e0d0'), DARK = D('#17110d'), LEG = D('#55381f'),
  EAR_IN = D('#cbb09a'), ANTLER = D('#6f5f4b'), ANTLER_TIP = D('#d8ccb4'), RUMP = D('#e8dcc6'), GRASS = D('#7d9a45');

// parts: 0 body · 1 head · 2 tail · 3/4 ears · 5 lower jaw · 6 grass tuft · 7 neck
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
const ell = (rx, ry, rz, x, y, z, seg = 22) => {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
  g.scale(rx, ry, rz); g.translate(x, y, z);
  return g;
};
function limb(a, b, r0, r1, seg = 10) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 3, false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}
function branch(pts, r0, r1, colorFn, part) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const f0 = i / (pts.length - 1), f1 = (i + 1) / (pts.length - 1);
    const ra = r0 + (r1 - r0) * f0, rb = r0 + (r1 - r0) * f1;
    out.push(piece(limb(pts[i], pts[i + 1], ra, rb, 7), colorFn(f1), part));
    if (i > 0) out.push(piece(ell(ra, ra, ra, ...pts[i], 8), colorFn(f0), part));
  }
  out.push(piece(ell(r1 * 1.1, r1 * 1.1, r1 * 1.6, ...pts[pts.length - 1], 8), colorFn(1), part));
  return out;
}

function stagGeometry() {
  const P = [];
  const add = (...g) => P.push(...g);
  const ss = THREE.MathUtils.smoothstep;
  // ── body (deer units: shoulder height 1, x forward, z up) ──
  const dorsal = (c, x, y, z) => c.lerp(COAT_DARK, ss(z, 0.96, 1.06) * 0.45);
  add(piece(ell(0.52, 0.205, 0.235, -0.02, 0, 0.81), COAT, 0, { spots: 1, belly: 0.9, tint: dorsal }));
  add(piece(ell(0.3, 0.16, 0.13, 0.02, 0, 0.67), COAT, 0, { belly: 1 }));                   // belly
  add(piece(ell(0.24, 0.185, 0.25, 0.28, 0, 0.8), COAT, 0, { spots: 1, belly: 0.5, tint: dorsal }));
  for (const s of [-1, 1]) add(piece(ell(0.13, 0.05, 0.11, 0.26, s * 0.13, 0.86), COAT, 0, { spots: 1, tint: dorsal })); // shoulder blades
  add(piece(ell(0.25, 0.195, 0.23, -0.3, 0, 0.85), COAT, 0, { spots: 1, belly: 0.7, tint: dorsal }));
  // pale rump patch round the tail
  add(piece(ell(0.06, 0.12, 0.12, -0.52, 0, 0.87), RUMP, 0, { tint: (c, x, y, z) => c.lerp(COAT, ss(Math.abs(y), 0.03, 0.1) * 0.85 + ss(-x, 0.5, 0.56) * 0) }));
  // ── neck (part 7) with the grey mane underneath ──
  add(piece(limb([0.24, 0, 0.84], [0.6, 0, 1.36], 0.18, 0.085, 14), COAT, 7, {
    tint: (c, x, y, z) => c.lerp(MANE, ss(x - z * 0.69, -0.33, -0.22) * 0.85),
  }));
  add(piece(ell(0.2, 0.17, 0.2, 0.32, 0, 0.92), COAT, 0, { belly: 0.3, tint: (c, x, y, z) => c.lerp(MANE, ss(x, 0.38, 0.5) * 0.5) }));  // where the neck meets the chest
  // ── head (part 1): skull, tapered snout, nose; lower jaw (part 5) ──
  add(piece(ell(0.135, 0.095, 0.105, 0.64, 0, 1.43), FACE, 1));
  add(piece(limb([0.66, 0, 1.41], [0.84, 0, 1.36], 0.075, 0.045, 12), MUZZLE, 1, { tint: (c, x) => c.lerp(FACE, ss(x, 0.78, 0.68) * 0.6) }));
  add(piece(ell(0.045, 0.043, 0.032, 0.845, 0, 1.355, 12), MUZZLE, 1));
  add(piece(ell(0.032, 0.042, 0.026, 0.88, 0, 1.365, 10), DARK, 1));                           // nose
  add(piece(limb([0.62, 0, 1.345], [0.83, 0, 1.31], 0.05, 0.028, 10), MUZZLE, 5, { tint: (c, x, y, z) => c.lerp(CHIN, ss(-y * y * 400 + (1.33 - z) * 30, 0.2, 0.8) * 0.6) }));               // lower jaw
  add(piece(ell(0.06, 0.05, 0.03, 0.66, 0, 1.33, 12), FACE, 5));
  add(piece(ell(0.03, 0.03, 0.018, 0.8, 0, 1.302, 10), CHIN, 5));                              // white chin
  for (const s of [-1, 1]) {
    add(piece(ell(0.02, 0.016, 0.02, 0.695, s * 0.083, 1.455, 10), DARK, 1));                  // eyes
    add(piece(ell(0.026, 0.008, 0.012, 0.695, s * 0.079, 1.476, 8), COAT_DARK, 1));            // brow
    const ear = ell(0.05, 0.016, 0.105, 0, 0, 0.1, 12); ear.rotateX(s * 1.15); ear.translate(0.56, s * 0.08, 1.48);
    add(piece(ear, FACE, s < 0 ? 3 : 4));
    const inner = ell(0.032, 0.006, 0.075, 0, 0, 0.1, 10); inner.rotateX(s * 1.15); inner.translate(0.575, s * 0.088, 1.485);
    add(piece(inner, EAR_IN, s < 0 ? 3 : 4));
  }
  // ── antlers ──
  const ac = (f) => ANTLER.clone().lerp(ANTLER_TIP, Math.pow(f, 1.4));
  for (const s of [-1, 1]) {
    const Y = (v) => s * v;
    add(...branch([[0.56, Y(0.06), 1.5], [0.53, Y(0.16), 1.68], [0.47, Y(0.27), 1.9], [0.42, Y(0.34), 2.12], [0.4, Y(0.36), 2.3]], 0.024, 0.011, ac, 1));
    add(...branch([[0.555, Y(0.1), 1.58], [0.66, Y(0.14), 1.62], [0.75, Y(0.15), 1.7]], 0.014, 0.005, (f) => ac(0.4 + 0.6 * f), 1));
    add(...branch([[0.52, Y(0.19), 1.74], [0.62, Y(0.22), 1.84], [0.68, Y(0.23), 1.96]], 0.013, 0.005, (f) => ac(0.5 + 0.5 * f), 1));
    add(...branch([[0.45, Y(0.3), 1.98], [0.55, Y(0.33), 2.08], [0.6, Y(0.34), 2.2]], 0.012, 0.005, (f) => ac(0.6 + 0.4 * f), 1));
    add(...branch([[0.4, Y(0.36), 2.3], [0.36, Y(0.33), 2.42], [0.33, Y(0.3), 2.5]], 0.011, 0.004, (f) => ac(0.8 + 0.2 * f), 1));
    add(...branch([[0.41, Y(0.36), 2.28], [0.48, Y(0.42), 2.4], [0.5, Y(0.45), 2.48]], 0.01, 0.004, (f) => ac(0.8 + 0.2 * f), 1));
    add(piece(ell(0.04, 0.04, 0.025, 0.56, Y(0.06), 1.49, 10), COAT_DARK, 1));
  }
  // ── a tuft of grass in the mouth (part 6), hanging from both corners ──
  const r = (() => { let a = 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
  for (let i = 0; i < 9; i++) {
    const y = (r() - 0.5) * 0.08, x0 = 0.8 + (r() - 0.5) * 0.03;
    const end = [x0 + 0.02 + r() * 0.06, y * 2.5 + (r() - 0.5) * 0.12, 1.3 - 0.12 - r() * 0.12];
    const mid = [(x0 + end[0]) / 2 + 0.02, (y + end[1]) / 2, 1.3 - 0.04];
    add(piece(limb([x0, y, 1.31], mid, 0.0065, 0.005, 5), GRASS, 6));
    add(piece(limb(mid, end, 0.005, 0.0015, 5), GRASS.clone().lerp(D('#a9b85e'), 0.5), 6));
  }
  // ── legs: haunch, knee / hock, slim dark cannon, black hooves ──
  const legTint = (c, x, y, z) => c.lerp(LEG, ss(z, 0.62, 0.3));
  for (const y of [-0.11, 0.11]) {
    add(piece(limb([0.3, y, 0.76], [0.32, y, 0.42], 0.08, 0.05, 10), COAT, 0, { tint: legTint }));
    add(piece(ell(0.045, 0.045, 0.05, 0.32, y, 0.42, 10), LEG, 0));
    add(piece(limb([0.32, y, 0.42], [0.3, y, 0.07], 0.036, 0.03, 8), LEG, 0, { tint: (c) => c.lerp(DARK, 0.25) }));
    add(piece(ell(0.034, 0.034, 0.04, 0.3, y, 0.08, 8), LEG, 0));                                // fetlock
    add(piece(limb([0.31, y, 0.0], [0.305, y, 0.075], 0.04, 0.033, 8), DARK, 0));
    add(piece(ell(0.15, 0.09, 0.22, -0.32, y * 1.05, 0.72), COAT, 0, { belly: 0.3 }));            // haunch
    add(piece(limb([-0.33, y, 0.68], [-0.22, y, 0.4], 0.08, 0.045, 10), COAT, 0, { tint: legTint }));
    add(piece(ell(0.042, 0.042, 0.05, -0.22, y, 0.4, 10), LEG, 0));
    add(piece(limb([-0.22, y, 0.4], [-0.29, y, 0.07], 0.034, 0.029, 8), LEG, 0, { tint: (c) => c.lerp(DARK, 0.25) }));
    add(piece(ell(0.033, 0.033, 0.04, -0.29, y, 0.08, 8), LEG, 0));
    add(piece(limb([-0.29, y, 0.0], [-0.285, y, 0.075], 0.038, 0.031, 8), DARK, 0));
  }
  add(piece(ell(0.04, 0.035, 0.08, -0.55, 0, 0.93, 10), COAT_DARK, 2, { belly: 1 }));             // tail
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
out vec3 vRest;
out float vSpots;
out float vPart;
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
void main() {
  vec3 p = position / uS, n = normal;      // deer units
  vRest = p;
  // ── the grazing cycle (14 s) ──
  float u = mod(uTime + 3.0, 14.0);
  float graze = u < 9.0 ? 1.0 - smoothstep(5.0, 6.2, u) : smoothstep(12.8, 14.0, u);
  float nibble = graze * (sin(uTime * 3.1) * 0.05 + sin(uTime * 7.3) * 0.02);
  float tuft = smoothstep(5.3, 5.9, u) * (1.0 - smoothstep(11.0, 12.0, u));
  float chewing = smoothstep(5.6, 6.2, u) * (1.0 - smoothstep(11.6, 12.2, u));
  float jaw = chewing * (0.5 + 0.5 * sin(uTime * 8.5)) * 0.17;
  float look = (1.0 - graze) * (sin(uTime * 0.45) * 0.35 + sin(uTime * 0.17) * 0.15);
  float neckPitch = 1.15 * graze + nibble;
  float headPitch = 0.55 * graze;
  vec3 N = vec3(0.34, 0.0, 0.92), J = vec3(0.6, 0.0, 1.36), K = vec3(0.62, 0.0, 1.35);

  if (aPart > 0.5 && aPart != 2.0) {
    if (aPart > 2.5 && aPart < 4.5) {                       // ears flick
      float side = aPart > 3.5 ? 1.0 : -1.0;
      vec3 piv = vec3(0.56, side * 0.08, 1.48);
      mat3 R = rotX(side * 0.5 * pow(max(sin(uTime * 2.3 + side * 1.7), 0.0), 18.0));
      p = piv + R * (p - piv); n = R * n;
    }
    if (aPart > 5.5 && aPart < 6.5) {                       // the tuft: shrinks as it's chewed down
      float k = tuft * (1.0 - 0.55 * smoothstep(6.0, 11.0, u));
      vec3 mouth = vec3(0.8, 0.0, 1.31);
      p = mouth + (p - mouth) * max(k, 0.001);
      p.y += sin(uTime * 8.5 + p.z * 30.0) * 0.006 * chewing;
    }
    if (aPart > 4.5 && aPart < 6.5) {                       // jaw (and the tuft it holds) opens and closes
      mat3 R = rotY(jaw);
      p = K + R * (p - K); n = R * n;
    }
    if (aPart < 6.5) {                                      // the head bends at the top of the neck
      mat3 R = rotY(headPitch);
      p = J + R * (p - J); n = R * n;
    }
    // the neck lowers to the grass: it bends gradually along its length, staying joined at the shoulders
    float w = 1.0;
    if (aPart > 6.5) {
      vec3 B = vec3(0.24, 0.0, 0.84);
      vec3 ax = J - B;
      w = smoothstep(0.0, 1.0, clamp(dot(p - B, ax) / dot(ax, ax), 0.0, 1.0));
    }
    mat3 R = rotZ(look * w) * rotY(neckPitch * w);
    p = N + R * (p - N); n = R * n;
  } else if (aPart == 2.0) {
    vec3 piv = vec3(-0.52, 0.0, 0.98);
    mat3 R = rotX(0.6 * pow(max(sin(uTime * 1.6), 0.0), 12.0));
    p = piv + R * (p - piv); n = R * n;
  } else {
    p.z += sin(uTime * 1.6) * 0.004 * smoothstep(0.6, 0.9, p.z);   // breathing
  }
  p *= uS * uGrowP;
  vec4 c = uToCard * vec4(p, 1.0);
  vCard = c.xyz;
  vN = normalize(mat3(uToCard) * n);
  vCol = aCol;
  vSpots = aSpots;
  vPart = aPart;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const frag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
in vec3 vCard;
in vec3 vN;
in vec3 vCol;
in vec3 vRest;
in float vSpots;
in float vPart;
out vec4 outColor;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  #ifndef DEPTH_PASS
  vec3 c = vCol;
  bool fur = vPart < 1.5 || vPart > 6.5 || (vPart > 1.5 && vPart < 4.5);
  if (fur) {
    // fur grain: fine streaks running back along the body, and a broader mottle
    float grain = vn(vec2(vRest.x * 60.0 + vRest.y * 40.0, (vRest.z + abs(vRest.y)) * 260.0));
    float mott = vn(vRest.xz * 5.0 + vRest.y * 3.0);
    c *= 0.95 + 0.07 * grain + 0.1 * (mott - 0.5);
  }
  if (vSpots > 0.5) {
    // a fawn's coat: rows of small white spots along the back and down the flanks
    float side = abs(vRest.y);
    float around = atan(side, vRest.z - 0.78);
    vec2 q = vec2(vRest.x * 11.0, around * 7.5);
    q.x += floor(q.y) * 0.5;
    vec2 id = floor(q), f = fract(q) - 0.5;
    vec2 o = (vec2(h21(id), h21(id + 7.0)) - 0.5) * 0.35;
    float d = length((f - o) * vec2(1.0, 1.25));
    float rad = 0.15 + 0.08 * h21(id + 3.0);
    float zone = (1.0 - smoothstep(0.9, 1.25, around)) * step(0.06, around) * step(0.28, h21(id + 11.0));
    zone *= smoothstep(-0.5, -0.35, vRest.x) * (1.0 - smoothstep(0.38, 0.48, vRest.x));
    c = mix(c, vec3(0.93, 0.89, 0.81), (1.0 - smoothstep(rad - 0.06, rad, d)) * zone);
  }
  lightAt = vCard;
  lightThrough = vPart > 5.5 && vPart < 6.5 ? 0.5 : (vPart > 2.5 && vPart < 4.5 ? 0.35 : 0.05);
  vec3 v = normalize(uCamCard - vCard);
  vec3 n = normalize(vN);
  if (dot(n, v) < -0.2) n = -n;
  vec3 col = shade(n, c, v);
  col += c * 0.2 * pow(1.0 - max(dot(n, v), 0.0), 2.5) * lightSun;                 // soft fur rim
  // wet glint on the eyes and nose
  if (dot(vCol, vec3(1.0)) < 0.2) col += vec3(1.0) * pow(max(dot(reflect(-uSunDir, n), v), 0.0), 40.0) * 0.6 * lightSun;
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
  mesh.quaternion.setFromEuler(new THREE.Euler(Math.PI, 0, 0.75));
  mesh.updateMatrix();
  mesh.material = litMaterial({
    vertexShader: vert, fragmentShader: frag,
    uniforms: { uGrowP: growth, uS: { value: S }, uToCard: { value: mesh.matrix.clone() } },
  });
  mesh.frustumCulled = false;
  return { mesh, x, y, r: 0.3 };
}
