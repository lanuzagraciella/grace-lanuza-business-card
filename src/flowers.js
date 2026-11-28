// LAYER 4a — flowers on real stems: daisies, purple/blue spikes, white umbels.
// The same flowers spell the name on the front, and on the back draw the QR
// code, the Instagram / website / LinkedIn marks and the trail between them.
import * as THREE from 'three';
import QRCode from 'qrcode';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, fbm, smoothstep } from './noise.js';
import { CARD, CONFIG, LAYOUT, LOOK, DETAIL } from './config.js';
import { point, normal, sideSign, toCard, nearLake, edgeDist, QR, HW, HH } from './terrain.js';
import { LIGHT_GLSL, litMaterial, col } from './light.js';
import { WIND_GLSL } from './grass.js';

import scriptUrl from '@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff2?url';
import groteskUrl from '@fontsource/hanken-grotesk/files/hanken-grotesk-latin-700-normal.woff2?url';

export async function loadFonts() {
  const faces = [
    new FontFace('CardScript', `url(${scriptUrl})`, { weight: '700' }),
    new FontFace('CardGrotesk', `url(${groteskUrl})`, { weight: '700' }),
  ];
  await Promise.all(faces.map(async (f) => document.fonts.add(await f.load())));
}

// ── masks drawn on a canvas, in "as seen" card units (x right, y up) ──
const SOFT_REACH = 0.14;   // how far the trimmed lawn reaches past the flowers
const trimLen = (soft, low) => low + (1 - low) * (1 - smoothstep(0.04, 0.75, soft));

function canvasMask(cx, cy, w, h, ppu, draw) {
  const PW = Math.round(w * ppu), PH = Math.round(h * ppu);
  const cv = document.createElement('canvas');
  cv.width = PW; cv.height = PH;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  const px = (x) => (x - (cx - w / 2)) * ppu, py = (y) => ((cy + h / 2) - y) * ppu;
  draw(ctx, { px, py, ppu, PW, PH });
  const data = ctx.getImageData(0, 0, PW, PH).data;
  const test = (x, y) => {
    const i = Math.floor(px(x)), j = Math.floor(py(y));
    return i >= 0 && j >= 0 && i < PW && j < PH && data[(j * PW + i) * 4 + 3] > 110;
  };
  // a blurred copy, reaching a little past the shape: how close (0..1) a point is to it
  const M = Math.round(SOFT_REACH * ppu);
  const sc = document.createElement('canvas');
  sc.width = PW + 2 * M; sc.height = PH + 2 * M;
  const sctx = sc.getContext('2d', { willReadFrequently: true });
  sctx.filter = `blur(${Math.round(M * 0.45)}px)`;
  sctx.drawImage(cv, M, M);
  const sdata = sctx.getImageData(0, 0, sc.width, sc.height).data;
  const soft = (x, y) => {
    const i = Math.floor(px(x)) + M, j = Math.floor(py(y)) + M;
    if (i < 0 || j < 0 || i >= sc.width || j >= sc.height) return 0;
    return Math.min(1, sdata[(j * sc.width + i) * 4 + 3] / 255 * 2.2);
  };
  return { test, soft, box: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2] };
}
const seenToCard = (face, X) => sideSign(face) * X;
const uvToSeen = ([u, v]) => [(u - 0.5) * CARD.W, (v - 0.5) * CARD.H];

