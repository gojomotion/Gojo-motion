// Sound effects: the maths is finite and audible per effect; in the app a choice sticks, plays in the preview and is in the export.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
import { process as fx, VOICES } from '../src/audiofx.js';
const rate = 48000, x = Float32Array.from({ length: rate * 2 }, (_, i) => (i < rate ? 0.5 * Math.sin(2 * Math.PI * 220 * i / rate) + 0.2 * Math.sin(2 * Math.PI * 3000 * i / rate) : 0));
const rms = (s, a = 0, b = s.length) => Math.sqrt(s.slice(a, b).reduce((t, v) => t + v * v, 0) / (b - a));
const crossings = s => { let n = 0; for (let i = 1; i < rate; i++) if (s[i - 1] < 0 && s[i] >= 0) n++; return n; };
for (const [id] of VOICES.slice(1)) {
  const y = fx(x, rate, id, 1);
  assert(y.length === x.length && y.every(v => Number.isFinite(v) && Math.abs(v) <= 1), id + ' finite and in range');
  const diff = rms(y.map((v, i) => v - x[i]));
  assert(diff > 0.05 && rms(y, 0, rate) > 0.03, `${id} audible ${diff.toFixed(3)} ${rms(y, 0, rate).toFixed(3)}`);
  console.log(id.padEnd(11), 'level', rms(y, 0, rate).toFixed(2), 'tail', rms(y, rate + 2000).toFixed(3), 'cycles', crossings(y));
}
const low = Float32Array.from({ length: rate }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 440 * i / rate));
assert(crossings(fx(low, rate, 'deep')) < 380 && crossings(fx(low, rate, 'chipmunk')) > 560, 'pitch moves ' + [crossings(fx(low, rate, 'deep')), crossings(fx(low, rate, 'chipmunk'))]);
assert(rms(fx(x, rate, 'echo'), rate + 2000) > 0.03, 'echo rings on after the sound stops');
assert(rms(fx(x, rate, 'echo', 0).map((v, i) => v - x[i])) < 1e-3, 'strength 0 is the original');

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
const page = await browser.newPage(), errors = [];
await page.evaluateOnNewDocument(() => {
  try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {}
  const play = HTMLMediaElement.prototype.play; window.played = new Set();
  HTMLMediaElement.prototype.play = function () { window.played.add(this); return play.call(this); };
});
page.on('pageerror', e => e.message.includes('localStorage') || errors.push(e.message));
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/beat.wav'); await wait(2000);
await page.evaluate(() => { const g = window.gojo; g.state.selected = g.project.layers[0].id; g.app.refresh(); }); await wait(300);
await page.click('[data-tool="voice"]'); await wait(200);
await page.click('[data-voice="underwater"]'); await wait(1500);
await page.screenshot({ path: 'test/out/voice-phone.png' });
const state = await page.evaluate(() => ({ voice: window.gojo.project.layers[0].voice, playing: [...window.played].map(m => [m.tagName, m.muted, m.paused, +m.currentTime.toFixed(2)]), time: +window.gojo.state.time.toFixed(2) }));
console.log(JSON.stringify(state));
assert(state.voice === 'underwater');
assert(state.playing.some(p => !p[1] && !p[2] && p[3] > 0.5), 'the processed copy is playing, unmuted');
assert(state.playing.filter(p => !p[1] && !p[2]).length === 1, 'only one of the two is audible');
await page.evaluate(() => window.gojo.app.pause());
await page.click('[data-voice="underwater"]'); await wait(200);
assert(await page.$('[data-voice="none"]') === null, 'no Original button');
assert(await page.evaluate(() => window.gojo.project.layers[0].voice === undefined));
// a finger leaves a dot that follows it and fades
const touch = await page.touchscreen.touchStart(100, 700);
const dot = () => page.evaluate(() => [...document.querySelectorAll('.touchdot')].map(d => { const r = d.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2), d.className]; }));
assert.deepStrictEqual(await dot(), [[100, 700, 'touchdot']]);
await touch.move(180, 720); assert.deepStrictEqual(await dot(), [[180, 720, 'touchdot']]);
await page.screenshot({ path: 'test/out/dot-phone.png' });
await touch.end(); await wait(500); assert.deepStrictEqual(await dot(), []);
// the export carries the effect: underwater takes the highs out
const energy = voice => page.evaluate(async v => {
  const g = window.gojo; g.app.pause(); const l = g.project.layers[0]; if (v) l.voice = v; else delete l.voice;
  const out = await g.exportVideo({ fps: 30, res: 360 }), buf = await new AudioContext().decodeAudioData(await out.blob.arrayBuffer()), d = buf.getChannelData(0);
  let diff = 0, all = 0; for (let i = 1; i < d.length; i++) { diff += (d[i] - d[i - 1]) ** 2; all += d[i] ** 2; }
  return { high: +(diff / all).toFixed(4), level: +Math.sqrt(all / d.length).toFixed(3), seconds: +buf.duration.toFixed(2) };
}, voice);
await page.evaluate(() => { window.gojo.app.pause(); });
await page.evaluate(() => [...document.querySelectorAll('button')].length);
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/out/tone.wav'); await wait(2000);
const plain = await energy(null), under = await energy('underwater');
console.log('export', JSON.stringify({ plain, under }));
assert(under.high < plain.high / 3 && under.level > 0.02, 'export is muffled, not silent');
assert.deepStrictEqual(errors, []);
console.log('PASS');
await browser.close();
