// LAYER 3 — the greens.
//   turf:   a soft fuzzy undercoat drawn with shell texturing (the ground mesh
//           repeated in thin layers, each strand surviving to its own height)
//   blades: individual long blades on top, plus short under-blades between them
import * as THREE from 'three';
import { rng, fbm, smoothstep } from './noise.js';
import { CARD, LOOK, COUNTS } from './config.js';
import { TERRAIN_GLSL, terrainUniforms, HW, HH, inLake, edgeDist, sideSign } from './terrain.js';
import { LIGHT_GLSL, litMaterial, col } from './light.js';

export const growth = { turf: { value: 0 }, blades: { value: 0 } };

export const WIND_GLSL = /* glsl */ `
uniform float uTime;
const vec2 WIND_DIR = vec2(0.917, 0.4);
// how far the wind leans something rooted at xy (card units of lean per unit height)
vec2 windLean(vec2 xy, float t, float stiffness, float phase) {
  float along = dot(xy, WIND_DIR);
  float swell = sin(along * 2.6 - t * 1.05 + phase * 0.8) * 0.5 + 0.5;
  float ripple = sin(along * 7.0 + xy.y * 3.0 - t * 2.4 + phase * 4.0);
  // a gust: a band of stronger wind that rolls across the card every ~11 s
  float band = fract(t / 11.0) * 6.0 - 3.0;
  float gust = exp(-pow(along - band, 2.0) * 2.2);
  float k = (0.09 + 0.16 * swell + 0.03 * ripple + 0.3 * gust) / stiffness;
  return WIND_DIR * k;
}
float gustAt(vec2 xy, float t) {
  float band = fract(t / 11.0) * 6.0 - 3.0;
  return exp(-pow(dot(xy, WIND_DIR) - band, 2.0) * 2.2);
}
`;

// ───────────────────────── turf (shells) ─────────────────────────
const turfVert = /* glsl */ `
${TERRAIN_GLSL}
in float aShell;
uniform float uShellH;
uniform float uGrow;
out vec3 vCard;
out vec3 vN;
out vec2 vXY;
out float vLayer;
void main() {
  vec3 n = terrainNormal(position.xy);
  vec3 p = terrainPos(position.xy) + n * aShell * uShellH * uGrow;
  vCard = p; vN = n; vXY = position.xy; vLayer = aShell;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const turfFrag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform vec3 uRoot;
uniform vec3 uTip;
uniform float uDensity;
uniform float uGrow;
in vec3 vCard;
in vec3 vN;
in vec2 vXY;
in float vLayer;
out vec4 outColor;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  #ifndef DEPTH_PASS
  vec2 g = vXY * uDensity;
  vec2 id = floor(g);
  float s1 = h21(id), s2 = h21(id + 17.0), s3 = h21(id + 41.0);
  vec2 c = vec2(s2, s3) * 0.6 + 0.2;
  float d = length(fract(g) - c);
  float patchy = vn(vXY * 6.0);
  float bladeH = mix(0.5, 1.0, s1) * mix(0.55, 1.0, patchy);
  if (vLayer > 0.0) {
    if (uGrow < 0.01 || vLayer > bladeH) discard;
    if (d > 0.5 * (1.0 - vLayer / bladeH) + 0.05) discard;
  }
  float tone = mix(0.8, 1.12, vn(vXY * 0.9 + 3.0));
  vec3 alb = mix(uRoot, uTip, smoothstep(0.0, 1.0, vLayer) * 0.9) * tone;
  alb *= mix(0.55, 1.0, vLayer);                 // dark among the roots
  alb *= contactShadow(vCard);
  lightAt = vCard;
  lightThrough = 0.25 * vLayer;
  vec3 colr = shade(vN, alb, normalize(uCamCard - vCard));
  outColor = vec4(colr, 1.0);
  #endif
}`;

