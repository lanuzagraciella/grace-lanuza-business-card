// Three koi swimming just under the lake's surface: a kohaku (white with red),
// a showa (black with red and white) and a yamabuki (gold). Each follows its
// own slow loop round the pond, its body flexing in a wave that grows toward
// the tail; now and then one drifts to a near-stop before swimming on.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIGHT_GLSL, litMaterial, col } from './light.js';
import { LOOK } from './config.js';
import { LAKE, LAKE_LEVEL, HT } from './terrain.js';

const LEN = 0.11;   // a fish, nose to tail tip, in card units

// fish-local: x forward (head at +x), y left, z up; body length ≈ 1
function koiGeometry() {
  const parts = [];
  const tag = (g, fin) => {
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    g.setAttribute('aFin', new THREE.BufferAttribute(new Float32Array(n).fill(fin), 1));
    return g.index ? g.toNonIndexed() : g;
  };
  // body: a spindle, rounder at the head, tapering into the tail
  const body = new THREE.SphereGeometry(1, 28, 16);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * 0.5, y = p.getY(i), z = p.getZ(i);
    const taper = x < 0 ? Math.max(0.28, 1 + x * 1.35) : 1 - Math.pow(x / 0.5, 3) * 0.25;
    y *= 0.125 * taper; z *= 0.1 * taper;
    if (z < 0) z *= 0.8;                          // a flatter belly
    p.setXYZ(i, x, y, z);
  }
  body.computeVertexNormals();
  parts.push(tag(body, 0));
  // tail fin: a soft fan, forked, spread flat so it reads from above
  const tail = new THREE.Shape();
  tail.moveTo(-0.44, 0);
  tail.bezierCurveTo(-0.55, 0.06, -0.68, 0.2, -0.8, 0.22);
  tail.quadraticCurveTo(-0.72, 0.06, -0.7, 0.0);
  tail.quadraticCurveTo(-0.72, -0.06, -0.8, -0.22);
  tail.bezierCurveTo(-0.68, -0.2, -0.55, -0.06, -0.44, 0);
  parts.push(tag(new THREE.ShapeGeometry(tail, 10), 1));
  // pectoral fins: rounded paddles just behind the head
  for (const s of [-1, 1]) {
    const f = new THREE.Shape();
    f.moveTo(0.24, s * 0.09);
    f.quadraticCurveTo(0.2, s * 0.3, 0.06, s * 0.27);
    f.quadraticCurveTo(0.1, s * 0.15, 0.16, s * 0.08);
    const g = new THREE.ShapeGeometry(f, 8);
    g.translate(0, 0, -0.02);
    parts.push(tag(g, 1));
  }
  // dorsal fin: a low ridge along the back
  const d = new THREE.Shape();
  d.moveTo(0.18, 0); d.quadraticCurveTo(0.0, 0.07, -0.22, 0.01); d.lineTo(0.18, 0);
  const dg = new THREE.ShapeGeometry(d, 8);
  dg.rotateX(Math.PI / 2); dg.translate(0, 0, 0.085);
  parts.push(tag(dg, 1));
  // eyes
  for (const s of [-1, 1]) {
    const e = new THREE.SphereGeometry(0.018, 8, 6);
    e.translate(0.4, s * 0.075, 0.035);
    parts.push(tag(e, 2));
  }
  return mergeGeometries(parts.map((g) => { if (!g.attributes.normal) g.computeVertexNormals(); return g; }));
}

