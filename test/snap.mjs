// New projects are 1:1 1080p; dragging a layer snaps where it is exactly off screen and keeps going past it.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const wait = ms => new Promise(r => setTimeout(r, ms)), g = (f, a) => page.evaluate(f, a);
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await g(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/clip.mp4'); await wait(1200);
console.log('canvas after importing a 360x640 clip:', await g(() => `${window.gojo.project.width}x${window.gojo.project.height}`));
// pixels of the picture still on the canvas
const lit = () => g(() => { const c = document.getElementById('view'), k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const x = k.getContext('2d'); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, k.width, k.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) n++; return n; });
for (const [label, rotation, dir] of [['left', 0, [-1, 0]], ['right, turned 30°', 30, [1, 0]], ['top, turned 45°', 45, [0, -1]], ['bottom', 0, [0, 1]]]) {
  await g(r => { const l = window.gojo.project.layers[0]; Object.assign(l.props, { x: 0, y: 0, rotation: r }); window.gojo.app.refresh(); }, rotation); await wait(400);
  const { k, box } = await g(() => { const x = window.gojo, r = document.getElementById('view').getBoundingClientRect(); return { k: x.project.width / r.width, box: x.app.extent(x.project.layers[0]) }; });
  const target = dir[0] ? (dir[0] < 0 ? -540 - box.right : 540 - box.left) : dir[1] < 0 ? -540 - box.bottom : 540 - box.top;
  const h = await (await page.$('#handle')).boundingBox(), cx = h.x + h.width / 2, cy = h.y + h.height / 2;
  const to = async extra => { const d = target / k + extra * (dir[0] || dir[1]); await page.mouse.move(cx + (dir[0] ? d : 0), cy + (dir[1] ? d : 0), { steps: 5 }); await wait(400); };
  await page.mouse.move(cx, cy); await page.mouse.down();
  await to(-5); const near = await g(() => [window.gojo.project.layers[0].props.x, window.gojo.project.layers[0].props.y]); const left = await lit();
  await to(40); const past = await g(() => [window.gojo.project.layers[0].props.x, window.gojo.project.layers[0].props.y]);
  await page.mouse.up(); await wait(300);
  console.log(`${label}: target ${target.toFixed(1)}, 5px short lands on ${near}, pixels left ${left}; 40px past goes to ${past}`);
}
console.log('errors:', errors);
await browser.close();
