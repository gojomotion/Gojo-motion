// Contact sheet of effects on the Gojo picture, for reviewing by eye: node test/sheet.mjs type,type,...
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { writeFileSync } from 'node:fs';
import { build } from 'esbuild';
const { outputFiles } = await build({ entryPoints: ['src/effects.js'], bundle: true, format: 'esm', write: false });
const { EFFECTS } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
const specs = process.argv[2].split(',').map(type => [type, EFFECTS[type].name, EFFECTS[type].params.map(p => [p.key, p.anim ? { keys: [{ t: 0, v: p.anim[0], ease: 'linear' }, { t: 1, v: p.anim[1], ease: 'linear' }] } : p.def])]);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message));
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await new Promise(r => setTimeout(r, 700));
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await new Promise(r => setTimeout(r, 300));
await (await page.$('#import')).uploadFile('src/assets/gojo.jpg'); await new Promise(r => setTimeout(r, 1200));
const url = await page.evaluate(async specs => {
  const x = window.gojo, l = x.project.layers[0]; l.props.scale = 80; l.edge = 'none';
  const W = 216, H = 288, out = document.createElement('canvas'), cols = 6; out.width = W * cols; out.height = (H + 20) * Math.ceil(specs.length / cols);
  const g = out.getContext('2d'); g.fillStyle = '#333'; g.fillRect(0, 0, out.width, out.height); g.font = '14px sans-serif';
  for (const [i, [type, name, params]] of specs.entries()) {
    l.effects = [{ id: 'z', type, on: true, params: Object.fromEntries(params) }];
    x.app.seek(0.55); x.app.refresh(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const at = [(i % cols) * W, Math.floor(i / cols) * (H + 20)];
    g.drawImage(document.getElementById('view'), at[0], at[1], W - 4, H); g.fillStyle = '#fff'; g.fillText(name, at[0] + 4, at[1] + H + 15);
  }
  return out.toDataURL('image/png');
}, specs);
writeFileSync('test/out/sheet.png', Buffer.from(url.split(',')[1], 'base64'));
console.log('errors:', errors);
await browser.close();
