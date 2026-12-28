// Settings on the home screen: Dark is the default, Light switches every screen and survives a reload.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 80000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
for (const phone of [true, false]) {
  const context = await browser.createBrowserContext(), page = await context.newPage(), errors = [], dev = phone ? 'phone' : 'desk';
  page.on('pageerror', e => e.message.includes('localStorage') || errors.push(e.message));
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
  await page.setViewport(phone ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1366, height: 800 });
  await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
  const g = f => page.evaluate(f), shot = n => page.screenshot({ path: `test/out/light-${dev}-${n}.png` });
  const tap = async s => { await page.evaluate(s => document.querySelector(s).click(), s); await wait(600); };
  const theme = () => g(() => document.documentElement.dataset.theme);
  assert.equal(await theme(), 'dark', 'dark by default');
  await tap('[data-settings]'); await tap('.themepick [data-theme=light]'); assert.equal(await theme(), 'light'); await shot('1-settings');
  await tap('.themepick .x'); await shot('2-home'); await wait(500);
  await page.reload(); await wait(1000); assert.equal(await theme(), 'light', 'kept after reload');
  await g(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
  await (await page.$('#import')).uploadFile('test/clip.mp4'); await page.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(1500);
  await g(() => { const x = window.gojo; x.state.selected = x.project.layers[0].id; x.app.seek(0.4); x.app.refresh(); }); await wait(3500); await shot('3-editor');
  await tap('[data-tool=speed]'); await shot('4-speed'); await tap('[data-bar=back]');
  await g(() => { const x = window.gojo; x.state.selected = x.project.layers[0].id; x.app.refresh(); }); await wait(300);
  await tap('[data-tool=transform]'); await shot('5-transform'); await tap('[data-bar=back]');
  await g(() => { const x = window.gojo; x.state.selected = x.project.layers[0].id; x.app.refresh(); }); await wait(300);
  await tap('[data-tool=effects]'); await shot('6-effects'); await tap('[data-bar=back]');
  await tap('#exportBtn'); await shot('7-export');
  assert.deepStrictEqual(errors, []);
  console.log(dev, 'ok'); await context.close();
}
await browser.close();
