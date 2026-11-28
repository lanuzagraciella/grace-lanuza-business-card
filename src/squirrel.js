// A red squirrel on an outer branch of a conifer in the big wood above the lake.
// Built like the stag: simple shapes, coloured per part, lit by the shared light.
// It sits up and nibbles, flicks its bushy tail, and every so often scurries in
// along its branch, round the trunk and out along another, then back again.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIGHT_GLSL, litMaterial } from './light.js';

const S = 0.065;   // sitting height in card units: small beside the trees, but easy to spot
const D = (h) => new THREE.Color(h).convertLinearToSRGB();
const RUSSET = D('#b4552a'), DARKR = D('#7a3416'), BELLY = D('#efe1c8'), TUFT = D('#5e2610'),
  TAILC = D('#a5481f'), EYE = D('#120c0a'), NOSE = D('#3a221a');

// parts: 0 hindquarters · 1 upper body + head · 2 tail · 3 forepaws · 4 ears
function piece(geo, color, part, { belly = 0 } = {}) {
  geo.deleteAttribute('uv');
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.copy(color);
    // pale front/underside where the surface faces forward-down
    if (belly) c.lerp(BELLY, belly * THREE.MathUtils.smoothstep(g.attributes.normal.getX(i) * 0.8 - g.attributes.normal.getZ(i) * 0.6, 0.15, 0.7));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  return g;
}
const ell = (rx, ry, rz, x, y, z, seg = 16) => { const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)); g.scale(rx, ry, rz); g.translate(x, y, z); return g; };
function limb(a, b, r0, r1) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r1, r0, len, 8);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}

// sitting up, facing +x, z up; sitting height ≈ 1
function squirrelGeometry() {
  const P = [];
  const add = (g) => P.push(g);
  // haunches and hind feet
  add(piece(ell(0.22, 0.17, 0.17, -0.02, 0, 0.17), RUSSET, 0, { belly: 0.6 }));
  for (const s of [-1, 1]) add(piece(ell(0.13, 0.05, 0.035, 0.07, s * 0.11, 0.03), RUSSET, 0));
  // torso, leaning back a little as it sits up
  const torso = ell(0.15, 0.13, 0.25, 0, 0, 0); torso.rotateY(-0.3); torso.translate(0.06, 0, 0.42);
  add(piece(torso, RUSSET, 1, { belly: 1 }));
  // head, snout, nose, eyes, cheeks
  add(piece(ell(0.13, 0.1, 0.11, 0.13, 0, 0.73), RUSSET, 1, { belly: 0.6 }));
  add(piece(ell(0.08, 0.065, 0.06, 0.25, 0, 0.7), RUSSET, 1, { belly: 0.8 }));
  add(piece(ell(0.022, 0.026, 0.02, 0.32, 0, 0.71, 8), NOSE, 1));
  for (const s of [-1, 1]) {
    add(piece(ell(0.025, 0.02, 0.028, 0.2, s * 0.075, 0.77, 8), EYE, 1));
    // ears with their tufts
    add(piece(ell(0.035, 0.016, 0.07, 0.09, s * 0.065, 0.86, 10), RUSSET, 4));
    add(piece(ell(0.028, 0.02, 0.06, 0.085, s * 0.07, 0.93, 8), TUFT, 4));
    // forepaws held up to the mouth
    add(piece(limb([0.12, s * 0.07, 0.5], [0.25, s * 0.035, 0.62], 0.03, 0.022), RUSSET, 3, { belly: 0.6 }));
    add(piece(ell(0.032, 0.03, 0.03, 0.26, s * 0.03, 0.635, 8), DARKR, 3));
  }
  // the tail: a big bushy S, rising behind the back and curling over at the top
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18, 0, 0.12), new THREE.Vector3(-0.36, 0, 0.3), new THREE.Vector3(-0.34, 0, 0.58),
    new THREE.Vector3(-0.2, 0, 0.8), new THREE.Vector3(-0.17, 0, 0.98), new THREE.Vector3(-0.27, 0, 1.08),
  ]);
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const f = i / N, p = curve.getPoint(f);
    const r = 0.07 + 0.11 * Math.sin(Math.PI * Math.min(1, f * 1.15));
    add(piece(ell(r, r * 0.85, r, p.x, p.y, p.z, 12), TAILC.clone().lerp(DARKR, 0.25 * (1 - f)), 2));
  }
  const g = mergeGeometries(P);
  g.scale(S, S, S);
  return g;
}

