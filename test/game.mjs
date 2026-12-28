// The export-screen game plays while the export runs, and costs the export next to nothing.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 100000 });
const page = await browser.newPage(), errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
page.on('pageerror', e => e.message.includes('localStorage') || errors.push(e.message));
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/still.png'); await wait(1500);
await page.evaluate(() => { window.gojo.project.layers[0].dur = 1; window.gojo.app.refresh(); });
const run = async play => {
  await page.evaluate(() => { document.getElementById('modal').close(); document.getElementById('exportBtn').click(); }); await wait(300);
  await page.evaluate(() => { const s = document.querySelector('#modal select'); s.value = '30'; s.onchange(); });
  const began = Date.now();
  await page.evaluate(() => [...document.querySelectorAll('#modal button')].find(b => b.textContent === 'Export').click());
  let shot = false;
  while (!(await page.evaluate(() => document.querySelector('#modal h2').textContent !== 'Exporting'))) {
    if (play) { const has = await page.evaluate(() => { const c = document.querySelector('.minigame'); c?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return !!c; }); if (has && !shot && Date.now() - began > 1200) { shot = true; await page.screenshot({ path: 'test/out/game.png' }); } }
    await wait(350);
  }
  const title = await page.evaluate(() => document.querySelector('#modal h2').textContent);
  return { title, seconds: (Date.now() - began) / 1000, left: await page.$$eval('.minigame', x => x.length) };
};
await run(false);
const quiet = await run(false), played = await run(true);
console.log(JSON.stringify({ quiet, played }));
assert(quiet.title === 'Done' && played.title === 'Done' && played.left === 0);
assert(played.seconds < quiet.seconds * 1.2 + 1, 'the game barely slows the export');
assert.deepStrictEqual(errors, []);
console.log('PASS');
await browser.close();
