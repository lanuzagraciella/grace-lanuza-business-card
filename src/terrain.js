// LAYER 1 + 2 — a flat card as thin as a real one, and the height map that
// tells the ground where to rise and dip.
import * as THREE from 'three';
import { DataUtils } from 'three';
import { fbm, smoothstep } from './noise.js';
import { CARD, LAYOUT } from './config.js';

const { W, H, T } = CARD;
export const HW = W / 2, HH = H / 2, HT = T / 2;
export const sideSign = (face) => (face === 'front' ? 1 : -1);

// layout coords ("as seen" uv on that face) -> card x,y
export function toCard(face, [u, v]) {
  return [sideSign(face) * (u - 0.5) * W, (v - 0.5) * H];
}

// ── lake ──
const [LX, LY] = toCard('front', LAYOUT.lake.c);
const LRX = LAYOUT.lake.r[0] * W, LRY = LAYOUT.lake.r[1] * H;
export const LAKE = { x: LX, y: LY, rx: LRX, ry: LRY };
export function lakeR(x, y) {
  const dx = (x - LX) / LRX, dy = (y - LY) / LRY;
  const a = Math.atan2(dy, dx);
  const wob = 1 + (fbm(Math.cos(a) * 1.3 + 4.2, Math.sin(a) * 1.3 + 9.1, 2) * 0.5) * 0.5;
  return Math.hypot(dx, dy) / wob;
}
// distance (card units) outside the waterline, 0 inside
function lakeOut(x, y) {
  const r = lakeR(x, y);
  if (r <= 1) return 0;
  const d = Math.hypot((x - LX), (y - LY));
  return d * (1 - 1 / r);
}

// ── relief: two octaves of noise, contrast-stretched into rounded hills and calm hollows ──
function relief(face, x, y) {
  const s = face === 'front' ? 0 : 37.7;
  // a few broad swells rather than many bumps
  const a = 0.5 + 0.5 * fbm(x * 0.45 + s, y * 0.45 - s * 0.5, 2);
  const b = 0.5 + 0.5 * fbm(x * 1.3 + 3.1 + s, y * 1.3 + 7.7, 3);
  let l = a * 0.8 + b * 0.2;
  l = Math.min(1, Math.max(0, (l - 0.3) / 0.5));
  return l * l * (3 - 2 * l);
}
const edgeW = (x, y) => smoothstep(0, CARD.edgeFalloff, Math.min(HW - Math.abs(x), HH - Math.abs(y)));

// the QR on the back sits on a flat lawn so it scans
const [QX, QY] = toCard('back', LAYOUT.qr.c);
const QS = LAYOUT.qr.side;
export const QR = { x: QX, y: QY, side: QS };
function qrFlat(x, y) {
  const d = Math.max(Math.abs(x - QX), Math.abs(y - QY)) - QS / 2;
  return smoothstep(0.25, 0.0, d);
}

let lakeLevel = 0;
{
  let m = Infinity;
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const x = LX + Math.cos(a) * LRX * 1.05, y = LY + Math.sin(a) * LRY * 1.05;
    m = Math.min(m, relief('front', x, y) * edgeW(x, y));
  }
  // perched: never down at the card's own surface, or the water would fight the card for depth
  lakeLevel = Math.max(0.06, m * CARD.reliefFront - LAYOUT.lake.depth);
}
export const LAKE_LEVEL = lakeLevel; // height of the water above the front plane

function frontH(x, y) {
  let h = relief('front', x, y) * edgeW(x, y) * CARD.reliefFront;
  const r = lakeR(x, y);
  if (r <= 1) return lakeLevel - LAYOUT.lake.bed * (1 - smoothstep(0.78, 1, r)) - 0.002;
  const out = lakeOut(x, y), bank = LAYOUT.lake.bank;
  if (out < bank) {
    const slope = lakeLevel + Math.tan(THREE.MathUtils.degToRad(30)) * out;
    const shore = lakeLevel + 0.04 * out;
    const c = Math.max(shore, Math.min(h, slope));
    h = c + (h - c) * smoothstep(bank * 0.6, bank, out);
  }
  // a broad gentle mound carries the perched lake, so its banks fall away softly
  const mound = (lakeLevel + 0.02) * (1 - smoothstep(bank * 0.5, bank * 3.2, out)) * edgeW(x, y);
  return Math.max(h, mound);
}
function backH(x, y) {
  return relief('back', x, y) * edgeW(x, y) * CARD.reliefBack * (1 - 0.9 * qrFlat(x, y));
}

