// Three white birds wheeling round the balloon. Each keeps its own tilted
// loop about the envelope (one goes the other way), banks into the turn, and
// alternates a few wingbeats with a long glide. All the motion is in the
// vertex shader; the loop centre follows the balloon as it sways.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIGHT_GLSL, litMaterial } from './light.js';

const SPAN = 0.12;    // wingspan in card units

// bird-local: x forward, y left, z up; wingspan ≈ 1
function birdGeometry() {
  const parts = [];
  const tag = (g, part) => {
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
    return g.index ? g.toNonIndexed() : g;
  };
  // body: a slim spindle with a rounder head
  const body = new THREE.SphereGeometry(1, 16, 10);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const k = x > 0 ? 1 - 0.35 * x * x : 1 - 0.55 * x * x;
    p.setXYZ(i, x * 0.2, p.getY(i) * 0.045 * k, p.getZ(i) * 0.05 * k);
  }
  body.computeVertexNormals();
  parts.push(tag(body, 0));
  const head = new THREE.SphereGeometry(0.045, 10, 8);
  head.translate(0.2, 0, 0.025);
  parts.push(tag(head, 0));
  const beak = new THREE.ConeGeometry(0.014, 0.07, 6);
  beak.rotateZ(-Math.PI / 2); beak.translate(0.27, 0, 0.02);
  parts.push(tag(beak, 3));
  // wings: a long, swept, tapering shape on each side (inner arm + outer hand)
  for (const s of [-1, 1]) {
    const w = new THREE.Shape();
    w.moveTo(0.08, 0);
    w.bezierCurveTo(0.12, 0.12, 0.1, 0.3, 0.02, 0.5);    // leading edge, swept back to the tip
    w.quadraticCurveTo(-0.03, 0.42, -0.07, 0.3);         // trailing edge of the hand
    w.quadraticCurveTo(-0.08, 0.14, -0.08, 0.0);
    w.lineTo(0.08, 0);
    const g = new THREE.ShapeGeometry(w, 10);
    if (s < 0) { g.scale(1, -1, 1); }
    g.computeVertexNormals();
    parts.push(tag(g, s > 0 ? 1 : 2));
  }
  // a fanned tail
  const t = new THREE.Shape();
  t.moveTo(-0.15, 0.025); t.lineTo(-0.3, 0.07); t.quadraticCurveTo(-0.33, 0, -0.3, -0.07); t.lineTo(-0.15, -0.025); t.lineTo(-0.15, 0.025);
  parts.push(tag(new THREE.ShapeGeometry(t, 4), 4));
  return mergeGeometries(parts);
}

const vert = /* glsl */ `
uniform float uTime;
uniform float uS;
uniform vec3 uCenter;
uniform float uShow;
in float aPart;
in vec4 aOrbit;    // radius x, radius y, height offset, tilt
in vec4 aMotion;   // angular speed (signed), phase, flap rate, glide phase
out vec3 vCard;
out vec3 vN;
out float vPart;
out float vSpan;
vec3 orbit(float th) {
  vec3 o = vec3(aOrbit.x * cos(th), aOrbit.y * sin(th), aOrbit.z);
  o.z += sin(th + aOrbit.w * 3.0) * aOrbit.w + 0.03 * sin(th * 3.0 + aMotion.y);  // tilted, with a soft swell
  return o;
}
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1, 0, 0, 0, c, s, 0, -s, c); }
void main() {
  float th = aMotion.y + aMotion.x * uTime;
  float dir = sign(aMotion.x);
  vec3 here = orbit(th);
  vec3 ahead = orbit(th + dir * 0.03);
  vec3 f = normalize(ahead - here);
  // flap for a few beats, then glide with the wings held a little raised
  float g = smoothstep(-0.2, 0.35, sin(uTime * 0.55 + aMotion.w));
  float beat = sin(uTime * aMotion.z + aMotion.y * 4.0);
  float flap = mix(beat * 0.75 + 0.1, 0.14 + 0.04 * sin(uTime * 1.3 + aMotion.y), g);
  vec3 p = position;
  vec3 n = normal;
  float side = aPart > 0.5 && aPart < 2.5 ? (aPart < 1.5 ? 1.0 : -1.0) : 0.0;
  vSpan = abs(p.y) * 2.0;
  if (side != 0.0) {
    // the arm hinges at the shoulder, the hand bends a little further at the wrist
    float r = abs(p.y);
    float a = flap * (1.0 + 0.6 * smoothstep(0.2, 0.5, r));
    p.y = side * r * cos(a);
    p.z += r * sin(a);
    n = vec3(0.0, -side * sin(a), cos(a));
    p.x -= 0.05 * r * beat * (1.0 - g);   // the tips sweep back on the downstroke
  }
  // bank into the turn (always inward, toward the balloon)
  mat3 B = rotX(-dir * 0.35);
  p = B * p; n = B * n;
  p *= uS * uShow;
  vec3 s = normalize(cross(vec3(0.0, 0.0, 1.0), f));
  vec3 u = cross(f, s);
  mat3 R = mat3(f, s, u);
  vec3 cardP = uCenter + here + R * p;
  vCard = cardP;
  vN = normalize(R * n);
  vPart = aPart;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(cardP, 1.0);
}`;
const frag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
in vec3 vCard;
in vec3 vN;
in float vPart;
in float vSpan;
out vec4 outColor;
void main() {
  #ifndef DEPTH_PASS
  vec3 c = vec3(0.97, 0.97, 0.95);
  if (vPart > 2.5 && vPart < 3.5) c = vec3(0.95, 0.66, 0.2);        // beak
  else if (vPart > 0.5 && vPart < 2.5) c = mix(c, vec3(0.62, 0.64, 0.68), smoothstep(0.72, 0.95, vSpan));   // grey wingtips
  lightAt = vCard;
  lightThrough = vPart > 0.5 ? 0.45 : 0.0;
  lightThroughTint = vec3(1.0, 0.97, 0.9);
  lightLift = 0.15;
  vec3 v = normalize(uCamCard - vCard);
  vec3 n = normalize(vN);
  if (dot(n, v) < 0.0) n = -n;
  outColor = vec4(shade(n, c, v), 1.0);
  #endif
}`;

export function buildBirds() {
  const geo = birdGeometry();
  const birds = [
    // radii, height offset (from the envelope's middle), tilt; speed, phase, flap rate, glide phase
    { orbit: [0.5, 0.42, 0.12, 0.08], motion: [0.42, 0.0, 15.0, 0.0] },
    { orbit: [0.62, 0.55, -0.02, 0.12], motion: [0.33, 2.4, 13.0, 2.2] },
    { orbit: [0.44, 0.58, 0.24, 0.06], motion: [-0.5, 4.3, 16.5, 4.1] },
  ];
  const ig = new THREE.InstancedBufferGeometry().copy(geo);
  ig.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(new Float32Array(birds.flatMap((b) => b.orbit)), 4));
  ig.setAttribute('aMotion', new THREE.InstancedBufferAttribute(new Float32Array(birds.flatMap((b) => b.motion)), 4));
  ig.instanceCount = birds.length;
  const uniforms = { uS: { value: SPAN }, uCenter: { value: new THREE.Vector3() }, uShow: { value: 1 } };
  const mesh = new THREE.Mesh(ig, litMaterial({ vertexShader: vert, fragmentShader: frag, uniforms }));
  mesh.frustumCulled = false;
  function update(center, k = 1) {
    mesh.visible = k > 0.01;
    uniforms.uCenter.value.copy(center);
    uniforms.uShow.value = Math.min(1, k * 1.4);
  }
  return { mesh, update };
}