// ── flower heads ──
function daisyGeo() {
  const parts = [];
  const disc = (cx, cy, rx, ry, rot, z, part, seg = 10) => {
    const pos = [cx, cy, z], pa = [part];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, lx = Math.cos(a) * rx, ly = Math.sin(a) * ry;
      pos.push(cx + lx * Math.cos(rot) - ly * Math.sin(rot), cy + lx * Math.sin(rot) + ly * Math.cos(rot), z + (part ? 0 : 0.18 * Math.hypot(cx + lx * Math.cos(rot), cy + lx * Math.sin(rot))));
      pa.push(part);
    }
    const idx = [];
    for (let i = 1; i <= seg; i++) idx.push(0, i, i + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(pa, 1));
    g.setIndex(idx);
    return g.toNonIndexed();
  };
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(disc(Math.cos(a) * 0.58, Math.sin(a) * 0.58, 0.42, 0.16, a, 0, 0, 8));
  }
  parts.push(disc(0, 0, 0.3, 0.3, 0, 0.08, 1, 12));
  return mergeGeometries(parts);
}
function spikeGeo() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const s = 0.55 * (1 - i * 0.12);
    const g = new THREE.OctahedronGeometry(s, 0);
    g.scale(1, 1, 0.8);
    g.translate(0, 0, i * 0.42);
    g.deleteAttribute('uv');
    const pa = new Float32Array(g.attributes.position.count).fill(0);
    g.setAttribute('aPart', new THREE.BufferAttribute(pa, 1));
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('normal'); return g; }));
}
function umbelGeo() {
  const parts = [];
  const pts = [[0, 0], ...Array.from({ length: 7 }, (_, i) => [Math.cos(i / 7 * 6.283) * 0.62, Math.sin(i / 7 * 6.283) * 0.62])];
  for (const [x, y] of pts) {
    const g = new THREE.CircleGeometry(0.3, 7);
    g.translate(x, y, 0.25 * (1 - Math.hypot(x, y)));
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(0), 1));
    parts.push(g.toNonIndexed());
  }
  return mergeGeometries(parts);
}

const headVert = /* glsl */ `
${WIND_GLSL}
uniform float uGrowP;
in float aPart;
in vec4 aBase;   // stem base + signed stem height
in vec3 aColor;
in float aPhase;
out vec3 vCard;
out vec3 vN;
out vec3 vColor;
out float vPart;
void main() {
  vec3 top = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 p = (instanceMatrix * vec4(position, 1.0)).xyz;
  p = aBase.xyz + (p - aBase.xyz) * uGrowP;
  p.xy += windLean(aBase.xy, uTime, 2.5, aPhase) * abs(aBase.w) * uGrowP;
  vN = normalize(mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0) + (p - (aBase.xyz + (top - aBase.xyz) * uGrowP)) * 6.0);
  vCard = p; vColor = aColor; vPart = aPart;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const headFrag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform vec3 uCenter;
in vec3 vCard;
in vec3 vN;
in vec3 vColor;
in float vPart;
out vec4 outColor;
void main() {
  #ifndef DEPTH_PASS
  vec3 c = mix(vColor, uCenter, step(0.5, vPart));
  lightAt = vCard;
  lightThrough = 0.45;
  lightThroughTint = vec3(1.0, 0.97, 0.85);
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamCard - vCard);
  if (dot(n, v) < 0.0) n = -n;
  outColor = vec4(shade(n, c, v), 1.0);
  #endif
}`;
const stemVert = /* glsl */ `
${WIND_GLSL}
uniform float uGrowP;
in vec2 aStrip;
in vec4 aBase;
in vec4 aDir;    // stem direction xyz + phase
out float vT;
out vec3 vCard;
out vec3 vN;
void main() {
  float t = aStrip.y;
  float h = abs(aBase.w) * uGrowP;
  vec3 up = normalize(aDir.xyz);
  vec3 side = normalize(cross(up, vec3(0.31, 0.95, 0.0)));
  vec2 w = windLean(aBase.xy, uTime, 2.5, aDir.w);
  vec3 p = aBase.xyz + up * h * t + vec3(w, 0.0) * h * t * t + side * aStrip.x * 0.0018;
  vT = t; vCard = p; vN = normalize(cross(side, up) + up * 0.6);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const stemFrag = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
uniform vec3 uRoot;
uniform vec3 uMid;
uniform vec3 uTip;
in float vT;
in vec3 vCard;
in vec3 vN;
out vec4 outColor;
void main() {
  #ifndef DEPTH_PASS
  vec3 c = mix(uRoot, uMid, smoothstep(0.0, 0.18, vT));
  c = mix(c, uTip, smoothstep(0.18, 0.85, vT));
  c *= mix(0.4, 1.0, smoothstep(0.0, 0.55, vT));
  lightAt = vCard;
  lightThrough = 0.5;
  outColor = vec4(shade(vN, c, normalize(uCamCard - vCard)), 1.0);
  #endif
}`;

