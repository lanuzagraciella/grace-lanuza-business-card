// Check that a rendered QR (made of flowers, neon, windows...) still scans.
// Usage:  node qr-check.cjs <screenshot.png> [blurRadius=2]
// Needs:  npm i pngjs jsqr  in a scratch folder (not the site), then run with
//         NODE_PATH=<scratch>/node_modules node qr-check.cjs back.png
// Real phone cameras are more forgiving than this; if it decodes here at some threshold,
// it will almost certainly scan. Always finish with a real phone scan.
const fs = require('fs'), { PNG } = require('pngjs'), jsQR = require('jsqr');
const png = PNG.sync.read(fs.readFileSync(process.argv[2]));
const W = png.width, H = png.height, R = +process.argv[3] || 2;
const L = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) L[i] = 0.3 * png.data[i * 4] + 0.59 * png.data[i * 4 + 1] + 0.11 * png.data[i * 4 + 2];
const B = new Float32Array(W * H);   // box blur merges each module's petals into one blob
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let s = 0, n = 0;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx >= 0 && yy >= 0 && xx < W && yy < H) { s += L[yy * W + xx]; n++; }
  }
  B[y * W + x] = s / n;
}
let ok = false;
for (const th of [90, 110, 130, 150, 170]) {
  for (const invert of [false, true]) {
    const px = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) { const v = (B[i] > th) !== invert ? 0 : 255; px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v; px[i * 4 + 3] = 255; }
    const r = jsQR(px, W, H);
    if (r) { console.log(`threshold ${th}${invert ? ' inverted' : ''}: DECODED ${r.data}`); ok = true; }
  }
}
if (!ok) { console.log('no decode — make modules denser/bigger, raise contrast, use ECC level M or L, keep a quiet zone'); process.exit(1); }
