// The lake: it shimmers, reflects the shore, and tree shadows that fall on it
// break apart along the ripples instead of lying still. Water lilies float on it.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { rng } from './noise.js';
import { LOOK } from './config.js';
import { LAKE, LAKE_LEVEL, HT, lakeR } from './terrain.js';
import { LIGHT_GLSL, litMaterial, col, lightUniforms } from './light.js';

const lakeVert = /* glsl */ `
uniform mat4 uTexMat;
uniform vec2 uLakeC;
uniform float uLevel;
in float aShore;
out vec4 vReflUv;
out vec2 vXY;
out vec3 vCard;
out float vShore;
void main() {
  vReflUv = uTexMat * vec4(position, 1.0);
  vXY = position.xy + uLakeC;
  vCard = vec3(vXY, uLevel);
  vShore = aShore;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;
const lakeFrag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform float uTime;
uniform sampler2D uReflection;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uShoal;
uniform vec3 uSky;
uniform vec3 uGlint;
in vec4 vReflUv;
in vec2 vXY;
in vec3 vCard;
in float vShore;
out vec4 outColor;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
// a broad swell pushed downwind, crossed by a quicker chop
float swell(vec2 p, float t) { return vn(p * 5.0 - vec2(0.917, 0.4) * t * 0.32); }
float chop(vec2 p, float t) { return vn(p * 11.5 + vec2(-0.27, 0.41) * t); }
float surf(vec2 p, float t) { return swell(p, t) * 0.65 + chop(p, t) * 0.35; }
void main() {
  #ifndef DEPTH_PASS
  float alpha = 1.0 - smoothstep(1.0, 1.05, vShore);
  if (alpha < 0.01) discard;
  float t = uTime;
  vec2 p = vXY;
  float e = 0.012;
  float h0 = surf(p, t);
  vec2 slope = vec2(surf(p + vec2(e, 0.0), t) - h0, surf(p + vec2(0.0, e), t) - h0) / e;
  float s1 = vn(p * 42.0 + vec2(t * 0.9, -t * 0.6));
  float s2 = vn(p * 53.0 - vec2(t * 0.7, t * 1.1));
  vec3 n = vec3(0.0, 0.0, 1.0);
  vec2 tilt = -slope * 0.064 + (vec2(s1, s2) - 0.5) * 0.1;
  vec3 pn = normalize(n + vec3(tilt, 0.0));
  vec3 viewDir = normalize(uCamCard - vCard);
  float fres = pow(1.0 - max(dot(pn, viewDir), 0.0), 3.0);

  vec3 base = mix(uDeep, uShallow, smoothstep(0.4, 1.0, vShore) * 0.6 + h0 * 0.15);
  base = mix(base, uShoal, smoothstep(0.92, 1.0, vShore));

  // the reflected shore and sky, bent by the ripples
  vec2 ruv = vReflUv.xy / vReflUv.w + clamp(tilt * 0.11, -0.04, 0.04);
  vec4 mirror = texture(uReflection, ruv);
  #ifdef NO_REFL
  mirror = vec4(0.0);
  #endif
  vec3 reflected = mirror.rgb + uSky * (1.0 - mirror.a);

  // shadows looked up where the waves have carried them: their edges break and sway
  lightAt = vCard;
  vec3 at = vCard + vec3(tilt, 0.0) * 0.6;
  float soft = 0.01;
  float lit = 0.2 * (sunVisibility(at, n) + sunVisibility(at + vec3(soft, 0, 0), n) + sunVisibility(at - vec3(soft, 0, 0), n)
    + sunVisibility(at + vec3(0, soft, 0), n) + sunVisibility(at - vec3(0, soft, 0), n));
  lightSunGiven = mix(1.0, lit, 0.9);
  #ifdef NO_WSHADOW
  lightSunGiven = 1.0; lit = 1.0;
  #endif
  vec3 body = shade(n, base, viewDir);
  vec3 c = mix(body, reflected * mix(0.82, 1.0, lightSun), mix(0.45, 0.75, fres));

  // glints where the sun itself reaches
  vec3 hv = normalize(uSunDir + viewDir);
  float spec = pow(max(dot(pn, hv), 0.0), 180.0);
  float sparkle = smoothstep(0.3, 0.8, s1 * s2 * 2.2);
  c += uGlint * spec * (0.6 + 1.6 * sparkle) * 1.8 * lit;
  c += uSky * pow(max(dot(pn, hv), 0.0), 12.0) * 0.12 * lit;
  c += uSky * smoothstep(0.55, 0.9, swell(p, t)) * 0.07 * mix(0.4, 1.0, lit);
  outColor = vec4(c, alpha);
  #endif
}`;

// simple lit instanced things (lily pads, lily petals)
const padVert = /* glsl */ `
in vec3 aColor;
out vec3 vCard;
out vec3 vN;
out vec3 vColor;
void main() {
  vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz;
  vCard = p + vec3(0.0); vN = normalize(mat3(instanceMatrix) * normal); vColor = aColor;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const padFrag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform vec3 uOffset;
in vec3 vCard;
in vec3 vN;
in vec3 vColor;
out vec4 outColor;
void main() {
  #ifndef DEPTH_PASS
  vec3 pc = vCard + uOffset;
  lightAt = pc;
  lightThrough = 0.3;
  vec3 n = normalize(vN); if (n.z < 0.0) n = -n;
  outColor = vec4(shade(n, vColor, normalize(uCamCard - pc)), 1.0);
  #endif
}`;

