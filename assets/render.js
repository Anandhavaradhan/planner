// Renders the SVG icons to PNG with Playwright. Usage: node assets/render.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const A = __dirname, W = path.join(A, '..', 'www', 'icons');
const jobs = [
  ['icon.svg', path.join(A, 'icon-only.png'), 1024],
  ['icon-foreground.svg', path.join(A, 'icon-foreground.png'), 1024, true],
  ['icon-background.svg', path.join(A, 'icon-background.png'), 1024],
  ['icon.svg', path.join(W, 'icon-512.png'), 512],
  ['icon.svg', path.join(W, 'icon-192.png'), 192],
  ['icon-foreground.svg', path.join(W, 'icon-maskable-512.png'), 512, false, true],
];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [src, out, size, transparent, maskable] of jobs) {
    const svg = fs.readFileSync(path.join(A, src), 'utf8');
    const bg = maskable ? fs.readFileSync(path.join(A, 'icon-background.svg'), 'utf8') : '';
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<style>html,body{margin:0;background:transparent}svg{position:absolute;inset:0;width:${size}px;height:${size}px}</style>${bg}${svg}`);
    await p.screenshot({ path: out, omitBackground: !!transparent });
    console.log('wrote', out);
  }
  await b.close();
})();