export function buildTurf(face, { shells = COUNTS.shells, height = 0.025 } = {}) {
  const base = new THREE.PlaneGeometry(CARD.W, CARD.H, 260, 150);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.attributes.position);
  const s = new Float32Array(shells + 1);
  for (let i = 0; i <= shells; i++) s[i] = i / shells;      // 0 = the ground itself
  geo.setAttribute('aShell', new THREE.InstancedBufferAttribute(s, 1));
  geo.instanceCount = shells + 1;
  const mat = litMaterial({
    vertexShader: turfVert,
    fragmentShader: turfFrag,
    uniforms: {
      ...terrainUniforms(face),
      uShellH: { value: height },
      uGrow: growth.turf,
      uDensity: { value: 100 },
      uRoot: col(LOOK.grass.root),
      uTip: col(LOOK.short.tip, 0.85),
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// the ground alone (shell 0) — used as the shadow caster for the hills
export function buildGroundCaster(face) {
  const geo = new THREE.PlaneGeometry(CARD.W, CARD.H, 180, 104);
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: terrainUniforms(face),
    vertexShader: `${TERRAIN_GLSL}\nvoid main(){ gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(terrainPos(position.xy), 1.0); }`,
    fragmentShader: `#include <packing>\nout vec4 outColor; void main(){ outColor = packDepthToRGBA(gl_FragCoord.z); }`,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.userData.depthMaterial = mat;
  m.visible = false;          // only drawn in the shadow pass
  m.userData.shadowOnly = true;
  m.frustumCulled = false;
  return m;
}

// ───────────────────────── blades ─────────────────────────
const bladeVert = /* glsl */ `
${TERRAIN_GLSL}
${WIND_GLSL}
uniform float uGrow;
in vec2 aStrip;   // x: -1/+1 across, y: 0 root .. 1 tip
in vec2 aRoot;    // card x,y
in vec4 aShape;   // length, width, own bend, bend direction
in vec4 aVary;    // tint, phase, wind share, -
in vec2 aDim;     // own brightness, cast-shadow strengthening
out float vT;
out float vSide;
out float vTint;
out vec3 vN;
out vec3 vUp;
out vec3 vCard;
out vec2 vDim;
out float vBand;
void main() {
  float t = aStrip.y;
  float len = aShape.x * uGrow;
  vec3 up = terrainNormal(aRoot);
  vec3 root = terrainPos(aRoot);
  vec3 dirC = vec3(cos(aShape.w), sin(aShape.w), 0.0);      // card-space heading
  vec3 fwd = normalize(dirC - up * dot(dirC, up) + 1e-4);
  vec3 side = cross(up, fwd);
  vec2 w = windLean(aRoot, uTime, 1.0, aVary.y) * aVary.z;
  float tremble = sin(uTime * 6.2832 * (1.0 + aVary.y) + aVary.y * 40.0) * 0.05 * (0.4 + 2.0 * length(w)) * aVary.z;
  vBand = clamp(gustAt(aRoot, uTime) * aVary.z, 0.0, 1.0);
  vec3 lean = fwd * aShape.z + vec3(w, 0.0) + side * tremble;
  lean -= up * dot(lean, up);
  float l2 = min(dot(lean, lean), 1.0);
  float rise = t * (1.0 - 0.28 * l2 * t);
  vec3 spine = root + up * (len * rise) + lean * (len * t * t);
  vec3 tangent = normalize(up * (1.0 - 0.56 * l2 * t) + lean * (2.0 * t));
  vec3 p = spine + side * (aStrip.x * aShape.y * 0.5 * (1.0 - t));
  vT = t; vSide = aStrip.x; vTint = aVary.x; vDim = aDim;
  vN = normalize(cross(side, tangent));
  vUp = up;
  vCard = p;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const bladeFrag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform vec3 uRoot;
uniform vec3 uMid;
uniform vec3 uTip;
uniform vec3 uTipLit;
uniform float uRootShare;
uniform float uRootDark;
uniform float uLitGain;
in float vT;
in float vSide;
in float vTint;
in vec3 vN;
in vec3 vUp;
in vec3 vCard;
in vec2 vDim;
in float vBand;
out vec4 outColor;
void main() {
  #ifndef DEPTH_PASS
  float facing = gl_FrontFacing ? 1.0 : -1.0;
  vec3 n = normalize(normalize(vN) * facing + normalize(vUp) * 0.7);
  vec3 viewDir = normalize(uCamCard - vCard);
  vec3 c = mix(uRoot, uMid, smoothstep(0.0, uRootShare, vT));
  // looking low across the meadow you see more stem than tip
  float sightUp = abs(dot(viewDir, normalize(vUp)));
  float tipKeep = 1.0 - 0.75 * (1.0 - smoothstep(0.2, 0.7, sightUp));
  c = mix(c, uTip, smoothstep(uRootShare, 0.65, vT) * tipKeep);
  c *= vec3(1.0 + 0.1 * vTint, 1.0, 1.0 - 0.14 * vTint);
  c *= vDim.x;
  c *= facing > 0.0 ? 1.0 : 0.8;
  c *= mix(uRootDark, 1.0, smoothstep(0.0, 0.55, vT));
  c *= mix(contactShadow(vCard), 1.0, 0.6 * vT);
  lightAt = vCard;
  lightThrough = (0.45 + 0.4 * abs(vSide)) * 0.3;
  lightThroughTint = vec3(0.85, 1.0, 0.5);
  vec3 unlit = c;
  c = shade(n, c, viewDir);
  c *= 1.0 - 0.35 * vDim.y * (1.0 - lightSun);
  vec3 lightOn = c / max(unlit, vec3(1e-3));
  // sunlight catching the tips: only where the sun really lands
  float sunny = lightSun * smoothstep(0.0, 0.4, dot(n, uSunDir));
  float upper = smoothstep(0.2, 0.9, vT);
  c *= mix(vec3(1.0), uTipLit / max(uTip, vec3(1e-3)), sunny * upper * uLitGain * tipKeep);
  // the band of light that travels with a gust
  vec3 brightest = uTipLit * lightOn;
  c = mix(c, max(c, brightest), clamp(0.6 * vBand, 0.0, 1.0) * upper * lightSun);
  outColor = vec4(c, 1.0);
  #endif
}`;

function stripGeometry(seg) {
  const strip = [], idx = [];
  for (let i = 0; i <= seg; i++) { const t = i / seg; strip.push(-1, t, 1, t); }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('aStrip', new THREE.Float32BufferAttribute(strip, 2));
  // three needs a 'position' attribute to know the vertex count
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(strip.length / 2 * 3), 3));
  g.setIndex(idx);
  return g;
}

// zone(face, x, y) -> { skip, len, dim, cast, wind }
export function buildBlades(face, count, zone, { short = false, seed = 9 } = {}) {
  const geo = stripGeometry(short ? 3 : 5);
  const aRoot = new Float32Array(count * 2);
  const aShape = new Float32Array(count * 4);
  const aVary = new Float32Array(count * 4);
  const aDim = new Float32Array(count * 2);
  const r = rng(seed + (face === 'front' ? 0 : 1000));
  let k = 0, guard = 0;
  while (k < count && guard++ < count * 3) {
    const x = (r() * 2 - 1) * HW, y = (r() * 2 - 1) * HH;
    if (face === 'front' && inLake(x, y, 0.02)) continue;
    const z = zone(face, x, y);
    if (z.skip) continue;
    if (z.thin && r() < z.thin) continue;
    // patchy density: thinner in places, like a real meadow
    const patch = 0.5 + 0.5 * fbm(x * 1.1 + (face === 'front' ? 0 : 50), y * 1.1, 2);
    if (r() > Math.max(0.5, 0.55 + 0.9 * (patch - 0.5))) continue;
    const ed = edgeDist(x, y);
    if (ed < 0.12 && r() > 0.3 + 0.7 * ed / 0.12) continue;   // thinner right at the rim
    const lp = 0.55 + 0.75 * (0.5 + 0.5 * fbm(x * 2.6 + 9, y * 2.6, 2));
    let len;
    if (short) len = (0.028 + r() * 0.027) * (0.5 + lp);
    else len = (r() < 0.2 ? 0.18 + r() * 0.04 : 0.08 + r() * 0.08) * lp;
    len *= z.len;
    if (ed < 0.12) len *= 0.6 + 0.4 * ed / 0.12;
    if (short) len = Math.min(len, 0.065);
    aRoot[k * 2] = x; aRoot[k * 2 + 1] = y;
    aShape[k * 4] = len;
    aShape[k * 4 + 1] = short ? 0.005 : 0.006;
    aShape[k * 4 + 2] = 0.05 + r() * 0.3;
    // combed by the prevailing wind: most blades lean downwind, some any way
    aShape[k * 4 + 3] = r() < 0.7 ? Math.atan2(0.4, 0.917) + (r() - 0.5) * 1.6 : r() * Math.PI * 2;
    aVary[k * 4] = r() * 2 - 1;
    aVary[k * 4 + 1] = r();
    aVary[k * 4 + 2] = (short ? 0.5 : 1) * (z.wind ?? 1);
    const tone = 0.5 + 0.5 * fbm(x * 0.9 + 139, y * 0.9, 2);
    aDim[k * 2] = (1 - 0.35 * smoothstep(0.4, 0.6, tone)) * (z.dim ?? 1) * (short ? 0.75 : 1);
    aDim[k * 2 + 1] = z.cast ?? 0;
    k++;
  }
  geo.instanceCount = k;
  geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(aRoot, 2));
  geo.setAttribute('aShape', new THREE.InstancedBufferAttribute(aShape, 4));
  geo.setAttribute('aVary', new THREE.InstancedBufferAttribute(aVary, 4));
  geo.setAttribute('aDim', new THREE.InstancedBufferAttribute(aDim, 2));
  const C = short ? LOOK.short : LOOK.grass;
  const mat = litMaterial({
    vertexShader: bladeVert,
    fragmentShader: bladeFrag,
    uniforms: {
      ...terrainUniforms(face),
      uGrow: growth.blades,
      uRoot: col(C.root), uMid: col(C.mid), uTip: col(C.tip), uTipLit: col(C.tipLit),
      uRootShare: { value: short ? 0.33 : 0.18 },
      uRootDark: { value: short ? 0.18 : 0.38 },
      uLitGain: { value: short ? 0.6 : 1 },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.count = k;
  return mesh;
}
