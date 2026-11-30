// One light for the whole card. Every shader includes LIGHT_GLSL and calls
// shade(); none has a light formula of its own. Everything is in CARD space:
// the sun turns with the card, so the little world always looks composed.
//
//   sun      directional, Lambert, cut off by the card-space shadow map
//   sky      hemisphere: sky colour from above, meadow bounce from below
//   through  sun coming through a thin blade or leaf from behind
//   floor    where no sun arrives the sky light is lifted so shade keeps detail
import * as THREE from 'three';
import { LOOK, CARD, COUNTS } from './config.js';
import { HW, HH } from './terrain.js';

const display = (hex, k = 1) => new THREE.Color(hex).convertLinearToSRGB().multiplyScalar(k);

export const lightUniforms = {
  uSunDir: { value: new THREE.Vector3(...LOOK.sunDir).normalize() },
  uSunColor: { value: display(LOOK.sunColor) },
  uSkyColor: { value: display(LOOK.skyColor) },
  uGroundColor: { value: display(LOOK.groundColor) },
  uShadowFloor: { value: LOOK.shadowFloor },
  uShadowMap: { value: null },
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowParams: { value: new THREE.Vector4(0, COUNTS.shadowMap, 0.004, 0.004) },
  uContactMap: { value: null },
  uContact: { value: new THREE.Vector3(CARD.W, CARD.H, LOOK.contactStrength) },
  uCamCard: { value: new THREE.Vector3(0, 0, 5) },   // camera position in card space
  uTime: { value: 0 },
};
// display-space colour uniform from hex
export const col = (hex, k = 1) => ({ value: display(hex, k) });

export const LIGHT_GLSL = /* glsl */ `
#include <packing>
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform float uShadowFloor;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform vec4 uShadowParams;
uniform sampler2D uContactMap;
uniform vec3 uContact;
uniform vec3 uCamCard;

vec3 lightAt = vec3(0.0);
float lightThrough = 0.0;
vec3 lightThroughTint = vec3(1.0, 0.95, 0.5);
float lightLift = 0.0;
float lightSun = 1.0;
float lightSunGiven = -1.0;

float shadowTap(vec2 uv, float depth) {
  vec2 st = uv * uShadowParams.y - 0.5;
  ivec2 i = ivec2(floor(st));
  vec2 f = fract(st);
  float a = step(depth, unpackRGBAToDepth(texelFetch(uShadowMap, i, 0)));
  float b = step(depth, unpackRGBAToDepth(texelFetch(uShadowMap, i + ivec2(1, 0), 0)));
  float c = step(depth, unpackRGBAToDepth(texelFetch(uShadowMap, i + ivec2(0, 1), 0)));
  float d = step(depth, unpackRGBAToDepth(texelFetch(uShadowMap, i + ivec2(1, 1), 0)));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float sunVisibility(vec3 p, vec3 n) {
  if (uShadowParams.x < 0.5) return 1.0;
  vec4 sc = uShadowMatrix * vec4(p + uSunDir * (uShadowParams.z + lightLift) + n * uShadowParams.w, 1.0);
  vec3 c = sc.xyz / sc.w;
  float t = 1.0 / uShadowParams.y;
  if (c.x < 3.0 * t || c.y < 3.0 * t || c.x > 1.0 - 3.0 * t || c.y > 1.0 - 3.0 * t || c.z > 1.0) return 1.0;
  float s = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(k == 0 || k == 2 ? -t : t, k < 2 ? -t : t) * 1.1;
    s += shadowTap(c.xy + o, c.z);
  }
  return s * 0.25;
}
float contactShadow(vec3 p) {
  vec2 m = texture(uContactMap, p.xy / uContact.xy + 0.5).rg;
  return 1.0 - uContact.z * (p.z >= 0.0 ? m.r : m.g);
}
vec3 shade(vec3 normal, vec3 albedo, vec3 viewDir) {
  vec3 n = normalize(normal);
  float ndl = dot(n, uSunDir);
  lightSun = lightSunGiven >= 0.0 ? lightSunGiven : sunVisibility(lightAt, n);
  vec3 sun = uSunColor * max(ndl, 0.0);
  float back = max(-ndl, 0.0) * 0.6 + pow(max(dot(viewDir, -uSunDir), 0.0), 4.0) * 0.5;
  sun += uSunColor * lightThroughTint * back * lightThrough;
  // "up" is away from whichever face we're on
  float up = n.z * sign(lightAt.z + 1e-5);
  vec3 ambient = mix(uGroundColor, uSkyColor, up * 0.5 + 0.5);
  float direct = (max(ndl, 0.0) + back * lightThrough) * lightSun;
  ambient *= mix(uShadowFloor, 1.0, smoothstep(0.0, 0.6, direct));
  return albedo * (ambient + sun * lightSun);
}
`;