const vert = /* glsl */ `
uniform float uTime;
uniform float uS;
uniform float uRun;      // 0 sitting up, 1 running
uniform float uNibble;   // 0..1 how busy with the nut
uniform float uFlick;    // tail flick, 0..1
uniform mat4 uToCard;
in vec3 aCol;
in float aPart;
out vec3 vCard;
out vec3 vN;
out vec3 vCol;
out vec3 vRest;
out float vPart;
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void main() {
  vec3 p = position / uS, n = normal;
  vRest = p;
  vec3 hip = vec3(0.0, 0.0, 0.2);
  if (aPart > 0.5 && aPart < 1.5 || aPart > 2.5) {
    // nibbling: quick little bobs of the head and paws
    vec3 neck = vec3(0.1, 0.0, 0.62);
    float bob = uNibble * (sin(uTime * 15.0) * 0.07 + sin(uTime * 4.0) * 0.04);
    if (aPart != 0.0 && p.z > 0.55) { mat3 R = rotY(bob); p = neck + R * (p - neck); n = R * n; }
    if (aPart > 2.5 && aPart < 3.5) {                    // paws drop forward when running
      vec3 sh = vec3(0.12, 0.0, 0.5);
      mat3 R = rotY(uRun * 1.2); p = sh + R * (p - sh); n = R * n;
    }
    // running: the upper body tips forward over the hips
    mat3 R = rotY(uRun * 1.15);
    p = hip + R * (p - hip); n = R * n;
  }
  if (aPart > 1.5 && aPart < 2.5) {
    // the tail: a slow sway, a sharp flick now and then, streamed out behind when running
    vec3 base = vec3(-0.18, 0.0, 0.12);
    float up = clamp((p.z - 0.1) / 1.0, 0.0, 1.0);
    float sway = sin(uTime * 1.7) * 0.06 + uFlick * sin(uTime * 22.0) * 0.35 * up;
    mat3 R = rotY(-uRun * 0.95) * rotX(sway * up);
    p = base + R * (p - base); n = R * n;
  }
  p *= uS;
  vec4 c = uToCard * vec4(p, 1.0);
  vCard = c.xyz;
  vN = normalize(mat3(uToCard) * n);
  vCol = aCol;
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
in float vPart;
out vec4 outColor;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  #ifndef DEPTH_PASS
  vec3 c = vCol;
  float fur = vn(vec2(vRest.x * 30.0 + vRest.y * 20.0, vRest.z * 90.0));
  c *= 0.9 + 0.2 * fur;
  lightAt = vCard;
  // the tail is all fluff: the sun glows through its edges
  lightThrough = vPart > 1.5 && vPart < 2.5 ? 0.45 : 0.08;
  vec3 v = normalize(uCamCard - vCard);
  vec3 n = normalize(vN);
  if (dot(n, v) < -0.2) n = -n;
  vec3 col = shade(n, c, v);
  col += c * 0.25 * pow(1.0 - max(dot(n, v), 0.0), 2.2) * lightSun;   // soft fur rim
  if (dot(vCol, vec3(1.0)) < 0.15) col += vec3(1.0) * pow(max(dot(reflect(-uSunDir, n), v), 0.0), 40.0) * 0.6 * lightSun;
  outColor = vec4(col, 1.0);
  #endif
}`;

