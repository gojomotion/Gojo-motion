// Upscale quality offers Anime or Real life footage; the real-life model loads and runs (on the CPU here, so the clip is tiny).
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
import { execSync } from 'node:child_process';
const clip = 'test/out/tiny-real.mp4';
execSync(`ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=96x64:rate=24:duration=0.09 -pix_fmt yuv420p -c:v libx264 ${clip}`);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const page = await browser.newPage(), errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
await page.evaluateOnNewDocument(() => { window.GOJO_FORCE_WASM = true; localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
page.on('pageerror', e => errors.push(e.message));
await page.setViewport({ width: 390, height: 844 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
const chooser = page.waitForFileChooser(); await page.click('[data-ai=upscale]'); await (await chooser).accept([clip]); await wait(800);
const done = () => page.waitForFunction(() => /done/i.test(document.querySelector('dialog.toolbox h2')?.textContent ?? '') || document.querySelector('dialog.toolbox [data-go]'), { timeout: 60000 });
await done(); // the first pass is the anime model, as before
assert.equal(await page.$eval('[data-footage]', b => b.textContent), 'Redo for real-life footage');
await page.click('[data-footage]'); await wait(300); await done();
await page.screenshot({ path: 'test/out/real-done.png' });
const out = await page.evaluate(() => ({ text: document.querySelector('dialog.toolbox').innerText, real: !!document.querySelector('script[src="ai/real.js"]'), next: document.querySelector('[data-footage]')?.textContent }));
console.log(JSON.stringify(out));
assert(/192x128/.test(out.text) && out.real && out.next === 'Redo for anime footage');
assert.deepStrictEqual(errors, []); console.log('PASS'); await browser.close();