// ── bake into the height map textures ──
export const RES_X = 448, RES_Y = 256;
function bake(fn) {
  const a = new Float32Array(RES_X * RES_Y);
  for (let j = 0; j < RES_Y; j++)
    for (let i = 0; i < RES_X; i++)
      a[j * RES_X + i] = fn(((i + 0.5) / RES_X - 0.5) * W, ((j + 0.5) / RES_Y - 0.5) * H);
  return a;
}
const MAPS = { front: bake(frontH), back: bake(backH) };
function texture(arr) {
  const half = new Uint16Array(arr.length);
  for (let i = 0; i < arr.length; i++) half[i] = DataUtils.toHalfFloat(arr[i]);
  const t = new THREE.DataTexture(half, RES_X, RES_Y, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
export const heightTex = { front: texture(MAPS.front), back: texture(MAPS.back) };

// CPU lookup that matches the GPU's bilinear sample exactly
export function height(face, x, y) {
  const arr = MAPS[face];
  const fx = (x / W + 0.5) * RES_X - 0.5, fy = (y / H + 0.5) * RES_Y - 0.5;
  const i0 = Math.max(0, Math.min(RES_X - 1, Math.floor(fx))), j0 = Math.max(0, Math.min(RES_Y - 1, Math.floor(fy)));
  const i1 = Math.min(RES_X - 1, i0 + 1), j1 = Math.min(RES_Y - 1, j0 + 1);
  const tx = Math.min(1, Math.max(0, fx - i0)), ty = Math.min(1, Math.max(0, fy - j0));
  const a = arr[j0 * RES_X + i0], b = arr[j0 * RES_X + i1], c = arr[j1 * RES_X + i0], d = arr[j1 * RES_X + i1];
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}
export function point(face, x, y, out = new THREE.Vector3()) {
  return out.set(x, y, sideSign(face) * (HT + height(face, x, y)));
}
export function normal(face, x, y, out = new THREE.Vector3()) {
  const e = 0.01;
  const gx = (height(face, x + e, y) - height(face, x - e, y)) / (2 * e);
  const gy = (height(face, x, y + e) - height(face, x, y - e)) / (2 * e);
  return out.set(-gx, -gy, sideSign(face)).normalize();
}
export const inLake = (x, y, pad = 0) => lakeR(x, y) < 1 + pad;
export const nearLake = (x, y, dist) => lakeR(x, y) <= 1 || lakeOut(x, y) < dist;
export const edgeDist = (x, y) => Math.min(HW - Math.abs(x), HH - Math.abs(y));

// ── GLSL: the same height map, read in any vertex shader ──
export const TERRAIN_GLSL = /* glsl */ `
uniform sampler2D uHeight;
uniform float uRise;
uniform float uSide;
const vec2 CARD = vec2(${W.toFixed(4)}, ${H.toFixed(4)});
const float HALF_T = ${HT.toFixed(5)};
float terrainH(vec2 xy) { return texture(uHeight, xy / CARD + 0.5).r * uRise; }
vec3 terrainPos(vec2 xy) { return vec3(xy, uSide * (HALF_T + terrainH(xy))); }
vec3 terrainNormal(vec2 xy) {
  float e = 0.012;
  float gx = (terrainH(xy + vec2(e, 0.0)) - terrainH(xy - vec2(e, 0.0))) / (2.0 * e);
  float gy = (terrainH(xy + vec2(0.0, e)) - terrainH(xy - vec2(0.0, e))) / (2.0 * e);
  return normalize(vec3(-gx, -gy, uSide));
}
`;
export const rise = { value: 0 };
export const terrainUniforms = (face) => ({ uHeight: { value: heightTex[face] }, uRise: rise, uSide: { value: sideSign(face) } });
