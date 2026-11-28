import * as THREE from 'three';
import '@fontsource/hanken-grotesk/400.css';
import '@fontsource/hanken-grotesk/500.css';
import './ui.css';
import { CONFIG, CARD } from './config.js';
import { rng } from './noise.js';
import { buildBody, sampleSurface, pondR, HT } from './terrain.js';
import { buildGrass } from './grass.js';
import { layout, buildBushes, buildTrees, buildFlowerMesh, flowerGeometry, pickFlowerColor } from './vegetation.js';
import { loadFonts, buildCardText } from './flowerText.js';
import { buildPond, buildRocks } from './pond.js';
import { buildBalloon, buildClouds } from './balloon.js';

const params = new URLSearchParams(location.search);
const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700;
const quality = params.get('q') || (isMobile ? 'low' : 'high');
const GRASS = { high: 240000, mid: 150000, low: 90000 }[quality] ?? 150000;

// ─── renderer / scene ───
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: params.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.75 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

const sunDir = new THREE.Vector3(-0.5, 0.62, 0.78).normalize();
scene.add(new THREE.HemisphereLight(0xfff4ea, 0x4d5a2c, 1.15));
const sun = new THREE.DirectionalLight(0xffefd2, 2.4);
sun.position.copy(sunDir).multiplyScalar(10);
scene.add(sun);

const root = new THREE.Group();   // gentle floating bob
const card = new THREE.Group();   // user rotation
root.add(card);
scene.add(root);

document.getElementById('l-ig').href = CONFIG.links.instagram;
document.getElementById('l-web').href = CONFIG.links.website;
document.getElementById('l-in').href = CONFIG.links.linkedin;

// ─── build the meadow ───
const loader = document.getElementById('loader');
let grass, pond, balloon, clouds;
const hitTargets = [];

async function build() {
  await loadFonts();
  const text = buildCardText();
  const veg = layout(text.avoid);

  card.add(buildRocks(veg.rocks));
  card.add(buildBushes(veg.bushes));
  card.add(buildTrees(veg.trees));
  card.add(buildBody());

  // every occluder is registered now, so grass can bake its shade
  grass = buildGrass(GRASS, sunDir, text.lowGrass);
  card.add(grass);

  pond = buildPond(sunDir);
  card.add(pond.group);

  // scattered wildflowers + little clumps
  const r = rng(21);
  const wild = [];
  const okFor = (s) => {
    if (s.face === 'front' && pondR(s.x, s.y) < 1.12) return false;
    if (s.face !== 'side' && text.avoid(s.face, s.x, s.y, 0.05)) return false;
    return true;
  };
  for (let i = 0; i < GRASS / 90; i++) {
    const s = sampleSurface(r, { front: 0.54, back: 0.46, side: 0 });
    if (!okFor(s)) continue;
    wild.push({ p: s.p.addScaledVector(s.n, 0.07 + r() * 0.12), n: s.n, size: 0.018 + r() * 0.016, color: pickFlowerColor(r) });
  }
  for (let c = 0; c < 46; c++) {
    const s0 = sampleSurface(r, { front: 0.6, back: 0.4, side: 0 });
    const tint = r() < 0.5 ? '#f08aa3' : r() < 0.5 ? '#9d93e6' : '#fbf7ee';
    for (let i = 0; i < 14; i++) {
      const x = s0.x + (r() - 0.5) * 0.28, y = s0.y + (r() - 0.5) * 0.22;
      const s = { face: s0.face, x, y };
      if (Math.abs(x) > CARD.W / 2 - 0.05 || Math.abs(y) > CARD.H / 2 - 0.05 || !okFor(s)) continue;
      const surf = sampleAt(s0.face, x, y);
      wild.push({ p: surf.p.addScaledVector(surf.n, 0.1 + r() * 0.1), n: surf.n, size: 0.017 + r() * 0.012, color: r() < 0.75 ? tint : '#f4b72e' });
    }
  }
  const geo = flowerGeometry();
  card.add(buildFlowerMesh([...text.front, ...text.back, ...wild, ...pond.blooms], geo));

  balloon = buildBalloon();
  card.add(balloon.group);
  clouds = buildClouds();
  card.add(clouds.group);

  // invisible click targets on the back (QR + icons)
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  for (const h of text.hits) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h.w, h.h), hitMat);
    m.rotation.y = Math.PI;
    m.position.set(-h.u, h.v, -HT - 0.25);
    m.userData.url = CONFIG.links[h.key];
    card.add(m);
    hitTargets.push(m);
  }
}

import { frontPoint, frontNormal, backPoint, backNormal } from './terrain.js';
function sampleAt(face, x, y) {
  return face === 'front' ? { p: frontPoint(x, y), n: frontNormal(x, y) } : { p: backPoint(x, y), n: backNormal(x, y) };
}

