// Update popup (with 24 hour snooze) and the one-time "what's new" popup.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
await page.evaluateOnNewDocument(() => { if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); const real = fetch; window.fetch = (url, o) => String(url).endsWith('version.json') ? Promise.resolve(new Response('{"version":"9.0.0"}')) : real(url, o); });
const wait = ms => new Promise(r => setTimeout(r, ms));
const titles = () => page.$$eval('dialog.popup[open] h3', x => x.map(e => e.textContent));
const open = async () => { await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900); };
const tap = async label => { await page.evaluate(l => [...document.querySelectorAll('dialog.popup button')].find(b => b.textContent === l && b.closest('dialog') === [...document.querySelectorAll('dialog.popup')].at(-1)).click(), label); await wait(200); };
await page.setViewport({ width: 390, height: 844 });
await open(); console.log('new user:', await titles()); await page.screenshot({ path: 'test/out/popup-update.png' });
await tap('Download later'); await open(); console.log('snoozed:', await titles());
await page.evaluate(() => { localStorage.setItem('gojo-motion-update-later', String(Date.now() - 25 * 3600e3)); localStorage.setItem('gojo-motion-version', '1.5.0'); });
await open(); console.log('a day later, after updating:', await titles()); await tap('✕'); console.log('after X on update:', await titles()); await page.screenshot({ path: 'test/out/popup-new.png' });
await page.setViewport({ width: 1366, height: 800 }); await page.screenshot({ path: 'test/out/popup-desk.png' });
console.log('errors', errors);
await browser.close();
