// On a marker's own frame the flag pops and the playhead turns red; a few frames off it does not.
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
await (await page.$('#import')).uploadFile('test/still.png'); await wait(1500);
await page.evaluate(() => { const g = window.gojo; g.project.markers = [0.5, 1.5]; g.app.refresh(); });
const at = async t => { await page.evaluate(x => window.gojo.app.seek(x), t); await wait(600); return page.evaluate(() => [document.getElementById('playhead').classList.contains('beat'), document.querySelectorAll('#ruler .mark.on').length]); };
assert.deepStrictEqual(await at(0.5), [true, 1]); await page.screenshot({ path: 'test/out/beat-on.png' });
assert.deepStrictEqual(await at(0.55), [false, 0]); await page.screenshot({ path: 'test/out/beat-off.png' });
assert.deepStrictEqual(errors, []);
console.log('PASS');
await browser.close();
