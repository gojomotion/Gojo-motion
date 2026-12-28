// Speed: same footage in less or more time, in the preview, after a split and in the export.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'], protocolTimeout: 60000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const g = (f, a) => page.evaluate(f, a);
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await g(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
for (const [i, f] of ['test/clip.mp4', 'test/beat.wav'].entries()) { await (await page.$('#import')).uploadFile(f); await page.waitForFunction(n => window.gojo.project.layers.length === n, { timeout: 30000 }, i + 1); await wait(1000); }
for (const i of [0, 1]) {
  const dur = await g(i => { const x = window.gojo, l = x.project.layers[i]; x.state.selected = l.id; x.app.seek(0); x.app.refresh(); return l.dur; }, i); await wait(500);
  await g(() => document.querySelector('[data-tool=speed]').click()); await wait(300); await page.tap('[data-speed="2"]'); await wait(400);
  const l = await g(i => window.gojo.project.layers[i], i);
  assert(l.speed === 2 && Math.abs(l.dur - dur / 2) < 1e-6, JSON.stringify([l.speed, l.dur, dur]));
}
await page.screenshot({ path: 'test/out/speed.png' }); 
await g(() => { window.gojo.app.seek(0); window.gojo.app.play(); }); await wait(700);
const rates = await g(() => window.gojo.project.layers.map(l => l.speed)); const t = await g(() => window.gojo.state.time); console.log('playing at', rates, 'time', t.toFixed(2)); await g(() => window.gojo.app.pause());
const before = await g(() => window.gojo.project.layers.length);
await g(() => { const x = window.gojo; x.state.selected = x.project.layers[0].id; x.app.seek(0.5); x.app.refresh(); document.getElementById('split').click(); }); await wait(500);
const parts = await g(() => window.gojo.project.layers.filter(l => l.type === 'video').map(l => [l.start, l.dur, l.inPoint, l.speed]));
console.log('split:', JSON.stringify(parts)); assert(parts.length === 2 && Math.abs(parts[1][2] - 1) < 0.01 && parts[1][3] === 2);
const out = await g(async () => { const r = await window.gojo.exportVideo({ fps: 30, res: 720 }); return `${r.frames} frames, ${r.blob.size} bytes`; }); console.log('export:', out);
assert(!errors.filter(e => !e.includes('localStorage')).length, errors.join()); console.log('PASS'); await browser.close();
