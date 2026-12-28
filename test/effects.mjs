// Tiles and Displacement Map change the picture as soon as they are added.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 60000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const wait = ms => new Promise(r => setTimeout(r, ms));
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(1000);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/still.png');
await page.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(1200);
const pixels = () => page.evaluate(() => { const c = document.createElement('canvas'); c.width = 36; c.height = 64; const x = c.getContext('2d'); x.drawImage(document.getElementById('view'), 0, 0, 36, 64); return [...x.getImageData(0, 0, 36, 64).data]; });
const diff = (a, b) => Math.round(a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length);
const plain = await pixels();
const add = async name => {
  await page.evaluate(() => { window.gojo.project.layers[0].effects = []; window.gojo.app.refresh(); if (!document.querySelector('.sectionbar')) document.querySelector('[data-tool=effects]').click(); });
  await wait(300);
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ Add effect').click());
  await page.$eval('#library input[type=search]', (i, n) => { i.value = n; i.oninput({ target: i }); }, name); await wait(300);
  await page.evaluate(n => [...document.querySelectorAll('#library .card')].find(c => c.querySelector('span').textContent === n).click(), name); await wait(900);
  console.log(`${name}: picture change ${diff(plain, await pixels())}`);
  await page.screenshot({ path: `test/out/fx-${name.split(' ')[0]}.png` });
};
await add('Tiles'); await add('Displacement Map'); await add('Polar Displacement Map');
// Copy Background: a small blurred shape over the picture shows the picture, not its own colour
const centre = () => page.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const k = c.getContext('2d'); const v = document.getElementById('view'); k.drawImage(v, v.width / 2 - 32, v.height / 2 - 32, 64, 64, 0, 0, 64, 64); return [...k.getImageData(0, 0, 64, 64).data]; });
await page.evaluate(() => { const x = window.gojo, l = x.project.layers[0]; l.effects = []; x.app.refresh(); }); await wait(700); const behind = await centre();
await page.evaluate(() => { const x = window.gojo, l = x.project.layers[0]; x.project.layers.push({ ...structuredClone(l), id: 's', type: 'shape', name: 'Shape', shape: 'circle', color: '#8b5cf6', w: 500, h: 500, outline: 0, assetId: undefined, effects: [] }); x.app.refresh(); }); await wait(700); const solid = await centre();
await page.evaluate(() => { const x = window.gojo; x.project.layers[1].effects = [{ id: 'c', type: 'copyBackground', on: true, params: {} }]; x.app.refresh(); }); await wait(700);
console.log('copy background: difference from picture behind, plain shape', diff(behind, solid), 'with effect', diff(behind, await centre()));
await page.evaluate(() => { window.gojo.project.layers.splice(1); window.gojo.app.refresh(); }); await wait(500);
// zoomed out with one tile across, the frame is still filled
await page.evaluate(() => { const l = window.gojo.project.layers[0]; l.effects = [{ id: 't', type: 'tiles', on: true, params: { count: 1, mirror: 1 } }]; l.edge = 'none'; l.props.scale = 40; window.gojo.app.refresh(); }); await wait(900);
const p = await pixels(); console.log('corner is filled at 40% size:', p[0] + p[1] + p[2] > 0);
await add('Gradient'); await add('Posterize'); await add('Drop Shadow'); await add('Glass'); await add('Crop');
await page.select('select[aria-label=Ratio]', '1'); await wait(600); console.log('1:1 ratio crop: change', diff(plain, await pixels()));
await add('Simple Crop');
await page.evaluate(() => { const x = window.gojo, l = x.project.layers[0]; l.effects = []; x.project.layers.push({ ...structuredClone(l), id: 'b', type: 'shape', shape: 'circle', color: '#808080', w: 700, h: 700, outline: 0, assetId: undefined, effects: [] }); x.state.selected = 'b'; x.app.refresh(); document.querySelector('.sectionbar button')?.click(); document.querySelector('[data-tool=blend]').click(); }); await wait(700);
let last = await pixels();
for (const mode of ['Multiply', 'Screen', 'Overlay', 'Difference', 'Mask', 'Exclude']) { await page.click(`[data-blend="${mode}"]`); await wait(500); const now = await pixels(); console.log(`blend ${mode}: change from previous ${diff(last, now)}`); last = now; }
await page.evaluate(() => { const x = window.gojo; x.project.layers.splice(1); x.project.layers[0].effects = [{ id: 't', type: 'tiles', on: true, params: { count: 3, mirror: 1 } }]; x.state.selected = x.project.layers[0].id; x.app.refresh(); document.querySelector('.sectionbar button')?.click(); document.querySelector('[data-tool=effects]').click(); }); await wait(500);
const tap = t => page.evaluate(t => [...document.querySelectorAll('button')].find(b => b.textContent === t).click(), t);
await tap('Copy effects'); await wait(300); await tap('Paste effects'); await wait(300);
console.log('copy + paste effects:', await page.evaluate(() => window.gojo.project.layers[0].effects.map(f => f.type)));
await page.evaluate(() => { window.gojo.project.layers[0].effects = [{ id: 't', type: 'tiles', on: true, params: { count: 3, mirror: 1 } }]; window.gojo.app.refresh(); }); await wait(400);
// fold, duplicate, and fonts on a text layer
await page.click('.fx header .fold'); await wait(300);
console.log('folded, settings showing:', await page.$$eval('.fx .prop', x => x.length));
await page.click('.fx [aria-label="Duplicate Tiles"]'); await wait(300);
console.log('effects after duplicate:', await page.evaluate(() => window.gojo.project.layers[0].effects.map(f => f.type)));
await page.evaluate(() => { window.gojo.project.layers[0].hidden = true; [...document.querySelectorAll('button')].find(b => b.textContent === '+ Text').click(); }); await wait(800);
await page.click('[data-tool=text]'); await wait(500);
const before = await pixels();
await page.select('select[aria-label=Font]', 'Courier New'); await wait(700);
console.log('system font changes the text:', diff(before, await pixels()) > 0);
const file = (await import('node:child_process')).execSync('fc-list : file | grep -i -m1 "serif.*\\.ttf" | cut -d: -f1').toString().trim();
await (await page.$('input[accept=".ttf,.otf,.woff,.woff2"]')).uploadFile(file); await wait(1500);
console.log('imported font:', await page.evaluate(() => [window.gojo.project.layers.at(-1).font, Object.keys(window.gojo.project.fonts)]), 'changes the text:', diff(before, await pixels()) > 0);
await page.screenshot({ path: 'test/out/fonts.png' });
console.log('errors:', errors);
await browser.close();
