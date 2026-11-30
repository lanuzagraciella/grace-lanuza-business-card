// One butterfly drifting over the front meadow. It hops from flower to flower:
// a wandering, fluttering flight of a few seconds, then a rest on a flower
// head with its wings slowly opening and closing, then on to the next.
// The wings are a painted canvas (orange with black veins and a dotted black
// border), flapped in the vertex shader; the route is worked out on the CPU
// so it can follow the ground.
import * as THREE from 'three';
import { LIGHT_GLSL, litMaterial } from './light.js';
import { HT, height, inLake } from './terrain.js';

const SPAN = 0.1;            // wingspan in card units
const FLY = 6.5, REST = 3.2; // seconds per hop

function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

// the left wing pair, painted with the body root at the left edge (u=0) and
// forward at the top (v=1)
function wingTexture() {
  const N = 256, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const fore = new Path2D(), hind = new Path2D();
  fore.moveTo(4, 118);
  fore.bezierCurveTo(60, 70, 150, 18, 236, 22);
  fore.bezierCurveTo(250, 40, 238, 80, 214, 112);
  fore.bezierCurveTo(170, 132, 90, 138, 4, 140);
  fore.closePath();
  hind.moveTo(4, 132);
  hind.bezierCurveTo(90, 126, 168, 138, 182, 172);
  hind.bezierCurveTo(186, 214, 140, 246, 92, 244);
  hind.bezierCurveTo(50, 240, 16, 196, 4, 150);
  hind.closePath();
  for (const [p, root, tip] of [[hind, '#e07a1c', '#f2a23a'], [fore, '#d96512', '#f5a534']]) {
    g.save();
    g.clip(p);
    const grad = g.createRadialGradient(0, 132, 10, 0, 132, 240);
    grad.addColorStop(0, '#3a2010'); grad.addColorStop(0.12, root); grad.addColorStop(0.75, tip); grad.addColorStop(1, '#f6b648');
    g.fillStyle = grad;
    g.fillRect(0, 0, N, N);
    // veins, fanning out from the root
    g.strokeStyle = 'rgba(20,12,8,0.85)';
    g.lineWidth = 3.2;
    const fan = p === fore ? [-62, -48, -36, -24, -12, -2] : [6, 18, 32, 46, 60, 74];
    for (const deg of fan) {
      const a = deg * Math.PI / 180;
      g.beginPath(); g.moveTo(4, 132);
      g.quadraticCurveTo(110 * Math.cos(a * 0.8), 132 + 110 * Math.sin(a * 0.8), 260 * Math.cos(a), 132 + 260 * Math.sin(a));
      g.stroke();
    }
    // the black border, with two rows of white dots in it
    g.lineWidth = 26; g.strokeStyle = '#140c08'; g.stroke(p);
    g.fillStyle = '#fbf6ea';
    g.restore();
  }
  // white dots along the borders (sampled just inside each outline)
  g.fillStyle = '#fbf6ea';
  const dots = (pts, r) => { for (const [x, y] of pts) { g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); } };
  dots([[228, 30], [222, 50], [214, 72], [200, 94], [184, 112], [160, 124], [132, 130], [204, 38], [186, 30], [166, 30]], 3.4);
  dots([[176, 176], [172, 198], [158, 220], [136, 236], [112, 238], [88, 236], [60, 224]], 3.2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function butterflyGeometry() {
  // wings: a quad per side, u out from the body, v along it
  const wing = (s) => {
    const g = new THREE.PlaneGeometry(1, 1, 6, 6);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      p.setXYZ(i, (v - 0.5) * 0.5, s * u * 0.5, 0);
    }
    g.setAttribute('aWing', new THREE.BufferAttribute(new Float32Array(p.count).fill(s), 1));
    g.computeVertexNormals();
    return g.toNonIndexed();
  };
  const body = new THREE.SphereGeometry(1, 10, 6);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setXYZ(i, x * 0.2 - 0.02, p.getY(i) * 0.026 * (x > 0.5 ? 1.25 : 1), p.getZ(i) * 0.026);
  }
  body.computeVertexNormals();
  const uv = body.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.1, 0.48);   // an opaque bit of the wing, for the shadow pass
  body.setAttribute('aWing', new THREE.BufferAttribute(new Float32Array(p.count), 1));
  // antennae: two thin slivers
  const parts = [wing(1), wing(-1), body.toNonIndexed()];
  for (const s of [-1, 1]) {
    const a = new THREE.CylinderGeometry(0.004, 0.004, 0.16, 3);
    a.rotateZ(-Math.PI / 2 + 0.5); a.rotateX(s * 0.45); a.translate(0.24, s * 0.035, 0.04);
    const u2 = a.attributes.uv; for (let i = 0; i < u2.count; i++) u2.setXY(i, 0.1, 0.48);
    a.setAttribute('aWing', new THREE.BufferAttribute(new Float32Array(a.attributes.position.count), 1));
    parts.push(a.toNonIndexed());
  }
  const merged = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'aWing']) {
    const arrs = parts.map((g) => g.attributes[name].array);
    const size = parts[0].attributes[name].itemSize;
    const out = new Float32Array(arrs.reduce((n, a) => n + a.length, 0));
    let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; }
    merged.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  return merged;
}

