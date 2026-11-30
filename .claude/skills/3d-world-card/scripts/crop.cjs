// Crop a region of a screenshot to inspect detail.  Usage: node crop.cjs in.png out.png x y w h
// Needs pngjs (same scratch folder + NODE_PATH as qr-check.cjs).
const fs = require('fs'), { PNG } = require('pngjs');
const png = PNG.sync.read(fs.readFileSync(process.argv[2]));
const [x0, y0, w, h] = process.argv.slice(4).map(Number);
const o = new PNG({ width: w, height: h });
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const si = ((y0 + y) * png.width + x0 + x) * 4, di = (y * w + x) * 4;
  for (let c = 0; c < 4; c++) o.data[di + c] = png.data[si + c];
}
fs.writeFileSync(process.argv[3], PNG.sync.write(o));
