import * as THREE from 'three';
import { rng } from './noise.js';
import { POND } from './config.js';
import { HT, pondR, addOccluder } from './terrain.js';
import { surface } from './vegetation.js';

const WATER_Z = HT - 0.2;

const waterVert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    vUv = position.xy;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const waterFrag = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSun;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vN;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
  }
  float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.03; a*=0.5; } return s; }
  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(V, vN), 0.0), 3.0);
    vec2 p = vUv * 1.6;
    vec2 q = vec2(fbm(p + uTime * 0.03), fbm(p + vec2(5.2, 1.3) - uTime * 0.025));
    float clouds = fbm(p * 1.3 + q * 1.8 + vec2(uTime * 0.02, 0.0));
    float streak = smoothstep(0.52, 0.78, clouds);
    vec3 deep = vec3(0.24, 0.42, 0.6);
    vec3 sky  = vec3(0.5, 0.7, 0.86);
    vec3 col = mix(deep, sky, 0.45 + 0.35 * q.x);
    col = mix(col, vec3(0.97, 0.93, 0.92), streak * 0.7);
    // ripples + sun glint
    float rip = noise(vUv * 18.0 + uTime * 0.6) * noise(vUv * 23.0 - uTime * 0.5);
    vec3 n = normalize(vN + vec3(rip - 0.25) * 0.15);
    float glint = pow(max(dot(reflect(-uSun, n), V), 0.0), 60.0);
    col += glint * vec3(1.0, 0.95, 0.85) * 0.8;
    col = mix(col, vec3(0.85, 0.9, 0.96), fres * 0.35);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function buildPond(sunDir) {
  const group = new THREE.Group();
  // water outline follows the same wobble the terrain uses
  const shape = new THREE.Shape();
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    // walk out until we leave the pond
    let d = 0.5;
    while (pondR(POND.x + Math.cos(a) * POND.rx * d, POND.y + Math.sin(a) * POND.ry * d) < 1.08 && d < 2) d += 0.01;
    const x = POND.x + Math.cos(a) * POND.rx * d, y = POND.y + Math.sin(a) * POND.ry * d;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  const geo = new THREE.ShapeGeometry(shape, 1);
  geo.translate(0, 0, WATER_Z);
  const mat = new THREE.ShaderMaterial({
    vertexShader: waterVert,
    fragmentShader: waterFrag,
    uniforms: { uTime: { value: 0 }, uSun: { value: sunDir } },
  });
  const water = new THREE.Mesh(geo, mat);
  group.add(water);

  // lily pads
  const r = rng(77);
  const padGeo = new THREE.CircleGeometry(1, 20, 0.25, Math.PI * 2 - 0.5);
  const padMat = new THREE.MeshLambertMaterial({ color: 0x6f9a48, side: THREE.DoubleSide });
  const pads = new THREE.InstancedMesh(padGeo, padMat, 22);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const blooms = [];
  let k = 0;
  const clusters = [[POND.x - 0.55, POND.y + 0.35], [POND.x + 0.5, POND.y - 0.45], [POND.x - 0.2, POND.y - 0.5]];
  for (const [cx, cy] of clusters) {
    const n = 6 + Math.floor(r() * 2);
    for (let i = 0; i < n && k < 22; i++) {
      const x = cx + (r() - 0.5) * 0.5, y = cy + (r() - 0.5) * 0.35;
      if (pondR(x, y) > 0.9) continue;
      q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), r() * Math.PI * 2);
      const sz = 0.045 + r() * 0.04;
      s.set(sz, sz, 1);
      p.set(x, y, WATER_Z + 0.004);
      m.compose(p, q, s);
      pads.setMatrixAt(k, m);
      pads.setColorAt(k, new THREE.Color().setHSL(0.27 + r() * 0.04, 0.4, 0.4 + r() * 0.1));
      if (r() < 0.25) blooms.push({ p: new THREE.Vector3(x, y, WATER_Z + 0.02), n: new THREE.Vector3(0, 0, 1), size: 0.028, color: '#f6c3d0' });
      k++;
    }
  }
  pads.count = k;
  group.add(pads);

  const update = (t) => { mat.uniforms.uTime.value = t; };
  return { group, update, blooms };
}

// a few soft grey boulders, like the mockup
export function buildRocks(list) {
  const geo = new THREE.DodecahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  const r = rng(5);
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    v.multiplyScalar(0.85 + 0.25 * Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 2.7));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color: 0x8e8c86, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  list.forEach((rk, i) => {
    const { p, n } = surface(rk.face, rk.x, rk.y);
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    q2.setFromEuler(new THREE.Euler(r() * 0.4, r() * 0.4, r() * Math.PI * 2));
    q.multiply(q2);
    m.compose(p.addScaledVector(n, rk.s * 0.15), q, new THREE.Vector3(rk.s * 1.3, rk.s, rk.s * 0.7));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, new THREE.Color().setHSL(0.1, 0.04, 0.5 + r() * 0.12));
    addOccluder(rk.face, rk.x, rk.y, rk.s * 1.3, 0.35, rk.s * 0.8);
  });
  return mesh;
}