const vert = /* glsl */ `
uniform float uFlap;
uniform float uS;
uniform mat4 uToCard;
in float aWing;
out vec2 vUv;
out vec3 vCard;
out vec3 vN;
out float vWing;
void main() {
  vec3 p = position;
  vec3 n = normal;
  if (abs(aWing) > 0.5) {
    // the wings hinge on the body axis; the hind wings trail the beat a little
    float a = uFlap - (p.x < 0.0 ? 0.12 : 0.0);
    float r = abs(p.y), s = sign(aWing);
    p.y = s * r * cos(a);
    p.z = r * sin(a);
    n = vec3(0.0, -s * sin(a), cos(a));
  }
  p *= uS;
  vec4 c = uToCard * vec4(p, 1.0);
  vCard = c.xyz;
  vN = normalize(mat3(uToCard) * n);
  vUv = uv;
  vWing = aWing;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const frag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform sampler2D uMap;
in vec2 vUv;
in vec3 vCard;
in vec3 vN;
in float vWing;
out vec4 outColor;
void main() {
  #ifndef DEPTH_PASS
  bool wing = abs(vWing) > 0.5;
  vec4 tx = texture(uMap, vUv);
  if (wing && tx.a < 0.5) discard;
  vec3 c = wing ? tx.rgb : vec3(0.07, 0.05, 0.04);
  lightAt = vCard;
  lightThrough = wing ? 0.7 : 0.0;
  lightThroughTint = vec3(1.0, 0.7, 0.3);
  vec3 v = normalize(uCamCard - vCard);
  vec3 n = normalize(vN);
  if (dot(n, v) < 0.0) n = -n;
  outColor = vec4(shade(n, c, v), 1.0);
  #endif
}`;

// rests: flower heads on the front ({ top: Vector3 }); trees: { x, y, r } to steer round
export function buildButterfly(rests, trees = []) {
  const tex = wingTexture();
  const uniforms = { uMap: { value: tex }, uFlap: { value: 0 }, uS: { value: SPAN }, uToCard: { value: new THREE.Matrix4() } };
  const mesh = new THREE.Mesh(butterflyGeometry(), litMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, alphaMap: true }));
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;

  // a walk of flower-to-flower hops, each a short way from the last, never through a wood
  const pool = rests.filter((f) => !inLake(f.top.x, f.top.y, 0.15));
  const clear = (a, b) => {
    for (let k = 1; k < 8; k++) {
      const x = a.x + (b.x - a.x) * k / 8, y = a.y + (b.y - a.y) * k / 8;
      for (const t of trees) if (Math.hypot(x - t.x, y - t.y) < t.r + 0.04) return false;
    }
    return true;
  };
  const r = rng(29);
  const route = [pool[Math.floor(r() * pool.length)]];
  while (route.length < 400 && pool.length) {
    const a = route[route.length - 1].top;
    let pick = null;
    for (let tries = 0; tries < 60 && !pick; tries++) {
      const c = pool[Math.floor(r() * pool.length)];
      const d = Math.hypot(c.top.x - a.x, c.top.y - a.y);
      if (d > 0.35 && d < 1.0 && clear(a, c.top)) pick = c;
    }
    route.push(pick || pool[Math.floor(r() * pool.length)]);
  }

  const HOP = FLY + REST;
  const pos = new THREE.Vector3(), ahead = new THREE.Vector3();
  const fwd = new THREE.Vector3(1, 0, 0), side = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  const m = new THREE.Matrix4();
  const ground = (x, y) => HT + height('front', x, y);
  // where it is at time t, and how much it's flying (1) or resting (0)
  function at(t, out) {
    const i = Math.floor(t / HOP), u = t - i * HOP;
    const A = route[i % route.length].top, B = route[(i + 1) % route.length].top;
    if (u >= FLY) { out.copy(B); out.z += 0.004; return 0; }
    const f = u / FLY, e = f * f * (3 - 2 * f);
    const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
    // a wandering line: sideways loops that die away at both ends
    const env = Math.sin(Math.PI * e);
    const wob = env * (0.12 * Math.sin(e * 9.4 + i) + 0.05 * Math.sin(e * 23 + i * 2.1));
    out.set(A.x + dx * e - (dy / len) * wob, A.y + dy * e + (dx / len) * wob, 0);
    const base = A.z + (B.z - A.z) * e;
    out.z = Math.max(base + env * (0.09 + 0.05 * Math.sin(i * 1.7)), ground(out.x, out.y) + 0.035);
    out.z += env * 0.008 * Math.sin(t * 19);   // bobbing with each beat
    return Math.min(1, Math.min(u, FLY - u) * 3);
  }

  let lastT = 0;
  function update(t, k = 1) {
    mesh.visible = k > 0.01;
    if (!mesh.visible) return;
    const flying = at(t, pos);
    at(t + 0.08, ahead);
    const d = ahead.sub(pos); d.z = 0;
    if (d.lengthSq() > 1e-7) fwd.lerp(d.normalize(), flying > 0 ? 0.35 : 0.0).normalize();
    else if (t - lastT > 0) fwd.applyAxisAngle(up, Math.sin(t * 0.6) * 0.004);   // a slow shuffle round on the flower
    lastT = t;
    fwd.z = 0; fwd.normalize();
    side.crossVectors(up, fwd).normalize();
    m.makeBasis(fwd, side, up).setPosition(pos);
    m.multiply(new THREE.Matrix4().makeRotationY(-0.18 * flying));   // nose up a touch in flight
    m.scale(new THREE.Vector3(1, 1, 1).multiplyScalar(Math.min(1, k * 1.5)));
    mesh.matrix.copy(m);
    uniforms.uToCard.value.copy(m);
    // flapping in flight, a slow open-and-close on the flower
    const beat = 0.35 + 0.95 * Math.sin(t * 21);
    const rest = 1.05 + 0.4 * Math.sin(t * 1.6);
    uniforms.uFlap.value = rest + (beat - rest) * flying;
  }
  update(0);
  return { mesh, update };
}
