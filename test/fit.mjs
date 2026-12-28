// Fit / Fill / Stretch belong to one clip: changing one must leave the others alone.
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
await (await page.$('#import')).uploadFile('src/assets/gojo.jpg'); await wait(1200);
await g(() => { const x = window.gojo, [a, b] = x.project.layers; x.project.width = 1920; x.project.height = 1080; a.start = 0; a.dur = 1; b.start = 1; b.dur = 1; x.state.selected = a.id; x.app.seek(0.5); x.app.refresh(); }); await wait(500);
const side = () => g(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; const k = c.getContext('2d'); k.drawImage(document.getElementById('view'), 0, 0, 64, 36); return [...k.getImageData(2, 18, 1, 1).data].slice(0, 3).join(); });
const show = async label => { const out = []; for (const t of [0.5, 1.5]) { await g(t => window.gojo.app.seek(t), t); await wait(600); out.push(await side()); } console.log(label, await g(() => window.gojo.project.layers.map(l => l.fit)), 'left edge pixel at each clip:', out.join(' | ')); await g(() => window.gojo.app.seek(0.5)); };
await page.click('[data-tool=transform]'); await wait(300);
await show('as imported (nothing chosen):');
console.log('buttons lit:', await g(() => document.querySelectorAll('[data-fit].on').length));
for (const fit of ['contain', 'stretch', 'cover']) { await page.click(`[data-fit=${fit}]`); await wait(300); await show(`first clip set to ${fit}:`); await wait(500); await page.screenshot({ path: `test/out/fit-${fit}.png` }); }
console.log('errors:', errors);
await browser.close();
