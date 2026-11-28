import QRCode from 'qrcode';
import { rng } from './noise.js';
import { surface, pickFlowerColor, FLOWER_COLORS } from './vegetation.js';
import { CONFIG } from './config.js';
import { QR_ZONE } from './terrain.js';

import scriptUrl from '@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff2?url';
import groteskUrl from '@fontsource/hanken-grotesk/files/hanken-grotesk-latin-700-normal.woff2?url';

export async function loadFonts() {
  const faces = [
    new FontFace('CardScript', `url(${scriptUrl})`, { weight: '700' }),
    new FontFace('CardGrotesk', `url(${groteskUrl})`, { weight: '700' }),
  ];
  await Promise.all(faces.map(async (f) => document.fonts.add(await f.load())));
}

// Rasterise a drawing into a mask in layout coordinates (x right, y up)
function canvasMask(region, ppu, draw) {
  const w = Math.round((region.x1 - region.x0) * ppu);
  const h = Math.round((region.y1 - region.y0) * ppu);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  // helper: layout coords -> pixel coords
  const px = (x) => (x - region.x0) * ppu;
  const py = (y) => (region.y1 - y) * ppu;
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  draw(ctx, { px, py, ppu, w, h });
  const data = ctx.getImageData(0, 0, w, h).data;
  const pts = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      if (data[(j * w + i) * 4 + 3] > 128) pts.push(region.x0 + (i + 0.5) / ppu, region.y1 - (j + 0.5) / ppu);
  const test = (x, y) => {
    const i = Math.floor((x - region.x0) * ppu), j = Math.floor((region.y1 - y) * ppu);
    if (i < 0 || j < 0 || i >= w || j >= h) return false;
    return data[(j * w + i) * 4 + 3] > 128;
  };
  return { pts, test, ppu };
}

function scatter(mask, count, r, place) {
  const n = mask.pts.length / 2;
  if (!n) return;
  for (let k = 0; k < count; k++) {
    const i = Math.floor(r() * n);
    const x = mask.pts[i * 2] + (r() - 0.5) / mask.ppu;
    const y = mask.pts[i * 2 + 1] + (r() - 0.5) / mask.ppu;
    place(x, y);
  }
}