// ── the card-space shadow map ──
// Rendered with the card squared up, so it stays valid however the card is turned.
export class SunShadow {
  constructor(renderer) {
    this.renderer = renderer;
    const S = COUNTS.shadowMap;
    this.rt = new THREE.WebGLRenderTarget(S, S, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const r = Math.hypot(HW, HH) + 0.4;
    this.cam = new THREE.OrthographicCamera(-r, r, r, -r, 0.1, 14);
    this.casters = [];
    lightUniforms.uShadowMap.value = this.rt.texture;
    this.aim();
    this.depthStd = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  }
  // point the shadow camera along the current sun
  aim() {
    const d = lightUniforms.uSunDir.value;
    this.cam.position.copy(d).multiplyScalar(6);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(0, 0, 0);
    this.cam.updateMatrixWorld();
    const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    lightUniforms.uShadowMatrix.value.copy(bias).multiply(this.cam.projectionMatrix).multiply(this.cam.matrixWorldInverse);
  }
  add(obj) { this.casters.push(obj); }
  // card: the group holding everything; it is squared up just for this pass
  render(scene, card) {
    const saved = new Map();
    const casterSet = new Set();
    for (const c of this.casters) c.traverse((o) => casterSet.add(o));
    scene.traverse((o) => {
      if (!o.isMesh && !o.isSprite && !o.isLine && !o.isPoints) return;
      saved.set(o, [o.visible, o.material]);
      if (!casterSet.has(o)) { o.visible = false; return; }
      if (o.userData.shadowOnly) o.visible = true;
      o.material = o.userData.depthMaterial || this.depthStd;
    });
    const parents = [];
    for (let p = card; p; p = p.parent) parents.push([p, p.matrixAutoUpdate, p.matrix.clone(), p.matrixWorld.clone()]);
    // square the card up: every ancestor becomes identity for this pass
    for (let p = card; p; p = p.parent) { p.matrix.identity(); p.matrixWorld.identity(); p.matrixAutoUpdate = false; }
    card.updateMatrixWorld(true);
    const r = this.renderer;
    const prevRT = r.getRenderTarget();
    const prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
    r.setRenderTarget(this.rt);
    r.setClearColor(0xffffff, 1);
    r.clear();
    r.render(scene, this.cam);
    r.setRenderTarget(prevRT);
    r.setClearColor(prevClear, prevAlpha);
    for (const [p, auto, m] of parents) { p.matrix.copy(m); p.matrixAutoUpdate = auto; }
    scene.updateMatrixWorld(true);
    for (const [o, [v, m]] of saved) { o.visible = v; o.material = m; }
    lightUniforms.uShadowParams.value.x = 1;
  }
}

// ── contact map: the soft dark patch right under every tree and shrub ──
// r = front face, g = back face
export function buildContactMap(spots) {
  const PX = 768, PY = Math.round(PX * CARD.H / CARD.W);
  const make = () => { const c = document.createElement('canvas'); c.width = PX; c.height = PY; return c; };
  const draw = (face) => {
    const c = make(), ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, PX, PY);
    for (const s of spots) {
      if (s.face !== face) continue;
      const x = (s.x / CARD.W + 0.5) * PX, y = (0.5 - s.y / CARD.H) * PY, rad = (s.r / CARD.W) * PX;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(255,255,255,${s.k ?? 0.9})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
    const b = make(), bctx = b.getContext('2d');
    bctx.filter = 'blur(3px)';
    bctx.drawImage(c, 0, 0);
    return bctx.getImageData(0, 0, PX, PY).data;
  };
  const f = draw('front'), k = draw('back');
  const data = new Uint8Array(PX * PY * 4);
  for (let j = 0; j < PY; j++)
    for (let i = 0; i < PX; i++) {
      const src = ((PY - 1 - j) * PX + i) * 4, dst = (j * PX + i) * 4;   // flip so v goes up
      data[dst] = f[src]; data[dst + 1] = k[src]; data[dst + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, PX, PY, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  lightUniforms.uContactMap.value = tex;
  return tex;
}

// a ShaderMaterial (GLSL3) wired to the shared light, plus a matching depth material
const DEPTH_FRAG = /* glsl */ `
#include <packing>
#ifdef ALPHA_MAP
uniform sampler2D uMap;
in vec2 vUv;
#endif
out vec4 outColor;
void main() {
  #ifdef ALPHA_MAP
  if (texture(uMap, vUv).a < 0.4) discard;
  #endif
  outColor = packDepthToRGBA(gl_FragCoord.z);
}`;
export function litMaterial({ vertexShader, fragmentShader, uniforms = {}, side = THREE.DoubleSide, defines = {}, alphaMap = false, transparent = false }) {
  const all = { ...lightUniforms, ...uniforms };
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: all, side, defines, transparent,
  });
  m.userData.depth = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader, fragmentShader: DEPTH_FRAG, uniforms: all, side, defines: { ...defines, DEPTH_PASS: 1, ...(alphaMap ? { ALPHA_MAP: 1 } : {}) },
  });
  return m;
}
export function castsShadow(mesh, shadow) {
  if (mesh.material?.userData?.depth) mesh.userData.depthMaterial = mesh.material.userData.depth;
  shadow.add(mesh);
}
