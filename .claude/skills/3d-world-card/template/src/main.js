import * as THREE from 'three';
import '@fontsource/hanken-grotesk/400.css';
import '@fontsource/hanken-grotesk/500.css';
import './ui.css';
import { CONFIG, CARD, COUNTS, LOOK, MOBILE } from './config.js';
import { smoothstep } from './noise.js';
import { rise, HT, nearLake, height as heightAt } from './terrain.js';
import { lightUniforms, SunShadow, buildContactMap, castsShadow } from './light.js';
import { buildTurf, buildGroundCaster, buildBlades, growth } from './grass.js';
import { buildForests, foliageGrowth } from './vegetation.js';
import { buildFlowers, scatterWild, buildFlowerMeshes, flowerGrowth } from './flowers.js';
import { buildLake } from './lake.js';
import { buildBalloon } from './balloon.js';
import { buildClouds } from './clouds.js';
import { buildFawn } from './deer.js';
import { buildKoi } from './koi.js';
import { buildSquirrel } from './squirrel.js';
import { buildButterfly } from './butterfly.js';
import { buildBirds } from './birds.js';
import { LAKE } from './terrain.js';

const params = new URLSearchParams(location.search);
for (const [id, key] of [['l-ig', 'instagram'], ['l-web', 'website'], ['l-in', 'linkedin']]) document.getElementById(id).href = CONFIG.links[key];

// ─── renderer / scene ───
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: params.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;   // only the balloon uses three's own lighting
renderer.toneMappingExposure = 1.18;
document.body.style.background = LOOK.background;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.004, 60);
const root = new THREE.Group();     // the slow breathing bob
const card = new THREE.Group();     // what the viewer turns
root.add(card);
// on a portrait screen the card turns a quarter so it fills the screen lengthwise
const turn = new THREE.Group();
turn.add(root);
scene.add(turn);
// three's lights, for the balloon only — the sun turns with the card like the rest
scene.add(new THREE.HemisphereLight(0xdfe6f0, 0x5c6340, 1.1));
const sunLight = new THREE.DirectionalLight(0xffe9a8, 2.2);
sunLight.position.copy(lightUniforms.uSunDir.value).multiplyScalar(5);
card.add(sunLight, sunLight.target);

const shadow = new SunShadow(renderer);
const stages = {};
let lake, balloon, clouds, squirrel, butterfly, birds;
const hitTargets = [];
const reflectHide = [];

