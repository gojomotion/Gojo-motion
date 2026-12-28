import puppeteer from 'puppeteer-core';
import path from 'node:path';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 500)));
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/still.png'); await page.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(1200);
const urls = await page.evaluate(async () => {
  const x = window.gojo, l = x.project.layers[0], out = [];
  l.edge = 'none'; l.props.scale = 70;
  for (const fx of [[], [['cubeFlip', { spinY: 0, spinX: 0, lighting: 0.6 }]], [['cubeFlip', { spinY: 40, spinX: 0, lighting: 0.6 }]], [['cubeFlip', { spinY: 100, spinX: 0, lighting: 0.6 }]], [['cubeFlip', { turn: 45, vertical: 1 }]],
    [['cube', { rotationX: -20, rotationY: 35, rotationZ: 0, width: 1, height: 1, depth: 1, size: 0.5, shading: 0 }]], [['cube', { rotationX: 30, rotationY: 200, rotationZ: 15, width: 0.6, height: 1, depth: 0.6, size: 0.6, shading: 0 }]]]) {
    l.effects = fx.map(([type, params]) => ({ id: 'z', type, on: true, params })); x.state.selected = null; x.app.seek(0.5); x.app.refresh();
    await new Promise(r => setTimeout(r, 500));
    const c = document.createElement('canvas'); c.width = 270; c.height = 270 * document.getElementById('view').height / document.getElementById('view').width; c.getContext('2d').drawImage(document.getElementById('view'), 0, 0, c.width, c.height); out.push(c.toDataURL());
  }
  return out;
});
await page.setContent(`<body style="margin:0;background:#444;display:flex;flex-wrap:wrap;gap:6px;width:1110px">${urls.map(u => `<img src="${u}">`).join('')}</body>`); await wait(300);
await page.setViewport({ width: 1110, height: 600 }); await page.screenshot({ path: 'test/out/cube.png' });
console.log('same at 0 and 100%:', urls[0] === urls[1], urls[0] === urls[3], 'errors:', errors);
await browser.close();