export const flowerGrowth = { value: 0 };

function buildFlowerMeshes(list) {
  const group = new THREE.Group();
  // stems
  const seg = 4, strip = [], idx = [];
  for (let i = 0; i <= seg; i++) strip.push(-1, i / seg, 1, i / seg);
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const sg = new THREE.InstancedBufferGeometry();
  sg.setAttribute('aStrip', new THREE.Float32BufferAttribute(strip, 2));
  sg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((strip.length / 2) * 3), 3));
  sg.setIndex(idx);
  const aBase = new Float32Array(list.length * 4), aDir = new Float32Array(list.length * 4);
  list.forEach((f, i) => {
    aBase.set([f.base.x, f.base.y, f.base.z, f.h * f.s], i * 4);
    aDir.set([f.up.x, f.up.y, f.up.z, f.phase], i * 4);
  });
  sg.setAttribute('aBase', new THREE.InstancedBufferAttribute(aBase, 4));
  sg.setAttribute('aDir', new THREE.InstancedBufferAttribute(aDir, 4));
  sg.instanceCount = list.length;
  const stems = new THREE.Mesh(sg, litMaterial({
    vertexShader: stemVert, fragmentShader: stemFrag,
    uniforms: { uGrowP: flowerGrowth, uRoot: col(LOOK.grass.root), uMid: col(LOOK.grass.mid), uTip: col(LOOK.grass.tip) },
  }));
  stems.frustumCulled = false;
  group.add(stems);

  const geos = { daisy: daisyGeo(), spike: spikeGeo(), umbel: umbelGeo() };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), s = new THREE.Vector3(), c = new THREE.Color();
  const r = rng(77);
  const casters = [];
  for (const kind of Object.keys(geos)) {
    const items = list.filter((f) => f.kind === kind);
    if (!items.length) continue;
    const geo = geos[kind].clone();
    const mesh = new THREE.InstancedMesh(geo, null, items.length);
    const b = new Float32Array(items.length * 4), colr = new Float32Array(items.length * 3), ph = new Float32Array(items.length);
    items.forEach((f, i) => {
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), f.headUp);
      q2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), r() * Math.PI * 2);
      q.multiply(q2);
      m.compose(f.top, q, s.setScalar(f.headR));
      mesh.setMatrixAt(i, m);
      b.set([f.base.x, f.base.y, f.base.z, f.h * f.s], i * 4);
      c.set(f.color).convertLinearToSRGB();
      colr.set([c.r, c.g, c.b], i * 3);
      ph[i] = f.phase;
    });
    geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(b, 4));
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(colr, 3));
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
    mesh.material = litMaterial({
      vertexShader: headVert, fragmentShader: headFrag,
      uniforms: { uGrowP: flowerGrowth, uCenter: col(LOOK.flowers.center) },
    });
    mesh.frustumCulled = false;
    group.add(mesh);
    casters.push(mesh);
  }
  return { group, casters };
}

// ── colours ──
const KIND = { yellow: 'daisy', white: 'daisy', pink: 'daisy', purple: 'spike', blue: 'spike' };
const HEIGHT_BY = { yellow: 0.85, purple: 1.05, blue: 1.2, pink: 0.75, white: 1.1 };
function pick(r, mix) {
  let t = r();
  for (const [k, w] of Object.entries(mix)) { if ((t -= w) <= 0) return k; }
  return 'white';
}
function shadeColor(name, r, sat = 0.75) {
  const c = new THREE.Color(LOOK.flowers[name]);
  const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h + (r() - 0.5) * 0.02, hsl.s * sat, hsl.l);
  if (r() < 0.22) c.lerp(new THREE.Color('#ffffff'), 0.4 * r());      // some paler blooms
  return '#' + c.getHexString();
}

