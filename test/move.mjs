// Press and drag clips and audio anywhere with finger or mouse: snaps to the playhead, hold-then-drag works, hold alone opens the menu.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
for (const phone of [false, true]) {
  const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const g = (f, a) => page.evaluate(f, a);
  await page.setViewport(phone ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width: 1366, height: 800 });
  await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
  await g(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
  for (const [i, f] of ['test/clip.mp4', 'test/beat.wav'].entries()) { await (await page.$('#import')).uploadFile(f); await page.waitForFunction(n => window.gojo.project.layers.length === n, { timeout: 30000 }, i + 1); await wait(1000); }
  const cdp = await page.createCDPSession();
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const gesture = async (sel, dx, holdMs) => {
    const b = await (await page.$(sel)).boundingBox(), x = b.x + Math.min(b.width / 2, 60), y = b.y + b.height / 2;
    if (phone) { await touch('touchStart', x, y); await wait(holdMs); if (dx) for (let k = 1; k <= 8; k++) await touch('touchMove', x + dx * k / 8, y); await wait(80); await touch('touchEnd'); }
    else { await page.mouse.move(x, y); await page.mouse.down(); await wait(holdMs); if (dx) await page.mouse.move(x + dx, y, { steps: 8 }); await page.mouse.up(); }
    await wait(500);
  };
  for (const [kind, i] of [['video', 0], ['audio', 1]]) {
    const start = () => g(i => window.gojo.project.layers[i].start, i);
    const set = () => g(i => { const x = window.gojo; x.state.zoom = 50; x.project.layers[i].start = 0; x.app.seek(2); x.app.refresh(); }, i);
    for (const holdMs of [60, 900]) {
      await set(); await wait(400);
      await gesture(`.clip.${kind}`, 50 * 1.0, holdMs); assert(Math.abs(await start() - 1) < 0.2, `${kind} free drag after ${holdMs}ms: ${await start()}`);
      assert(!(await page.$('.menu')), 'no menu after a drag');
      await set(); await wait(400);
      await gesture(`.clip.${kind}`, 50 * 2 - 9, holdMs); assert.strictEqual(await start(), 2, `${kind} snaps to the playhead`);
    }
    await set(); await wait(400);
    await gesture(`.clip.${kind}`, 0, 900); assert(await page.$('.menu'), 'hold opens the menu');
    await g(() => [...document.querySelectorAll('.menu button')].find(b => b.textContent === 'Move to playhead').click()); await wait(400);
    assert.strictEqual(await start(), 2, 'menu: move to playhead');
    console.log(phone ? 'phone' : 'desktop', kind, 'ok');
  }
  if (phone) await page.screenshot({ path: 'test/out/move-phone.png' });
  assert(!errors.filter(e => !e.includes('localStorage')).length, errors.join()); await page.close();
}
console.log('PASS'); await browser.close();