// ─── camera fit ───
let zoom = 1;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const fitW = (CARD.W * 1.22) / 2 / (t * camera.aspect);
  const fitH = (CARD.H * 1.55) / 2 / t;
  camera.userData.fit = Math.max(fitW, fitH);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ─── interaction: free rotate, inertia, ease back to nearest face ───
const FRONT_Q = new THREE.Quaternion();
const BACK_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
let target = FRONT_Q;
let idle = 0, dragging = false, moved = 0;
const vel = new THREE.Vector2();
const pointers = new Map();
let pinchStart = 0, zoomStart = 1;
const qTmp = new THREE.Quaternion();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);

// arrive with a slight tilt so the depth reads immediately
card.quaternion.setFromEuler(new THREE.Euler(-0.55, 0.35, 0.05));

function rotateBy(dx, dy) {
  qTmp.setFromAxisAngle(AY, dx * 0.0065); card.quaternion.premultiply(qTmp);
  qTmp.setFromAxisAngle(AX, dy * 0.0065); card.quaternion.premultiply(qTmp);
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dragging = true; moved = 0; vel.set(0, 0);
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStart = Math.hypot(a.x - b.x, a.y - b.y); zoomStart = zoom;
  }
  hideHint();
});
canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) { hover(e); return; }
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  prev.x = e.clientX; prev.y = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    zoom = THREE.MathUtils.clamp(zoomStart * pinchStart / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), 0.38, 1.35);
    return;
  }
  moved += Math.abs(dx) + Math.abs(dy);
  rotateBy(dx, dy);
  vel.set(dx, dy);
  idle = 0;
});
const end = (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size) return;
  dragging = false;
  if (moved < 6) click(e);
};
canvas.addEventListener('pointerup', end);
canvas.addEventListener('pointercancel', end);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom = THREE.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.0012), 0.38, 1.35);
  hideHint();
}, { passive: false });

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pick(e, objs) {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(objs, false)[0];
}
function facingBack() {
  return new THREE.Vector3(0, 0, 1).applyQuaternion(card.quaternion).z < 0;
}
function click(e) {
  if (!balloon) return;
  if (facingBack()) {
    const h = pick(e, hitTargets);
    if (h) { window.open(h.object.userData.url, '_blank', 'noopener'); return; }
  }
  if (pick(e, balloon.pickables)) flip();
}
function hover(e) {
  if (!balloon) return;
  const over = (facingBack() && pick(e, hitTargets)) || pick(e, balloon.pickables);
  canvas.style.cursor = over ? 'pointer' : 'grab';
}
function flip() {
  target = facingBack() ? FRONT_Q : BACK_Q;
  idle = 99; vel.set(0, 0);
  hideHint();
}
document.getElementById('flip').addEventListener('click', flip);
addEventListener('keydown', (e) => { if (e.key === 'f' || e.key === ' ') flip(); });

const hint = document.getElementById('hint');
let hintHidden = false;
function hideHint() { if (!hintHidden) { hintHidden = true; hint.classList.add('gone'); } }

// ─── loop ───
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (!dragging) {
    if (vel.lengthSq() > 0.01) { rotateBy(vel.x, vel.y); vel.multiplyScalar(0.93); }
    idle += dt;
    if (idle > 2.6 || idle > 90) {
      if (idle < 90) target = facingBack() ? BACK_Q : FRONT_Q;
      card.quaternion.slerp(target, 1 - Math.pow(0.04, dt));
      if (idle > 90 && card.quaternion.angleTo(target) < 0.01) idle = 3;
    }
  }
  // floating bob
  root.position.y = Math.sin(t * 0.7) * 0.05;
  root.rotation.x = Math.sin(t * 0.5) * 0.015;
  root.rotation.z = Math.sin(t * 0.33) * 0.01;

  const dist = camera.userData.fit * zoom;
  camera.position.set(0, 0, dist);
  camera.lookAt(0, 0, 0);

  if (grass) grass.material.uniforms.uTime.value = t;
  pond?.update(t);
  balloon?.update(t);
  clouds?.update(t);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

build().then(() => {
  loader.classList.add('gone');
  document.body.classList.add('ready');
  window.__ready = true;
  if (params.has('back')) { card.quaternion.copy(BACK_Q); target = BACK_Q; }
  if (params.has('front')) { card.quaternion.copy(FRONT_Q); }
  if (params.has('angle')) { card.quaternion.setFromEuler(new THREE.Euler(-0.9, 0.5, 0.1)); idle = -1e9; }
  if (params.has('side')) { card.quaternion.setFromEuler(new THREE.Euler(-1.35, 0, 0)); idle = -1e9; }
});
requestAnimationFrame(frame);