export async function buildFlowers() {
  await loadFonts();
  const r = rng(13);
  const list = [];
  const masks = { front: [], back: [] };
  const hits = [];

  const make = (face, x, y, opt) => {
    const base = point(face, x, y);
    const s = sideSign(face);
    const n = normal(face, x, y);
    const lean = (opt.lean ?? 10) * Math.PI / 180;
    const la = r() * Math.PI * 2;
    const up = new THREE.Vector3(0, 0, s).lerp(n, 0.3).add(new THREE.Vector3(Math.cos(la), Math.sin(la), 0).multiplyScalar(Math.sin(lean) * r())).normalize();
    const h = opt.h;
    const top = base.clone().addScaledVector(up, h);
    const headUp = up.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.5, 0).multiplyScalar(0.32)).normalize();
    list.push({ base, s, up, h, top, headUp, headR: opt.headR, kind: opt.kind, color: opt.color, phase: r() });
  };
  const fill = (face, mask, spacing, jitter, opt) => {
    const [x0, y0, x1, y1] = mask.box;
    let n = 0;
    for (let Y = y0; Y < y1; Y += spacing)
      for (let X = x0; X < x1; X += spacing) {
        const xs = X + (r() - 0.5) * spacing * jitter * 2, ys = Y + (r() - 0.5) * spacing * jitter * 2;
        if (!mask.test(xs, ys)) continue;
        const name = pick(r, opt.mix);
        make(face, seenToCard(face, xs), ys, {
          h: 0.11 * (HEIGHT_BY[name] ** 0.3) * (opt.hScale ?? 1),
          headR: 0.017 * (opt.headScale ?? 0.85) * (0.88 + r() * 0.24) * (KIND[name] === 'spike' ? 0.75 : 1),
          kind: opt.kind ?? KIND[name], color: shadeColor(name, r), lean: opt.lean ?? 10,
        });
        n++;
      }
    return n;
  };

  // ── FRONT: the name ──
  const [NX, NY] = uvToSeen(LAYOUT.name.c);
  const NW = LAYOUT.name.width * CARD.W, NH = NW * 0.5;
  const nameMask = canvasMask(NX, NY, NW, NH, 260, (ctx, t) => {
    let size = t.PH * 0.92;
    ctx.font = `700 ${size}px CardScript`;
    const w = ctx.measureText(CONFIG.name).width;
    if (w > t.PW * 0.96) { size *= (t.PW * 0.96) / w; ctx.font = `700 ${size}px CardScript`; }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.035;
    ctx.translate(t.PW / 2, t.PH * 0.52); ctx.rotate(-0.06);
    ctx.strokeText(CONFIG.name, 0, 0); ctx.fillText(CONFIG.name, 0, 0);
  });
  masks.front.push({ test: nameMask.test, box: nameMask.box, pad: 0.06, reach: SOFT_REACH, lenAt: (x, y) => trimLen(nameMask.soft(x, y), 0.14), softAt: nameMask.soft });
  fill('front', nameMask, 0.016 / Math.sqrt(DETAIL > 0.6 ? 1 : 0.8), 0.35,
    { mix: { yellow: 0.19, purple: 0.18, blue: 0.15, pink: 0.08, white: 0.4 }, headScale: 1.0, hScale: 1.05, lean: 6 });

  // ── BACK: the QR code ──
  const qr = QRCode.create(CONFIG.qrUrl, { errorCorrectionLevel: 'M' });
  const N = qr.modules.size;
  const QXs = -QR.x;                  // as-seen x on the back
  const mod = QR.side / N;
  const qrColors = [['#efe6d2', 0.7], ['#e6cfc9', 0.15], ['#ece0b8', 0.15]];
  for (let row = 0; row < N; row++)
    for (let c = 0; c < N; c++) {
      if (!qr.modules.get(row, c)) continue;
      const xs = QXs - QR.side / 2 + (c + 0.5) * mod, ys = QR.y + QR.side / 2 - (row + 0.5) * mod;
      const finder = (row < 7 && c < 7) || (row < 7 && c >= N - 7) || (row >= N - 7 && c < 7);
      let t = r(), color = qrColors[0][0];
      for (const [cc, w] of qrColors) { if ((t -= w) <= 0) { color = cc; break; } }
      // each module a little posy: one daisy plus a few small blooms filling its corners
      const hh = 0.06 + r() * 0.03;
      make('back', seenToCard('back', xs + (r() - 0.5) * mod * 0.1), ys + (r() - 0.5) * mod * 0.1, {
        h: hh, headR: mod * 0.68 * (finder ? 1.12 : 1) * (0.92 + 0.16 * r()), kind: 'daisy', color, lean: 2,
      });
      for (const [du, dv] of [[-0.25, -0.25], [0.25, 0.25], [-0.25, 0.25], [0.25, -0.25]]) {
        make('back', seenToCard('back', xs + du * mod), ys + dv * mod, { h: hh - 0.008, headR: mod * 0.36, kind: 'umbel', color: '#f3ecdc', lean: 2 });
      }
    }
  const qrBox = [QXs - QR.side / 2, QR.y - QR.side / 2, QXs + QR.side / 2, QR.y + QR.side / 2];
  const pad = mod * 2;
  masks.back.push({ test: (x, y) => x > qrBox[0] - pad && x < qrBox[2] + pad && y > qrBox[1] - pad && y < qrBox[3] + pad, box: qrBox, pad: 0.1, len: 0.3, cap: 0.05 });
  hits.push({ key: 'website', face: 'back', x: seenToCard('back', QXs), y: QR.y, w: QR.side, h: QR.side });

  // ── BACK: the trail with the three marks ──
  const path = LAYOUT.trail.map(uvToSeen);
  const segs = []; let total = 0;
  for (let i = 1; i < path.length; i++) { const l = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); segs.push(l); total += l; }
  const at = (f) => {
    let d = f * total;
    for (let i = 0; i < segs.length; i++) {
      if (d <= segs[i]) { const k = d / segs[i]; return [path[i][0] + (path[i + 1][0] - path[i][0]) * k, path[i][1] + (path[i + 1][1] - path[i][1]) * k]; }
      d -= segs[i];
    }
    return path[path.length - 1];
  };
  const ICON = 0.3;
  const drawIcon = {
    instagram(ctx, t, s) {
      ctx.lineWidth = s * 0.12;
      ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.3); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.27, -s * 0.27, s * 0.07, 0, Math.PI * 2); ctx.fill();
    },
    website(ctx, t, s) {
      const R = s / 2;
      ctx.lineWidth = s * 0.1;
      ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 0, R * 0.42, R, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-R, 0); ctx.lineTo(R, 0); ctx.stroke();
    },
    linkedin(ctx, t, s) {
      ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.16); ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.font = `700 ${s * 0.66}px CardGrotesk`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('in', 0, s * 0.05);
      ctx.globalCompositeOperation = 'source-over';
    },
  };
  const iconSpots = [];
  for (const ic of LAYOUT.icons) {
    const [X, Y] = at(ic.at);
    iconSpots.push([X, Y]);
    const mask = canvasMask(X, Y, ICON * 1.2, ICON * 1.2, 700, (ctx, t) => {
      ctx.translate(t.PW / 2, t.PH / 2);
      drawIcon[ic.key](ctx, t, ICON * t.ppu);
    });
    masks.back.push({ test: mask.test, box: mask.box, pad: 0.08, reach: SOFT_REACH, lenAt: (x, y) => trimLen(mask.soft(x, y), 0.22), softAt: mask.soft });
    fill('back', mask, 0.0082 * 1.25, 0.35, { mix: { white: 0.62, yellow: 0.14, pink: 0.12, purple: 0.12 }, headScale: 0.55, hScale: 0.75, kind: 'daisy' });
    hits.push({ key: ic.key, face: 'back', x: seenToCard('back', X), y: Y, w: ICON * 1.25, h: ICON * 1.25 });
  }
  // a trail of flowers between the marks
  for (let i = 0; i < 70; i++) {
    const f = r();
    if (LAYOUT.icons.some((ic) => Math.abs(ic.at - f) < 0.07)) continue;
    const [X, Y] = at(f);
    const xs = X + (r() - 0.5) * 0.06, ys = Y + (r() - 0.5) * 0.06;
    const name = pick(r, { white: 0.45, yellow: 0.3, pink: 0.1, purple: 0.15 });
    make('back', seenToCard('back', xs), ys, { h: 0.09 + r() * 0.04, headR: 0.013, kind: KIND[name], color: shadeColor(name, r), lean: 12 });
  }
  const trailTest = (x, y) => {
    for (let i = 0; i <= 40; i++) { const [X, Y] = at(i / 40); if (Math.hypot(X - x, Y - y) < 0.12) return true; }
    return false;
  };
  masks.back.push({ test: trailTest, box: [-HW, -HH, HW, HH], exact: true, len: 0.5 });

  return { list, masks, hits, make, pick, shadeColor, r };
}

