// Screenshot the card in a headless browser (works without a GPU via SwiftShader).
// Usage:  node shot.cjs <outDir> "<view1>,<view2>,..." [detail] [--mobile] [--port 4173] [--scale 1]
// Views are URL params the engine understands, e.g. front, back, angle, edge, side,
// "cu=1" (close-up #1), "t=3" (intro frozen at 3 s), "hide=forests", "zoom=2".
// Start the site first:  npm run build && npx vite preview --port 4173
// Needs Playwright with Chromium available (require("playwright")).
const { chromium } = require('playwright');
(async () => {
  const args = process.argv.slice(2);
  const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const mobile = args.includes('--mobile');
  const [out, views = 'front', detail = '0.3'] = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] || '').match(/^--(port|scale)$/));
  const port = flag('--port', '4173'), scale = +flag('--scale', '1');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: scale, hasTouch: true, isMobile: true }
    : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: scale });
  p.on('console', (m) => { if (m.type() === 'error') console.log('ERROR', m.text().slice(0, 600)); });
  p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  require('fs').mkdirSync(out, { recursive: true });
  for (const v of views.split(',')) {
    await p.goto(`http://localhost:${port}/?shot&detail=${detail}&${v}`);
    await p.waitForFunction(() => window.__ready || document.getElementById('loader')?.textContent.startsWith('could'), null, { timeout: 180000 });
    await p.waitForTimeout(5000);
    const file = `${out}/${mobile ? 'm_' : ''}${v.replace(/[^a-z0-9]/gi, '_')}.png`;
    await p.screenshot({ path: file, timeout: 300000 });
    console.log('saved', file);
  }
  await b.close();
})();
