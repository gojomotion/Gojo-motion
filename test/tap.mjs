// Tapping clips or empty track space never moves the playhead, and empty space always deselects (mouse and finger).
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 60000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
for (const [tag, viewport] of [['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['desktop', { width: 1366, height: 800 }]]) {
  const context = await browser.createBrowserContext(), page = await context.newPage(), phone = tag === 'phone';
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
  page.on('pageerror', e => e.message.includes('localStorage') || errors.push(e.message));
  await page.setViewport(viewport); await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
  await (await page.$('#import')).uploadFile('test/still.png'); await wait(1500);
  const get = () => page.evaluate(() => [+window.gojo.state.time.toFixed(3), window.gojo.state.selected !== null]);
  const tap = async (x, y) => { phone ? await page.touchscreen.tap(x, y) : await page.mouse.click(x, y); await wait(400); };
  await page.evaluate(() => { const x = window.gojo; x.state.selected = null; x.app.seek(0.5); x.app.refresh(); }); await wait(500);
  for (let i = 0; i < 4; i++) {
    const clip = await (await page.$('.clip')).boundingBox();
    await tap(clip.x + clip.width * 0.8, clip.y + clip.height / 2);
    assert.deepStrictEqual(await get(), [0.5, true], `${tag}: tapping a clip selects it and leaves the playhead`);
    const box = await (await page.$('#scroller')).boundingBox();
    await tap(box.x + box.width * (0.3 + 0.15 * i), box.y + box.height - 12);
    assert.deepStrictEqual(await get(), [0.5, false], `${tag}: tapping empty space deselects and leaves the playhead`);
  }
  if (!phone) { const r = await (await page.$('#ruler')).boundingBox(); await tap(r.x + 90, r.y + 8); assert((await get())[0] !== 0.5, 'the ruler still moves the playhead'); }
  await context.close();
  console.log(tag, 'ok');
}
assert.deepStrictEqual(errors, []);
console.log('PASS');
await browser.close();