// Icon drawings (centre cx,cy and size s, all in layout units)
function drawInstagram(ctx, t, cx, cy, s, lw) {
  ctx.lineWidth = lw * t.ppu;
  ctx.beginPath();
  ctx.roundRect(t.px(cx - s / 2), t.py(cy + s / 2), s * t.ppu, s * t.ppu, s * 0.3 * t.ppu);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(t.px(cx), t.py(cy), s * 0.22 * t.ppu, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(t.px(cx + s * 0.27), t.py(cy + s * 0.27), s * 0.065 * t.ppu, 0, Math.PI * 2);
  ctx.fill();
}
function drawGlobe(ctx, t, cx, cy, s, lw) {
  ctx.lineWidth = lw * t.ppu;
  const R = s * 0.5 * t.ppu;
  ctx.beginPath(); ctx.arc(t.px(cx), t.py(cy), R, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(t.px(cx), t.py(cy), R * 0.38, R * 0.97, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(t.px(cx) - R, t.py(cy)); ctx.lineTo(t.px(cx) + R, t.py(cy)); ctx.stroke();

}
function drawLinkedIn(ctx, t, cx, cy, s, lw) {
  ctx.lineWidth = lw * t.ppu;
  ctx.beginPath();
  ctx.roundRect(t.px(cx - s / 2), t.py(cy + s / 2), s * t.ppu, s * t.ppu, s * 0.18 * t.ppu);
  ctx.stroke();
  ctx.font = `700 ${s * 0.62 * t.ppu}px CardGrotesk`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('in', t.px(cx), t.py(cy) + s * 0.04 * t.ppu);
}

export const BACK_ICONS = [
  { key: 'instagram', u: -0.15, v: -0.45, draw: drawInstagram },
  { key: 'website', u: 1.0, v: -0.05, draw: drawGlobe },
  { key: 'linkedin', u: 2.15, v: 0.35, draw: drawLinkedIn },
];
const ICON_SIZE = 0.78;

export function buildCardText() {
  const r = rng(11);
  const front = [], back = [];
  const lift = (face, x, y, h) => {
    const s = surface(face, x, y);
    return { p: s.p.addScaledVector(s.n, h), n: s.n };
  };

  // ── FRONT: the name, in flowers ──
  const nameRegion = { x0: -3.4, x1: 0.55, y0: -1.95, y1: 0.15 };
  const nameMask = canvasMask(nameRegion, 90, (ctx, t) => {
    ctx.save();
    ctx.translate(t.w * 0.5, t.h * 0.56);
    ctx.rotate(-0.07);
    let size = t.h * 0.82;
    ctx.font = `700 ${size}px CardScript`;
    const wText = ctx.measureText(CONFIG.name).width;
    const maxW = t.w * 0.9;
    if (wText > maxW) { size *= maxW / wText; ctx.font = `700 ${size}px CardScript`; }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.012;
    ctx.strokeText(CONFIG.name, 0, 0);
    ctx.fillText(CONFIG.name, 0, 0);
    ctx.restore();
  });
  const nameCount = Math.min(3600, Math.round(nameMask.pts.length / 2 / 7));
  scatter(nameMask, nameCount, r, (x, y) => {
    const { p, n } = lift('front', x, y, 0.1 + r() * 0.06);
    front.push({ p, n, size: 0.026 + r() * 0.018, color: pickFlowerColor(r, 'letters') });
  });

  // ── BACK: QR code + icons + handle (layout coords u,v; card x = -u) ──
  const toBack = (u, v, h) => lift('back', -u, v, h);
  const qr = QRCode.create(CONFIG.qrUrl, { errorCorrectionLevel: 'L' });
  const N = qr.modules.size;
  const qs = QR_ZONE.u1 - QR_ZONE.u0;
  const m = qs / N;
  for (let row = 0; row < N; row++)
    for (let col = 0; col < N; col++) {
      if (!qr.modules.get(row, col)) continue;
      const u = QR_ZONE.u0 + (col + 0.5) * m, v = QR_ZONE.v1 - (row + 0.5) * m;
      const c = r() < 0.85 ? FLOWER_COLORS.white : FLOWER_COLORS.cream;
      const a = toBack(u + (r() - 0.5) * m * 0.08, v + (r() - 0.5) * m * 0.08, 0.075);
      back.push({ ...a, size: m * 0.7, color: c });
      // corner fillers so each module reads as a solid light square
      for (const [du, dv] of [[-0.27, -0.27], [0.27, 0.27], [-0.27, 0.27], [0.27, -0.27]]) {
        const b = toBack(u + du * m, v + dv * m, 0.07);
        back.push({ ...b, size: m * 0.36, color: FLOWER_COLORS.white });
      }
    }

  const backRegion = { x0: -0.9, x1: 3.2, y0: -2.0, y1: 1.0 };
  const iconMask = canvasMask(backRegion, 90, (ctx, t) => {
    for (const ic of BACK_ICONS) ic.draw(ctx, t, ic.u, ic.v, ICON_SIZE, 0.085);
  });
  scatter(iconMask, Math.round(iconMask.pts.length / 2 / 7), r, (u, v) => {
    const { p, n } = toBack(u, v, 0.09 + r() * 0.04);
    back.push({ p, n, size: 0.026 + r() * 0.016, color: r() < 0.7 ? FLOWER_COLORS.white : pickFlowerColor(r, 'letters') });
  });
  const handleMask = canvasMask(backRegion, 90, (ctx, t) => {
    ctx.save();
    ctx.translate(t.px(1.1), t.py(-1.3));
    ctx.rotate(-0.17);
    const size = 0.85 * t.ppu;
    ctx.font = `700 ${size}px CardScript`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.02;
    ctx.strokeText(CONFIG.handle, 0, 0);
    ctx.fillText(CONFIG.handle, 0, 0);
    ctx.restore();
  });
  scatter(handleMask, Math.round(handleMask.pts.length / 2 / 5), r, (u, v) => {
    const { p, n } = toBack(u, v, 0.09 + r() * 0.04);
    back.push({ p, n, size: 0.02 + r() * 0.012, color: pickFlowerColor(r, 'letters') });
  });

  const hits = [
    { key: 'website', u: (QR_ZONE.u0 + QR_ZONE.u1) / 2, v: (QR_ZONE.v0 + QR_ZONE.v1) / 2, w: qs, h: qs },
    ...BACK_ICONS.map((ic) => ({ key: ic.key, u: ic.u, v: ic.v, w: ICON_SIZE * 1.15, h: ICON_SIZE * 1.15 })),
  ];

  // grass shortening + vegetation keep-out
  const lowGrass = (face, x, y) => {
    if (face === 'front') return nameMask.test(x, y);
    if (face === 'back') return iconMask.test(-x, y) || handleMask.test(-x, y);
    return false;
  };
  const avoid = (face, x, y, pad = 0) => {
    if (face === 'front') return x > nameRegion.x0 - pad && x < nameRegion.x1 + pad && y > nameRegion.y0 - pad && y < nameRegion.y1 + pad;
    const u = -x;
    const inQr = u > QR_ZONE.u0 - 0.2 - pad && u < QR_ZONE.u1 + 0.2 + pad && y > QR_ZONE.v0 - 0.2 - pad && y < QR_ZONE.v1 + 0.2 + pad;
    const inIcons = u > backRegion.x0 - pad && u < backRegion.x1 + pad && y > backRegion.y0 - pad && y < backRegion.y1 + pad;
    return inQr || inIcons;
  };
  return { front, back, hits, lowGrass, avoid };
}