const vert = /* glsl */ `
uniform float uTime;
uniform float uLevel;
uniform float uLen;
in float aFin;
in vec4 aPath;     // loop centre xy, radii xy
in vec4 aMotion;   // speed (signed: direction), phase, pattern, size
out vec3 vCard;
out vec3 vN;
out vec2 vBody;
out float vFin;
out float vPattern;
vec2 pathAt(float th, vec4 P) {
  // a loop with a gentle figure-of-eight drift, so it never looks like a track
  return P.xy + vec2(P.z * cos(th), P.w * sin(th)) + vec2(0.06 * sin(2.0 * th + 1.3), 0.04 * cos(3.0 * th));
}
void main() {
  float spd = aMotion.x, ph = aMotion.y;
  // swim, slow to a near-stop now and then, swim on
  float t = uTime;
  float th = ph + spd * (t + 2.0 * sin(t * 0.21 + ph * 3.0) + 0.8 * sin(t * 0.53 + ph));
  vec2 here = pathAt(th, aPath);
  vec2 ahead = pathAt(th + sign(spd) * 0.02, aPath);
  vec2 dir = normalize(ahead - here + 1e-5);
  float pace = abs(spd) * (1.0 + 2.0 * 0.21 * cos(t * 0.21 + ph * 3.0) + 0.8 * 0.53 * cos(t * 0.53 + ph));
  vec3 p = position;
  // the swimming wave: stronger toward the tail, quicker when swimming harder
  float back = clamp(0.45 - p.x, 0.0, 1.3);
  float wave = sin(p.x * 7.5 - t * (5.0 + 14.0 * pace) + ph * 5.0);
  p.y += wave * 0.09 * back * back * (0.35 + 1.2 * pace);
  // a turn bends the whole body into the curve
  vec2 a2 = pathAt(th + sign(spd) * 0.06, aPath);
  float turn = (dir.x * (a2 - ahead).y - dir.y * (a2 - ahead).x) * 40.0;
  p.y += turn * p.x * p.x * 0.6;
  vBody = position.xy;
  vFin = aFin;
  vPattern = aMotion.z;
  p *= uLen * aMotion.w;
  mat2 R = mat2(dir.x, dir.y, -dir.y, dir.x);
  vec2 xy = here + R * p.xy;
  vec3 cardP = vec3(xy, uLevel + 0.0022 + p.z * 0.15);    // flattened just under the surface
  vCard = cardP;
  vec3 n = normal;
  vN = normalize(vec3(R * n.xy, n.z));
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(cardP, 1.0);
}`;
const frag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform float uTime;
uniform vec3 uWater;
in vec3 vCard;
in vec3 vN;
in vec2 vBody;
in float vFin;
in float vPattern;
out vec4 outColor;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  #ifndef DEPTH_PASS
  vec3 white = vec3(0.96, 0.94, 0.9), red = vec3(0.86, 0.27, 0.1), black = vec3(0.09, 0.08, 0.08), gold = vec3(0.95, 0.68, 0.18);
  vec2 q = vBody;
  float k = vPattern;
  vec3 c;
  if (k < 0.5) {            // kohaku: white with bold red patches along the back, a red cap on the head
    float n = vn(q * vec2(5.0, 9.0) + 3.0);
    float spots = smoothstep(0.48, 0.55, n) * smoothstep(0.11, 0.03, abs(q.y)) + smoothstep(0.3, 0.36, q.x) * smoothstep(0.08, 0.02, abs(q.y));
    c = mix(white, red, clamp(spots, 0.0, 1.0));
  } else if (k < 1.5) {     // showa: black ground with red and white
    float r = smoothstep(0.5, 0.56, vn(q * vec2(5.5, 8.0) + 11.0));
    float w = smoothstep(0.55, 0.6, vn(q * vec2(6.0, 9.0) + 27.0)) * (1.0 - r);
    c = mix(mix(black, red, r), white, w);
  } else {                  // yamabuki: solid gold, metallic
    c = gold * (0.9 + 0.2 * vn(q * 12.0));
  }
  if (vFin > 1.5) c = vec3(0.03);                         // eyes
  else if (vFin > 0.5) c = mix(c, white, 0.45);           // fins: thin and pale
  // under the surface: a little of the water's colour, more at the thin edges
  c = mix(c, uWater, vFin > 0.5 && vFin < 1.5 ? 0.45 : 0.3);
  lightAt = vCard;
  lightThrough = vFin > 0.5 ? 0.5 : 0.1;
  vec3 v = normalize(uCamCard - vCard);
  vec3 n = normalize(vN); if (n.z < 0.0) n = -n;
  vec3 colr = shade(n, c, v);
  if (k > 1.5) colr += vec3(1.0, 0.85, 0.5) * pow(max(dot(reflect(-uSunDir, n), v), 0.0), 20.0) * 0.35 * lightSun;
  // dappled light through the ripples
  colr *= 0.92 + 0.16 * vn(vCard.xy * 60.0 + uTime * 0.8);
  outColor = vec4(colr, 1.0);
  #endif
}`;

export function buildKoi() {
  const geo = koiGeometry();
  const fish = [
    // centre offset (in lake radii), loop radii (in lake radii), speed (sign = direction), pattern, size
    { o: [-0.1, 0.05], r: [0.5, 0.42], speed: 0.22, pattern: 0, size: 1.0, phase: 0.0 },
    { o: [0.12, -0.08], r: [0.38, 0.5], speed: -0.27, pattern: 1, size: 0.9, phase: 2.1 },
    { o: [0.0, 0.1], r: [0.6, 0.3], speed: 0.18, pattern: 2, size: 1.08, phase: 4.0 },
  ];
  const n = fish.length;
  const aPath = new Float32Array(n * 4), aMotion = new Float32Array(n * 4);
  fish.forEach((f, i) => {
    aPath.set([LAKE.x + f.o[0] * LAKE.rx, LAKE.y + f.o[1] * LAKE.ry, f.r[0] * LAKE.rx, f.r[1] * LAKE.ry], i * 4);
    aMotion.set([f.speed, f.phase, f.pattern, f.size], i * 4);
  });
  const ig = new THREE.InstancedBufferGeometry().copy(geo);
  ig.setAttribute('aPath', new THREE.InstancedBufferAttribute(aPath, 4));
  ig.setAttribute('aMotion', new THREE.InstancedBufferAttribute(aMotion, 4));
  ig.instanceCount = n;
  const mesh = new THREE.Mesh(ig, litMaterial({
    vertexShader: vert, fragmentShader: frag,
    uniforms: { uLevel: { value: HT + LAKE_LEVEL }, uLen: { value: LEN }, uWater: col(LOOK.water.shallow) },
  }));
  mesh.frustumCulled = false;
  return mesh;
}