// ─── build, layer by layer ───
async function build() {
  // 1 — a flat card, as thin as a real one
  const body = new THREE.Mesh(new THREE.BoxGeometry(CARD.W, CARD.H, CARD.T), new THREE.MeshBasicMaterial({ color: 0x1c2410 }));
  card.add(body);

  // 2 + 3 — ground (from the height map) and the greens
  const flowers = await buildFlowers();
  const masks = flowers.masks;
  const avoid = (face, x, y, pad = 0) => {
    for (const m of masks[face]) {
      const X = face === 'front' ? x : -x, p = (m.pad ?? 0) + pad;
      if (m.exact) { if (m.test(X, y)) return true; continue; }
      if (X > m.box[0] - p && X < m.box[2] + p && y > m.box[1] - p && y < m.box[3] + p) return true;
    }
    return false;
  };
  // a fawn grazing in the back meadow: keep its patch clear and the grass there shorter
  const fawn = buildFawn(flowerGrowth);
  {
    const X = -fawn.x, Y = fawn.y, R = fawn.r;
    masks.back.push({ test: (x, y) => Math.hypot(x - X, y - Y) < R, box: [X - R, Y - R, X + R, Y + R], pad: 0.04, len: 0.95 });
  }
  const forests = buildForests(avoid);
  scatterWild(flowers, avoid, forests.plants);
  buildContactMap(forests.spots);

  // spatial grid of plants, for grass zoning
  const G = 0.25, grid = new Map();
  for (const p of forests.plants) {
    const k = `${p.face}:${Math.floor(p.x / G)}:${Math.floor(p.y / G)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  }
  const plantDist = (face, x, y) => {
    let best = Infinity;
    const gx = Math.floor(x / G), gy = Math.floor(y / G);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const l = grid.get(`${face}:${gx + i}:${gy + j}`);
      if (l) for (const p of l) best = Math.min(best, Math.hypot(p.x - x, p.y - y) / Math.max(p.r, 0.02));
    }
    return best;   // in crown radii
  };
  const zone = (face, x, y) => {
    const X = face === 'front' ? x : -x;
    const z = { len: 1, cast: 0, dim: 1, wind: 1 };
    for (const m of masks[face]) {
      const reach = Math.max(0.1, m.reach ?? 0);
      if (X < m.box[0] - reach || X > m.box[2] + reach || y < m.box[1] - reach || y > m.box[3] + reach) continue;
      if (m.cap) { z.len = Math.min(z.len, 0.32); z.wind = 0.25; continue; }
      if (m.lenAt) {
        // trimmed lawn that follows the letters and grows back gradually: no box
        z.len = Math.min(z.len, m.lenAt(X, y));
        const s = m.softAt(X, y);
        z.thin = Math.max(z.thin ?? 0, 0.35 * s * (1 - s) * 4 * 0.5);
        continue;
      }
      if (m.test(X, y)) z.len = Math.min(z.len, m.len);
    }
    const pd = plantDist(face, x, y);
    if (pd < 1) { z.len *= 0.3; z.dim = 0.85; }
    else if (pd < 1.7) { z.len *= 0.65; z.cast = 1; }
    if (face === 'front' && nearLake(x, y, 0.12)) z.cast = 1;
    return z;
  };

  const turfF = buildTurf('front'), turfB = buildTurf('back', { height: 0.02 });
  stages.turf = new THREE.Group().add(turfF, turfB);
  card.add(stages.turf);
  const bladesF = buildBlades('front', COUNTS.blades, zone, { seed: 9 });
  const shortF = buildBlades('front', COUNTS.shortBlades, zone, { short: true, seed: 109 });
  const bladesB = buildBlades('back', COUNTS.backBlades, zone, { seed: 19 });
  const shortB = buildBlades('back', COUNTS.backShort, zone, { short: true, seed: 119 });
  stages.blades = new THREE.Group().add(bladesF, shortF, bladesB, shortB);
  card.add(stages.blades);
  reflectHide.push(bladesF, shortF, bladesB, shortB, turfB, turfF);
  window.__counts = { blades: bladesF.userData.count + shortF.userData.count, back: bladesB.userData.count + shortB.userData.count, ...forests.counts, flowers: flowers.list.length };

  // 4 — everything else: flowers, lilies, shrubs, trees
  const fm = buildFlowerMeshes(flowers.list);
  stages.flowers = fm.group;
  card.add(fm.group);
  card.add(fawn.mesh);
  castsShadow(fawn.mesh, shadow);
  stages.forests = forests.group;
  card.add(forests.group);
  lake = buildLake(renderer, { hideInReflection: reflectHide });
  card.add(lake);
  // a red squirrel on a tall conifer at the edge of the big wood, looking out over the lake
  {
    const cands = forests.conifers.filter((c) => c.face === 'front' && c.x > 0.3 && c.h > 0.5);
    const pick = (cands.length ? cands : forests.conifers.filter((c) => c.face === 'front'))
      .sort((a, b) => Math.hypot(a.x - LAKE.x, a.y - LAKE.y) - Math.hypot(b.x - LAKE.x, b.y - LAKE.y))[0];
    if (pick) {
      squirrel = buildSquirrel(pick, [LAKE.x, LAKE.y]);
      card.add(squirrel.mesh);
      castsShadow(squirrel.mesh, shadow);
      const fe = CLOSEUPS.find((v) => v.name === 'forest edge');
      // look straight at the squirrel's seat, from out over the lake
      const seat = squirrel.seat;
      fe.to = [seat.x, seat.y];
      fe.look = seat.z - (CARD.T / 2 + heightAt('front', seat.x, seat.y)) + 0.015;
      fe.az = THREE.MathUtils.radToDeg(Math.atan2(LAKE.y - pick.y, LAKE.x - pick.x)) - 25;
      fe.elev = 10; fe.dist = 0.38; fe.noClear = true;
    }
  }
  const koi = buildKoi();
  lake.add(koi);
  reflectHide.push(koi);

  // a butterfly hopping between the front's flowers
  butterfly = buildButterfly(flowers.list.filter((f) => f.s > 0), forests.spots.filter((t) => t.face === 'front'));
  card.add(butterfly.mesh);
  castsShadow(butterfly.mesh, shadow);
  stages.butterfly = butterfly.mesh;

  // 5 — the balloon and the clouds
  balloon = buildBalloon();
  card.add(balloon.group);
  birds = buildBirds();
  card.add(birds.mesh);
  castsShadow(birds.mesh, shadow);
  stages.birds = birds.mesh;
  clouds = buildClouds();
  card.add(clouds.group);

  // shadow casters: the hills, the woods, flower heads, the balloon
  for (const f of ['front', 'back']) { const g = buildGroundCaster(f); card.add(g); shadow.add(g); }
  for (const m of forests.casters) castsShadow(m, shadow);
  for (const m of fm.casters) castsShadow(m, shadow);
  balloon.group.traverse((o) => { if (o.isMesh) shadow.add(o); });

  // click targets on the back
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  for (const h of flowers.hits) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h.w, h.h), hitMat);
    m.rotation.y = Math.PI;
    m.position.set(h.x, h.y, -HT - 0.2);
    m.userData.url = CONFIG.links[h.key];
    card.add(m);
    hitTargets.push(m);
  }
}

// ─── the growth sequence ───
const TL = { rise: [0.6, 2.2], turf: [1.9, 3.2], blades: [2.8, 4.6], flowers: [4.2, 5.4], forests: [4.7, 6.6], balloon: [6.3, 8.0], clouds: [6.9, 8.6] };
const LABELS = [[0, 'a flat card'], [0.6, 'hills from a height map'], [1.9, 'a soft fuzzy undercoat'], [2.8, () => `${Math.round((window.__counts?.blades || 0) / 1000)},000 blades of grass`],
  [4.2, 'flowers, lilies, shrubs, trees'], [6.3, 'a hot air balloon, and clouds'], [8.6, '']];
const ease = (k, t) => smoothstep(TL[k][0], TL[k][1], t);
const stageEl = document.getElementById('stage');
let lastLabel = null;
let introT = params.has('instant') || params.has('shot') ? 99 : 0;
function applyIntro(t) {
  rise.value = ease('rise', t);
  growth.turf.value = ease('turf', t);
  growth.blades.value = ease('blades', t);
  flowerGrowth.value = ease('flowers', t);
  foliageGrowth.value = ease('forests', t);
  for (const k of ['flowers', 'forests']) if (stages[k] && !stages[k].userData.forceHide) stages[k].visible = ease(k, t) > 0.002;
  let label = [...LABELS].reverse().find(([s]) => t >= s)?.[1] ?? '';
  if (typeof label === 'function') label = label();
  if (label !== lastLabel) {
    lastLabel = label;
    stageEl.classList.add('swap');
    setTimeout(() => { stageEl.textContent = label; stageEl.classList.remove('swap'); }, 180);
  }
}

// ─── camera ───
let zoom = 1;
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const portrait = camera.aspect < 0.9;
  turn.rotation.z = portrait ? -Math.PI / 2 : 0;
  // on screen the card is W × H in landscape, H × W once turned for portrait
  const sw = portrait ? CARD.H : CARD.W, sh = portrait ? CARD.W : CARD.H;
  const fitW = sw / (portrait ? 0.74 : 0.55) / 2 / (t * camera.aspect);
  const fitH = sh / (portrait ? 0.6 : 0.62) / 2 / t;
  camera.userData.fit = Math.max(fitW, fitH);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ─── interaction: drag to look, it settles back square to the nearest face ───
const FRONT_Q = new THREE.Quaternion();
const BACK_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
let target = FRONT_Q;
let idle = introT > 50 ? 3 : -7, dragging = false, moved = 0;
const pointers = new Map();
let pinch0 = 0, zoom0 = 1;
const qTmp = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
card.quaternion.setFromEuler(new THREE.Euler(-0.85, 0.3, 0.05));     // watch it grow from a low three-quarter view

const axTmp = new THREE.Vector3(), turnInv = new THREE.Quaternion();
function rotateBy(dx, dy) {
  // drag directions are on the screen; express them in the (possibly turned) card's parent frame
  turnInv.copy(turn.quaternion).invert();
  qTmp.setFromAxisAngle(axTmp.copy(AY).applyQuaternion(turnInv), dx * 0.0085); card.quaternion.premultiply(qTmp);
  qTmp.setFromAxisAngle(axTmp.copy(AX).applyQuaternion(turnInv), dy * 0.0085); card.quaternion.premultiply(qTmp);
}
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dragging = true; moved = 0;
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoom; }
  hideHint();
});
canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) { hover(e); return; }
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  prev.x = e.clientX; prev.y = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, THREE.MathUtils.clamp(zoom0 * pinch0 / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), ZMIN, 1.3));
    return;
  }
  if (closeUp) exitCloseUp();
  moved += Math.abs(dx) + Math.abs(dy);
  rotateBy(dx, dy);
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
  if (closeUp) exitCloseUp();
  zoomAt(e.clientX, e.clientY, THREE.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.0015), ZMIN, 1.3));
  idle = 0; hideHint();
}, { passive: false });

// ─── zooming in homes in on whatever is under the pointer, right down to the blades ───
const ZMIN = 0.05;
const focusLocal = new THREE.Vector3();      // the card point the camera looks at
const focusWorld = new THREE.Vector3();
const planeHit = new THREE.Vector3();
function zoomAt(px, py, z) {
  const z0 = zoom;
  zoom = z;
  ndc.set((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  // where the pointer meets the card's face plane
  const nrm = new THREE.Vector3(0, 0, 1).applyQuaternion(card.getWorldQuaternion(new THREE.Quaternion()));
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(nrm, card.getWorldPosition(new THREE.Vector3()));
  if (!ray.ray.intersectPlane(plane, planeHit)) return;
  const local = card.worldToLocal(planeHit.clone());
  local.x = THREE.MathUtils.clamp(local.x, -CARD.W / 2, CARD.W / 2);
  local.y = THREE.MathUtils.clamp(local.y, -CARD.H / 2, CARD.H / 2);
  if (z < z0) focusLocal.lerp(local, 1 - z / z0);
  else focusLocal.multiplyScalar(Math.max(0, 1 - (z - z0) / Math.max(1e-3, 1 - z0)));
}

// ─── close-up views: the camera flies down to stand in the meadow ───
// each view looks at a point (card x,y + height `look`), from `dist` away at compass `az` and `elev` degrees up
const CLOSEUPS = [
  { name: 'the name in flowers', face: 'front', to: [-0.8, -0.5], look: 0.03, az: -115, elev: 30, dist: 1.05 },
  { name: 'lake shore', face: 'front', to: [0.56, -0.1], look: 0.0, az: -110, elev: 34, dist: 1.0 },
  { name: 'forest edge', face: 'front', to: [0.95, 0.38], look: 0.22, az: -135, elev: 18, dist: 1.25 },
  { name: 'the stag', face: 'back', to: [-0.35, 0.44], look: 0.2, az: 215, elev: 14, dist: 1.0 },
];
let closeUp = null, cuIndex = -1;
const cuFrom = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
const cuTo = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
function cardPoint(face, [x, y], h) {
  const s = face === 'front' ? 1 : -1;
  return new THREE.Vector3(x, y, s * (CARD.T / 2 + heightAt(face, x, y) + h));
}
function nextCloseUp() {
  cuIndex = (cuIndex + 1) % CLOSEUPS.length;
  const v = CLOSEUPS[cuIndex];
  target = v.face === 'front' ? FRONT_Q : BACK_Q;
  // start the flight from wherever the camera is now (in card space)
  cuFrom.pos.copy(card.worldToLocal(camera.position.clone()));
  cuFrom.look.copy(card.worldToLocal(focusWorld.clone()));
  cuTo.look.copy(cardPoint(v.face, v.to, v.look));
  const a = THREE.MathUtils.degToRad(v.az), e = THREE.MathUtils.degToRad(v.elev), sgn = v.face === 'front' ? 1 : -1;
  cuTo.pos.copy(cuTo.look).add(new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), sgn * Math.sin(e)).multiplyScalar(v.dist));
  // never land inside the grass: keep the eye a little above the blade tops (and the ground along the way)
  let clear = 0;
  for (let i = 1; i <= 8; i++) {
    const p = cuTo.look.clone().lerp(cuTo.pos, 0.55 + 0.45 * (i / 8));
    clear = Math.max(clear, CARD.T / 2 + heightAt(v.face, p.x, p.y) + 0.3 - sgn * p.z);
  }
  if (!v.noClear) cuTo.pos.z += sgn * Math.max(0, clear);
  closeUp = { v, t: 0 };
  idle = 99;
  stageEl.textContent = v.name;
  document.getElementById('closeup').classList.add('on');
  hideHint();
}
function exitCloseUp() {
  closeUp = null;
  stageEl.textContent = '';
  document.getElementById('closeup').classList.remove('on');
  zoom = 1; focusLocal.set(0, 0, 0);
}
document.getElementById('closeup').addEventListener('click', nextCloseUp);

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const pick = (e, objs) => { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); return ray.intersectObjects(objs, false)[0]; };
const facingBack = () => new THREE.Vector3(0, 0, 1).applyQuaternion(card.quaternion).z < 0;
function click(e) {
  if (!balloon) return;
  if (facingBack()) { const h = pick(e, hitTargets); if (h) { window.open(h.object.userData.url, '_blank', 'noopener'); return; } }
  if (pick(e, balloon.pickables)) flip();
}
function hover(e) {
  if (!balloon) return;
  canvas.style.cursor = (facingBack() && pick(e, hitTargets)) || pick(e, balloon.pickables) ? 'pointer' : 'grab';
}
function flip() { if (closeUp) exitCloseUp(); zoom = 1; focusLocal.set(0, 0, 0); target = facingBack() ? FRONT_Q : BACK_Q; idle = 99; hideHint(); }
document.getElementById('flip').addEventListener('click', flip);
addEventListener('keydown', (e) => { if (e.key === 'f' || e.key === ' ') flip(); });
const hint = document.getElementById('hint');
let hintHidden = false;
function hideHint() { if (!hintHidden) { hintHidden = true; hint.classList.add('gone'); } }

// ─── loop ───
const clock = new THREE.Clock();
let ready = false, frameN = 0, shadowDirty = true;
const camCard = new THREE.Vector3();
const SUN0 = lightUniforms.uSunDir.value.clone();
let sunSide = 1;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  if (ready && introT < 50 && !params.has('freeze')) introT += dt;
  if (ready) applyIntro(introT);

  if (!dragging) {
    idle += dt;
    if (idle > 1.4) {
      if (idle < 90) target = facingBack() ? BACK_Q : FRONT_Q;
      card.quaternion.slerp(target, 1 - Math.pow(0.1, dt));
      if (idle > 90 && card.quaternion.angleTo(target) < 0.01) idle = 2;
    }
  }
  root.position.y = Math.sin((t / 4.2) * Math.PI * 2) * 0.035;
  root.rotation.x = THREE.MathUtils.degToRad(3.5) * Math.sin((t / 6.1) * Math.PI * 2) * 0.3;
  root.rotation.z = THREE.MathUtils.degToRad(1.6) * Math.sin((t / 7.3) * Math.PI * 2) * 0.3;
  if (closeUp) {
    // keep the card squared to the chosen face and fly the camera down into the meadow
    card.quaternion.slerp(target, 1 - Math.pow(0.02, dt));
    closeUp.t = Math.min(1, closeUp.t + dt / 1.8);
    const k = closeUp.t * closeUp.t * (3 - 2 * closeUp.t);
    const drift = new THREE.Vector3(Math.sin(t * 0.21) * 0.02, Math.cos(t * 0.17) * 0.015, 0);
    const pos = cuFrom.pos.clone().lerp(cuTo.pos, k).add(drift.multiplyScalar(k));
    // arc the flight up a little so it doesn't skim through trees
    pos.z += Math.sign(cuTo.pos.z || 1) * Math.sin(Math.PI * k) * 0.6 * (1 - k * 0.3);
    const look = cuFrom.look.clone().lerp(cuTo.look, k);
    scene.updateMatrixWorld();
    camera.position.copy(card.localToWorld(pos));
    camera.up.copy(new THREE.Vector3(0, 0, Math.sign(cuTo.pos.z || 1)).applyQuaternion(card.getWorldQuaternion(new THREE.Quaternion())))
      .lerp(new THREE.Vector3(0, 1, 0), 1 - k).normalize();
    focusWorld.copy(card.localToWorld(look));
    camera.lookAt(focusWorld);
  } else {
    scene.updateMatrixWorld();
    focusWorld.copy(card.localToWorld(focusLocal.clone()));
    // ease the look point back to the middle as the camera pulls out
    camera.up.set(0, 1, 0);
    camera.position.copy(focusWorld).add(new THREE.Vector3(0, 0, camera.userData.fit * zoom));
    camera.lookAt(focusWorld);
  }

  scene.updateMatrixWorld();
  camCard.copy(camera.position);
  card.worldToLocal(camCard);
  lightUniforms.uCamCard.value.copy(camCard);
  lightUniforms.uTime.value = t;
  balloon?.update(t, ready ? ease('balloon', introT) : 0);
  clouds?.update(t, ready ? ease('clouds', introT) : 0);
  squirrel?.update(t, ready ? ease('forests', introT) : 0);
  if (butterfly && !butterfly.mesh.userData.forceHide) butterfly.update(params.has('bft') ? +params.get('bft') : t, ready ? ease('flowers', introT) : 0);
  if (birds && balloon && !birds.mesh.userData.forceHide) birds.update(balloon.center, ready ? ease('balloon', introT) : 0);
  if (lake) lake.visible = rise.value > 0.98;

  // the sun shines on whichever face you're looking at; it swings over as the card turns
  const want = camCard.z >= 0 ? 1 : -1;
  if (Math.abs(sunSide - want) > 1e-3) {
    sunSide += (want - sunSide) * Math.min(1, dt * 5);
    if (Math.abs(sunSide - want) < 0.01) sunSide = want;
    const z = SUN0.z * Math.sign(sunSide) * Math.max(0.15, Math.abs(sunSide));
    lightUniforms.uSunDir.value.set(SUN0.x, SUN0.y, z).normalize();
    sunLight.position.copy(lightUniforms.uSunDir.value).multiplyScalar(5);
    shadow.aim();
    shadowDirty = true;
  }

  // the shadow map: re-drawn while things grow, then now and then for the drifting balloon
  if (ready) {
    const growing = introT < TL.balloon[1] + 0.2;
    if (shadowDirty || (growing && frameN % 2 === 0) || frameN % 4 === 0) { shadow.render(scene, card); shadowDirty = false; }
  }
  frameN++;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

build().then(() => {
  ready = true;
  document.getElementById('loader').classList.add('gone');
  document.body.classList.add('ready');
  window.__ready = true;
  if (params.has('back')) { card.quaternion.copy(BACK_Q); target = BACK_Q; idle = 3; }
  if (params.has('front')) { card.quaternion.copy(FRONT_Q); idle = 3; }
  if (params.has('angle')) { card.quaternion.setFromEuler(new THREE.Euler(-0.95, 0.45, 0.1)); idle = -1e9; }
  if (params.has('side')) { card.quaternion.setFromEuler(new THREE.Euler(-1.4, 0.0, 0.0)); idle = -1e9; }
  if (params.has('backangle')) { card.quaternion.copy(BACK_Q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(1.0, 0.25, 0.0))); idle = -1e9; }
  if (params.has('edge')) { card.quaternion.setFromEuler(new THREE.Euler(-1.2, 0.9, 0.7)); idle = -1e9; }
  if (params.has('t')) { introT = +params.get('t'); idle = -1e9; }
  if (params.has('zoom')) zoom = +params.get('zoom');
  if (params.has('cu')) { cuIndex = +params.get('cu') - 2; nextCloseUp(); closeUp.t = 1; }
  for (const k of (params.get('hide') || '').split(',')) if (stages[k]) stages[k].visible = false, stages[k].userData.forceHide = true;
}).catch((e) => { console.error(e); document.getElementById('loader').textContent = 'could not grow the meadow: ' + e.message; });
requestAnimationFrame(frame);
