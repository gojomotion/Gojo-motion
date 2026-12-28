// Every effect in the library compiles, draws, and changes the picture at some moment.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { build } from 'esbuild';
const { outputFiles } = await build({ entryPoints: ['src/effects.js'], bundle: true, format: 'esm', write: false });
const { EFFECTS } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 110000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 600)));
const wait = ms => new Promise(r => setTimeout(r, ms));
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/still.png'); await wait(1500);
const [from = 0, to = 1e4] = process.argv.slice(2).map(Number);
const specs = Object.entries(EFFECTS).slice(from, to).map(([type, e]) => [type, e.params.map(p => [p.key, p.anim ? { keys: [{ t: 0, v: p.anim[0], ease: 'linear' }, { t: p.anim[2], v: p.anim[1], ease: 'linear' }] } : p.def])]);
const quiet = await page.evaluate(async specs => {
  const x = window.gojo, l = x.project.layers[0]; l.props.scale = 60; l.edge = 'none'; l.fit = 'cover';
  x.project.markers = [0.5, 1, 1.5];
  const c = document.createElement('canvas'); c.width = 54; c.height = 96; const g = c.getContext('2d');
  const shot = async T => { x.app.seek(T); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); g.drawImage(document.getElementById('view'), 0, 0, 54, 96); return g.getImageData(0, 0, 54, 96).data; };
  const times = [0.12, 0.55], plain = [];
  for (const T of times) plain.push(await shot(T));
  const quiet = [];
  for (const [type, params] of specs) {
    l.effects = [{ id: 'z', type, on: true, params: Object.fromEntries(params) }];
    let most = 0;
    for (let i = 0; i < times.length; i++) { const p = await shot(times[i]); let s = 0; for (let k = 0; k < p.length; k++) s += Math.abs(p[k] - plain[i][k]); most = Math.max(most, s / p.length); }
    if (most < 0.3) quiet.push(type);
  }
  return quiet;
}, specs);
console.log('effects in the library:', specs.length);
console.log('no visible change on the test card:', quiet);
console.log('errors:', errors.slice(0, 5));
await browser.close();