// tree: { base, up, h, cr } from the forest builder (card space). toward: card xy it faces out to.
export function buildSquirrel(tree, toward) {
  const geo = squirrelGeometry();
  const uniforms = {
    uS: { value: S }, uRun: { value: 0 }, uNibble: { value: 1 }, uFlick: { value: 0 }, uToCard: { value: new THREE.Matrix4() },
  };
  const mesh = new THREE.Mesh(geo, litMaterial({ vertexShader: vert, fragmentShader: frag, uniforms }));
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;

  // ── the route: out along branch A ↔ in to the trunk, round it, out along branch B ──
  const up = tree.up.clone().normalize();
  const f = 0.42;                                           // where the branches are long and open
  const zOn = tree.h * (0.14 + 0.76 * f);
  const reach = (tree.cr / 2) * (1 - 0.8 * f);
  const trunkAt = tree.base.clone().addScaledVector(up, zOn);
  const flat = (v) => v.sub(up.clone().multiplyScalar(v.dot(up))).normalize();
  const dirA = flat(new THREE.Vector3(toward[0] - tree.base.x, toward[1] - tree.base.y, 0));
  const dirB = dirA.clone().applyAxisAngle(up, 1.9);
  const droop = Math.tan(THREE.MathUtils.degToRad(16));
  // the branches droop; sit on top of the needles, a little above the branch line
  const along = (dir, d) => trunkAt.clone().addScaledVector(dir, d).addScaledVector(up, -droop * d + 0.02);
  const pts = [along(dirA, reach * 1.05), along(dirA, reach * 0.35), along(dirA, 0.03)];
  for (let i = 1; i < 6; i++) pts.push(trunkAt.clone().addScaledVector(dirA.clone().applyAxisAngle(up, 1.9 * i / 6), 0.03).addScaledVector(up, 0.012 + 0.006 * Math.sin(Math.PI * i / 6)));
  pts.push(along(dirB, 0.03), along(dirB, reach * 0.35), along(dirB, reach * 0.9));
  const route = new THREE.CatmullRomCurve3(pts);
  const ROUTE_T = 1.7;                                      // seconds for a dash

  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  const side = new THREE.Vector3(), fwd = new THREE.Vector3();
  let flickUntil = 0, nextFlick = 1.5;
  const ease = (x) => x * x * (3 - 2 * x);
  function update(t, appear = 1) {
    mesh.visible = appear > 0.5;
    // 16 s cycle: sit at A · dash to B · sit at B · dash back
    const u = (t + 2) % 16;
    let s, run;
    if (u < 6.2) { s = 0; run = 0; }
    else if (u < 6.2 + ROUTE_T) { s = ease((u - 6.2) / ROUTE_T); run = 1; }
    else if (u < 14.3) { s = 1; run = 0; }
    else { s = 1 - ease(Math.min(1, (u - 14.3) / ROUTE_T)); run = 1; }
    const k = Math.min(0.999, Math.max(0.001, s));
    const pos = route.getPoint(k);
    const tan = route.getTangent(k);
    // when sitting it faces out along its branch; running, along the way it's going
    if (run) fwd.copy(tan).multiplyScalar(u < 14.3 ? 1 : -1);
    else fwd.copy(s < 0.5 ? dirA : dirB);
    flat(fwd);
    side.crossVectors(up, fwd).normalize();
    if (run) pos.addScaledVector(up, Math.abs(Math.sin(t * 17)) * 0.008);   // bounding
    m.makeBasis(fwd, side, up).setPosition(pos);
    m.multiply(new THREE.Matrix4().makeRotationZ(run ? 0 : Math.sin(t * 0.7) * 0.25));   // glances about while sitting
    mesh.matrix.copy(m);
    uniforms.uToCard.value.copy(m);
    // ease into and out of the running pose
    const target = run ? 1 : 0;
    uniforms.uRun.value += (target - uniforms.uRun.value) * 0.25;
    uniforms.uNibble.value = run ? 0 : (Math.sin(t * 0.9) > -0.3 ? 1 : 0);
    if (t > nextFlick) { flickUntil = t + 0.45; nextFlick = t + 2.5 + Math.random() * 4; }
    uniforms.uFlick.value = t < flickUntil ? 1 : 0;
  }
  update(0);
  return { mesh, update, seat: pts[0].clone() };
}
