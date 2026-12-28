// The heavy exports on their own: 240 fps, 120 fps and HDR.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 110000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message));
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await new Promise(r => setTimeout(r, 800));
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click());
await (await page.waitForSelector('#import')).uploadFile('test/clip.mp4'); await page.waitForFunction(() => window.gojo.project.layers.length === 1); await new Promise(r => setTimeout(r, 800));
await page.evaluate(() => { window.gojo.project.layers[0].dur = 0.5; });
for (const opts of [{ fps: 240, res: 720 }, { fps: 120, res: 720 }, { fps: 30, res: 720, hdr: true }])
  console.log(JSON.stringify(opts), await page.evaluate(async o => { try { const r = await window.gojo.exportVideo(o); return `${r.codecLabel}, ${r.frames} frames, ${r.blob.size} bytes`; } catch (e) { return e.message; } }, opts));
console.log('errors:', errors);
await browser.close();