export function buildLake(renderer, { hideInReflection = [] } = {}) {
  const group = new THREE.Group();
  const w = LAKE.rx * 2.5, h = LAKE.ry * 2.6;
  const geo = new THREE.PlaneGeometry(w, h, 90, 70);
  const shore = new Float32Array(geo.attributes.position.count);
  for (let i = 0; i < shore.length; i++) shore[i] = lakeR(geo.attributes.position.getX(i) + LAKE.x, geo.attributes.position.getY(i) + LAKE.y);
  geo.setAttribute('aShore', new THREE.BufferAttribute(shore, 1));

  const mirror = new Reflector(geo, { textureWidth: 384, textureHeight: 384, clipBias: 0.002 });
  const texMat = mirror.material.uniforms.textureMatrix.value;
  const rt = mirror.getRenderTarget();
  mirror.material.dispose();
  const level = HT + LAKE_LEVEL;
  mirror.material = litMaterial({
    vertexShader: lakeVert, fragmentShader: lakeFrag, transparent: true, side: THREE.FrontSide,
    defines: Object.fromEntries([['NO_REFL', location.search.includes('norefl')], ['NO_WSHADOW', location.search.includes('nows')]].filter((d) => d[1]).map((d) => [d[0], 1])),
    uniforms: {
      uTexMat: { value: texMat },
      uReflection: { value: rt.texture },
      uLakeC: { value: new THREE.Vector2(LAKE.x, LAKE.y) },
      uLevel: { value: level },
      uDeep: col(LOOK.water.deep), uShallow: col(LOOK.water.shallow), uShoal: col(LOOK.water.shoal),
      uSky: col(LOOK.water.sky), uGlint: col(LOOK.water.glint),
    },
  });
  mirror.position.set(LAKE.x, LAKE.y, level);
  // a smaller, every-other-frame mirror pass without the grass blades keeps it fast
  const before = mirror.onBeforeRender;
  let frame = 0;
  mirror.onBeforeRender = function (...args) {
    if (frame++ % 2) return;
    const vis = hideInReflection.map((o) => o.visible);
    hideInReflection.forEach((o) => (o.visible = false));
    before.apply(this, args);
    hideInReflection.forEach((o, i) => (o.visible = vis[i]));
  };
  group.add(mirror);

  // ── water lilies ──
  const r = rng(77);
  const pads = [], petals = [];
  const clusters = [[-0.45, 0.35, 8], [0.4, -0.4, 7], [-0.1, -0.55, 5], [0.55, 0.45, 4]];
  for (const [cu, cv, n] of clusters) {
    for (let i = 0; i < n; i++) {
      const x = LAKE.x + (cu + (r() - 0.5) * 0.35) * LAKE.rx, y = LAKE.y + (cv + (r() - 0.5) * 0.3) * LAKE.ry;
      if (lakeR(x, y) > 0.85) continue;
      const s = 0.014 + r() * 0.016;
      pads.push({ x, y, s, rot: r() * Math.PI * 2, c: new THREE.Color().setHSL(0.24 + r() * 0.05, 0.38, 0.22 + r() * 0.08) });
      if (r() < 0.35) petals.push({ x, y, s: s * 0.6, rot: r() * 6.28 });
    }
  }
  const padGeo = new THREE.CircleGeometry(1, 20, 0.3, Math.PI * 2 - 0.55);
  const lilyMesh = (geo, items, colorFn, zOff) => {
    const mesh = new THREE.InstancedMesh(geo, null, items.length);
    const cols = new Float32Array(items.length * 3);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    items.forEach((it, i) => {
      m.compose(new THREE.Vector3(it.x - LAKE.x, it.y - LAKE.y, zOff(it, i)), it.q ?? q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), it.rot), s.set(it.s, it.s, it.s));
      mesh.setMatrixAt(i, m);
      const c = colorFn(it, i).clone().convertLinearToSRGB();
      cols.set([c.r, c.g, c.b], i * 3);
    });
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(cols, 3));
    mesh.material = litMaterial({ vertexShader: padVert, fragmentShader: padFrag, uniforms: { uOffset: { value: new THREE.Vector3(LAKE.x, LAKE.y, level) } } });
    mesh.frustumCulled = false;
    return mesh;
  };
  const lilies = new THREE.Group();
  lilies.position.set(LAKE.x, LAKE.y, level);
  lilies.add(lilyMesh(padGeo, pads, (it) => it.c, () => 0.005));   // above the koi
  // cupped pink-white flowers: two rings of pointed petals
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.35, 0.18, 0.18, 1, 0, 0.38, 0.35, -0.18, 0.18], 3));
  petalGeo.setIndex([0, 1, 2, 0, 2, 3]);
  petalGeo.computeVertexNormals();
  const petalItems = [];
  for (const p of petals) for (let ring = 0; ring < 2; ring++) for (let j = 0; j < 7; j++) {
    const a = (j / 7) * Math.PI * 2 + ring * 0.45;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, a)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(ring ? 0.9 : 0.35)));
    petalItems.push({ x: p.x, y: p.y, s: p.s * (ring ? 0.75 : 1), q, ring });
  }
  if (petalItems.length) lilies.add(lilyMesh(petalGeo, petalItems, (it) => new THREE.Color(it.ring ? '#fbe6ec' : '#f1b3c5'), (it) => 0.0075 + it.ring * 0.003));
  group.add(lilies);
  group.userData.mirror = mirror;
  return group;
}
