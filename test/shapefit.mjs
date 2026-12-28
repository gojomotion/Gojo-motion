// A shape can fit, fill or stretch to the composition, measured from the pixels on screen.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 60000 });
const page = await browser.newPage(), errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
page.on('pageerror', e => e.message.includes('localStorage') || errors.push(e.message));
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await page.evaluate(() => document.getElementById('addShape').click()); await wait(500);
await page.evaluate(() => { const x = window.gojo, l = x.project.layers[0]; Object.assign(l, { shape: 'rectangle', w: 400, h: 200, color: '#ff0000' }); x.state.selected = l.id; x.app.seek(0.5); x.app.refresh(); });
await wait(300);
await page.evaluate(() => document.querySelector('[data-tool=transform]').click()); await wait(500);
assert.equal(await page.$('#inspector [data-fit]'), null, 'no longer in Move & Transform');
await page.evaluate(() => document.querySelector('[data-bar=back]').click()); await wait(300);
// share of the frame's width and height that is red along its middle lines
const red = () => page.evaluate(() => { const v = document.getElementById('view'), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const g = c.getContext('2d'); g.drawImage(v, 0, 0);
  const share = (x, y, w, h) => { const d = g.getImageData(x, y, w, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] > 200 && d[i + 1] < 60; return +(n / (w * h)).toFixed(2); };
  return [share(0, v.height >> 1, v.width, 1), share(v.width >> 1, 0, 1, v.height), v.width / v.height]; });
for (const [fit, label] of [['contain', 'Fit to composition'], ['cover', 'Fill composition area'], ['stretch', 'Stretch to composition area']]) {
  assert.equal(await page.evaluate(f => { document.querySelector('[data-bar=more]').click(); const b = document.querySelector(`.menu [data-fit=${f}]`); const t = b.textContent; b.click(); return t; }, fit), label); await wait(500);
  const [w, h, aspect] = await red(); console.log(fit, w, h, aspect.toFixed(2));
  await page.screenshot({ path: `test/out/shapefit-${fit}.png` });
  if (fit === 'contain') assert(w > 0.98 && Math.abs(h - aspect / 2) < 0.02);
  else assert(w > 0.98 && h > 0.98);

}
assert.deepStrictEqual(errors, []); console.log('PASS'); await browser.close();
