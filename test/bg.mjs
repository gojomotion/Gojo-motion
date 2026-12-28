// Project background: colours show in the picture, "transparent" exports a WebM that keeps alpha.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { writeFileSync } from 'node:fs';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const wait = ms => new Promise(r => setTimeout(r, ms)), g = (f, a) => page.evaluate(f, a);
const press = t => g(t => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === t).click(), t);
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await press('+ New project'); await wait(300);
await (await page.$('#import')).uploadFile('src/assets/gojo.jpg'); await wait(1200);
await g(() => { const x = window.gojo; x.project.layers[0].props.scale = 40; x.project.layers[0].dur = 0.5; x.app.refresh(); });
const corner = () => g(() => { const c = document.createElement('canvas'); c.width = 36; c.height = 64; const k = c.getContext('2d'); k.drawImage(document.getElementById('view'), 0, 0, 36, 64); return [...k.getImageData(1, 1, 1, 1).data].slice(0, 3).join(); });
for (const v of ['#00ff00', 'custom', 'transparent']) {
  await page.click('#settingsBtn'); await wait(200);
  await g(v => { const s = [...document.querySelectorAll('#modal select')].find(x => [...x.options].some(o => o.value === 'transparent')); s.value = v; s.onchange(); if (v === 'custom') document.querySelector('#modal input[type=color]').value = '#ff8800'; }, v);
  await press('Save'); await wait(600); console.log(v, '-> corner', await corner());
}
await page.screenshot({ path: 'test/out/bg.png' });
const out = await g(async () => { const r = await window.gojo.exportVideo({ fps: 30, res: 720 }); const b64 = await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.readAsDataURL(r.blob); }); return { b64, codec: r.codecLabel, type: r.blob.type, frames: r.frames }; });
writeFileSync('test/out/clear.webm', Buffer.from(out.b64, 'base64'));
console.log('export:', out.codec, out.type, out.frames, 'frames');
console.log('errors:', errors);
await browser.close();
