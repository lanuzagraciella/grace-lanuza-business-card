import * as THREE from 'three';
import { rng, fbm, smoothstep } from './noise.js';
import { sampleSurface, pondR, shadeAt, QR_ZONE } from './terrain.js';

const vert = /* glsl */ `
  attribute vec3 iPos;
  attribute vec3 iNormal;
  attribute vec4 iParams;   // angle, height, width, shade
  attribute float iTint;
  uniform float uTime;
  varying float vT;
  varying float vShade;
  varying float vTint;
  varying vec3 vNormalW;
  varying vec3 vViewDir;

  void main() {
    float t = position.y;           // 0 root .. 1 tip
    vec3 N = normalize(iNormal);
    vec3 ref = abs(N.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    vec3 T = normalize(cross(N, ref));
    vec3 B = cross(N, T);
    float a = iParams.x;
    vec3 side = cos(a) * T + sin(a) * B;
    vec3 fwd = cross(side, N);

    float h = iParams.y;
    // wind: travelling gusts in card space
    vec3 wd = vec3(0.8, 0.5, 0.0);
    wd = normalize(wd - N * dot(N, wd) + 1e-4);
    float ph = dot(iPos.xy, vec2(1.3, 0.9));
    float gust = sin(uTime * 1.3 + ph * 1.7) * 0.5 + sin(uTime * 2.7 + ph * 4.1) * 0.25;
    float lean = 0.25 + fract(sin(a * 43.7) * 911.3) * 0.35;
    vec3 bend = fwd * lean + wd * gust * 0.35;

    float w = iParams.z * (1.0 - t * 0.92);
    vec3 p = iPos + side * position.x * w + N * t * h * (1.0 - 0.18 * t * t) + bend * t * t * h;

    vec4 world = modelMatrix * vec4(p, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normalize(N * 0.8 + fwd * 0.45 * t));
    vViewDir = normalize(cameraPosition - world.xyz);
    vT = t;
    vShade = iParams.w;
    vTint = iTint;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const frag = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uRoot;
  uniform vec3 uMid;
  uniform vec3 uTip;
  uniform vec3 uDry;
  varying float vT;
  varying float vShade;
  varying float vTint;
  varying vec3 vNormalW;
  varying vec3 vViewDir;

  void main() {
    vec3 tip = mix(uTip, uDry, smoothstep(0.55, 1.0, vTint) * 0.6);
    tip = mix(tip * 0.82, tip * 1.12, vTint);
    vec3 col = mix(uRoot, uMid, smoothstep(0.0, 0.45, vT));
    col = mix(col, tip, smoothstep(0.35, 1.0, vT));
    vec3 n = normalize(vNormalW);
    float diff = max(dot(n, uSun), 0.0);
    float back = pow(max(dot(-vViewDir, uSun), 0.0), 3.0) * vT;   // translucency
    float spec = pow(max(dot(reflect(-uSun, n), vViewDir), 0.0), 14.0) * 0.18 * vT;
    float ao = mix(0.38, 1.0, smoothstep(0.0, 0.7, vT));
    vec3 lit = col * (0.42 + 0.78 * diff) * ao * vShade;
    lit += uTip * back * 0.35 * vShade + vec3(1.0, 0.98, 0.85) * spec * vShade;
    gl_FragColor = vec4(lit, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function buildGrass(count, sunDir, lowGrass = () => false) {
  // blade template: 5 segments, tapered by the shader
  const seg = 5;
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    pos.push(-0.5, t, 0, 0.5, t, 0);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);

  const iPos = new Float32Array(count * 3);
  const iNormal = new Float32Array(count * 3);
  const iParams = new Float32Array(count * 4);
  const iTint = new Float32Array(count);
  const r = rng(42);
  let k = 0;
  let guard = 0;
  while (k < count && guard++ < count * 3) {
    const s = sampleSurface(r);
    let hMul = 1, wMul = 1, inQr = false;
    if (s.face === 'front') {
      const pr = pondR(s.x, s.y);
      if (pr < 1.0) continue;
      hMul *= 1 + 0.9 * smoothstep(1.85, 1.05, pr);           // lush ring around the pond
    } else if (s.face === 'back') {
      const u = -s.x;
      if (u > QR_ZONE.u0 - 0.1 && u < QR_ZONE.u1 + 0.1 && s.y > QR_ZONE.v0 - 0.1 && s.y < QR_ZONE.v1 + 0.1) { hMul *= 0.3; inQr = true; }
    } else {
      hMul *= 0.8;
    }
    if (s.face !== 'side' && lowGrass(s.face, s.x, s.y)) hMul *= 0.55;
    // patches of taller / shorter meadow
    const patch = fbm(s.x * 0.55 + (s.face === 'back' ? 20 : 0), s.y * 0.55, 3);
    hMul *= 0.85 + 0.55 * smoothstep(-0.3, 0.5, patch);
    const shade = (s.face === 'side' ? 0.85 : shadeAt(s.face, s.x, s.y)) * (inQr ? 0.6 : 1);

    iPos.set([s.p.x, s.p.y, s.p.z], k * 3);
    iNormal.set([s.n.x, s.n.y, s.n.z], k * 3);
    iParams.set([
      r() * Math.PI * 2,
      (0.07 + r() * 0.08) * hMul,
      (0.014 + r() * 0.012) * wMul,
      shade * (0.88 + r() * 0.2),
    ], k * 4);
    iTint[k] = Math.min(1, Math.max(0, 0.5 + 0.6 * fbm(s.x * 1.8 + 4, s.y * 1.8, 2) + (r() - 0.5) * 0.5));
    k++;
  }
  geo.instanceCount = k;
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3));
  geo.setAttribute('iNormal', new THREE.InstancedBufferAttribute(iNormal, 3));
  geo.setAttribute('iParams', new THREE.InstancedBufferAttribute(iParams, 4));
  geo.setAttribute('iTint', new THREE.InstancedBufferAttribute(iTint, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6);

  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSun: { value: sunDir },
      uRoot: { value: new THREE.Color('#16300d') },
      uMid: { value: new THREE.Color('#2f5a1f') },
      uTip: { value: new THREE.Color('#86b04a') },
      uDry: { value: new THREE.Color('#b8c46a') },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