// the wild meadow flowers: called after the forests exist so they can avoid / skirt them
export function scatterWild(ctx, avoid, plants) {
  const { make, r } = ctx;
  const nearPlant = (face, x, y) => {
    let best = Infinity;
    for (const p of plants) if (p.face === face) best = Math.min(best, Math.hypot(p.x - x, p.y - y) - p.r);
    return best;
  };
  const mix = { white: 0.4, yellow: 0.37, purple: 0.15, pink: 0.08 };
  for (const [face, count] of [['front', 300], ['back', 220]]) {
    let n = 0;
    for (let tries = 0; tries < count * 30 && n < count; tries++) {
      const x = (r() * 2 - 1) * HW, y = (r() * 2 - 1) * HH;
      if (edgeDist(x, y) < 0.05) continue;
      if (face === 'front' && nearLake(x, y, 0.03)) continue;
      if (avoid(face, x, y, 0.06)) continue;
      const np = nearPlant(face, x, y);
      if (np < 0.02) continue;
      // more of them at the wood's edge, patchy elsewhere
      const dens = 0.45 + 0.4 * fbm(x * 2.2 + 11, y * 2.2, 2) + (np < 0.2 ? 0.9 : 0);
      if (r() > dens * 0.6) continue;
      const name = pick(r, mix);
      const kind = name === 'white' && r() < 0.35 ? 'umbel' : KIND[name];
      make(face, x, y, {
        h: (0.12 + r() * 0.08) * (HEIGHT_BY[name] ?? 1),
        headR: 0.017 * 0.7 * (0.85 + r() * 0.3) * (kind === 'spike' ? 0.8 : 1),
        kind, color: shadeColor(name, r), lean: 25,
      });
      n++;
    }
    // dense mixed clumps: umbels, spikes and big yellow daisies standing together
    const clumps = face === 'front' ? 16 : 12;
    for (let c = 0, tries = 0; c < clumps && tries < 400; tries++) {
      const cx = (r() * 2 - 1) * HW, cy = (r() * 2 - 1) * HH;
      if (edgeDist(cx, cy) < 0.12 || avoid(face, cx, cy, 0.15) || (face === 'front' && nearLake(cx, cy, 0.06))) continue;
      const np = nearPlant(face, cx, cy);
      if (np < 0.03 || np > 0.35) continue;          // they gather near the woods
      c++;
      const rad = 0.06 + r() * 0.07, m = 18 + Math.floor(r() * 22);
      for (let i = 0; i < m; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad;
        const x = cx + Math.cos(a) * d * 1.4, y = cy + Math.sin(a) * d;
        if (edgeDist(x, y) < 0.04) continue;
        const t = r();
        const name = t < 0.42 ? 'white' : t < 0.68 ? 'blue' : t < 0.82 ? 'purple' : t < 0.95 ? 'yellow' : 'pink';
        const kind = name === 'white' ? 'umbel' : KIND[name];
        make(face, x, y, {
          h: (0.13 + r() * 0.09) * (HEIGHT_BY[name] ?? 1),
          headR: 0.017 * (kind === 'umbel' ? 0.95 : kind === 'spike' ? 0.6 : 1.0) * (0.85 + r() * 0.3),
          kind, color: shadeColor(name, r), lean: 14,
        });
      }
    }
  }
}

export { buildFlowerMeshes };
