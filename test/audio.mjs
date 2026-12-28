// In-app playback must not keep seeking the sound while it plays.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'], protocolTimeout: 90000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0');
  window.seeks = []; const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { get: d.get, set(v) { if (!this.paused) window.seeks.push([this.tagName, d.get.call(this), v]); d.set.call(this, v); } }); });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
for (const [i, f] of ['test/clip.mp4', 'test/beat.wav'].entries()) { await (await page.$('#import')).uploadFile(f); await page.waitForFunction(n => window.gojo.project.layers.length === n, { timeout: 30000 }, i + 1); await wait(1000); }
// heavy frames, like a slow phone
await page.evaluate(() => { window.gojo.app.seek(0); window.gojo.app.play(); const busy = () => { const t = performance.now(); while (performance.now() - t < 120); if (window.gojo.state.playing) setTimeout(busy, 80); }; busy(); });
await wait(2500);
const r = await page.evaluate(() => { const x = window.gojo, t = x.state.time; x.app.pause(); return { t, seeks: window.seeks }; });
console.log('time', r.t.toFixed(2), 'seeks while playing', r.seeks.length, JSON.stringify(r.seeks.slice(0, 5)));
assert(r.seeks.length === 0 && r.t > 1); console.log('PASS'); await browser.close();
