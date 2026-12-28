// The Alight Motion arrangement: layer bar, tool grid, fixed playhead, add sheet, live speed, effect order.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 60000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
const phone = process.argv[2] !== 'desktop', tag = phone ? 'phone' : 'desktop';
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
const errors = []; page.on('pageerror', e => e.message.includes('localStorage') || errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
const g = (f, a) => page.evaluate(f, a);
const shot = n => page.screenshot({ path: `test/out/am-${tag}-${n}.png` });
const tap = async sel => { phone ? await page.tap(sel) : await page.click(sel); await wait(450); };
await page.setViewport(phone ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await g(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
for (const [i, f] of ['test/clip.mp4', 'test/still.png'].entries()) { await (await page.$('#import')).uploadFile(f); await page.waitForFunction(n => window.gojo.project.layers.length === n, { timeout: 30000 }, i + 1); await wait(900); }
await g(() => { const x = window.gojo; x.state.selected = null; x.app.seek(0.4); x.app.refresh(); }); await wait(500); await shot('1-none');
await g(() => { const x = window.gojo; x.state.selected = x.project.layers[1].id; x.app.refresh(); }); await wait(500); await shot('2-layer');
// drag on the preview moves the selected layer with no panel open
const at = () => g(() => [window.gojo.project.layers[1].props.x, window.gojo.project.layers[1].props.y]);
const v = await (await page.$('#view')).boundingBox(), before = await at();
if (phone) { const cdp = await page.createCDPSession(), t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await t('touchStart', v.x + v.width / 2, v.y + v.height / 2); for (let k = 1; k <= 6; k++) await t('touchMove', v.x + v.width / 2 + k * 8, v.y + v.height / 2 + k * 5); await t('touchEnd'); }
else { await page.mouse.move(v.x + v.width / 2, v.y + v.height / 2); await page.mouse.down(); await page.mouse.move(v.x + v.width / 2 + 48, v.y + v.height / 2 + 30, { steps: 6 }); await page.mouse.up(); }
await wait(400); assert((await at())[0] !== before[0], 'canvas drag moves the layer'); console.log('dragged to', await at());
await g(() => { const x = window.gojo; x.state.selected = x.project.layers[0].id; x.app.refresh(); }); await wait(300);
// speed applies while the slider moves, in one undo step
await tap('[data-tool=speed]');
const dur = await g(() => window.gojo.project.layers[0].dur);
const live = await g(() => { const r = document.querySelector('.speed .ruler'); const out = []; for (const v of [1.5, 2]) { r.value = v; r.dispatchEvent(new Event('input')); out.push([window.gojo.project.layers[0].speed, window.gojo.project.layers[0].dur, r.isConnected]); } r.dispatchEvent(new Event('change')); return out; });
assert(live[1][0] === 2 && live[1][2] && Math.abs(live[1][1] - dur / 2) < 1e-6, JSON.stringify(live)); await wait(400); await shot('3-speed');
await g(() => window.gojo.app.undo()); assert(Math.abs(await g(() => window.gojo.project.layers[0].dur) - dur) < 1e-6, 'one undo');
await tap('[data-bar=back]');
await g(() => { const x = window.gojo; x.state.selected = x.project.layers[1].id; x.app.refresh(); }); await wait(300);
// effects: add two, swap their order
await g(() => { const x = window.gojo; x.project.layers[1].effects = [{ id: 'a', type: 'invert', on: true, params: {} }, { id: 'b', type: 'blur', on: true, params: { strength: 0.3 } }]; x.app.refresh(); });
await tap('[data-tool=effects]'); await tap('.fx:nth-of-type(1) [data-fxdown]').catch(async () => g(() => document.querySelector('[data-fxdown]').click()));
assert.deepStrictEqual(await g(() => window.gojo.project.layers[1].effects.map(f => f.id)), ['b', 'a']); await shot('4-effects');
await tap('[data-bar=back]'); await tap('[data-tool=transform]'); await shot('5-transform'); await tap('[data-bar=back]');
await tap('[data-bar=more]'); await shot('6-more'); await page.keyboard.press('Escape');
await tap('[data-bar=parent]'); await shot('7-parent'); await page.keyboard.press('Escape');
await tap('[data-bar=back]');
assert(await g(() => !window.gojo.state.selected), 'back leaves the layer');
// playhead off the clip: move it here, or stretch it to here
await g(() => { const x = window.gojo, l = x.project.layers[1]; l.start = 2; l.dur = 1; x.state.selected = l.id; x.app.seek(0.5); x.app.refresh(); }); await wait(500);
const clipAt = () => g(() => { const l = window.gojo.project.layers[1]; return [l.start, l.dur].map(v => +v.toFixed(2)); });
assert(await g(() => document.querySelector('[data-cut=split]').hidden && !document.querySelector('[data-cut=move]').hidden)); await shot('9-off');
await tap('[data-cut=extend]'); assert.deepStrictEqual(await clipAt(), [0.5, 2.5]);
await g(() => { const x = window.gojo; x.app.undo(); }); await wait(300); await tap('[data-cut=move]'); assert.deepStrictEqual(await clipAt(), [0.5, 1]);
await g(() => { window.gojo.project.layers[0].dur = 4; window.gojo.app.refresh(); window.gojo.app.seek(3); }); await wait(400); await tap('[data-cut=move]'); assert.deepStrictEqual(await clipAt(), [2, 1]);
await g(() => { window.gojo.state.selected = null; window.gojo.app.refresh(); }); await wait(300);
if (phone) {
  // swiping the timeline scrubs; the playhead stays centred
  await g(() => { document.getElementById('scroller').scrollLeft = 90; }); await wait(500);
  const s = await g(() => [window.gojo.state.time, parseFloat(document.getElementById('playhead').style.left), document.getElementById('scroller').clientWidth, window.gojo.state.zoom]);
  console.log('scrub', s); assert(Math.abs(s[0] - 90 / s[3]) < 0.05 && Math.abs(s[1] - s[2] / 2) < 1);
  // two-finger zoom on the preview and the timeline
  const cdp2 = await page.createCDPSession(), pinch = async (sel) => { const b = await (await page.$(sel)).boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const send = (type, d) => cdp2.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }] });
    await send('touchStart', 30); for (let k = 1; k <= 6; k++) await send('touchMove', 30 + k * 10); await send('touchEnd'); await wait(400); };
  const z0 = await g(() => window.gojo.state.zoom); await pinch('#stage'); await shot('10-pinch');
  const tf = await g(() => document.getElementById('view').style.transform); console.log('preview', tf); assert(/scale\([23]/.test(tf)); await tap('#viewzoom');
  await pinch('#scroller'); const z1 = await g(() => window.gojo.state.zoom); console.log('timeline zoom', z0, z1); assert(z1 > z0 * 2);
  await tap('#fab'); await shot('8-add');
  await g(() => document.querySelector('dialog.sheet').close()); await g(() => { document.getElementById('addNull').click(); window.gojo.state.selected = null; window.gojo.app.refresh(); document.getElementById('addNull').click(); });
  assert.deepStrictEqual(await g(() => window.gojo.project.layers.filter(l => l.type === 'null').map(l => l.name)), ['Null 1', 'Null 2']);
}
console.log('errors:', errors); assert(!errors.length); console.log('PASS'); await browser.close();
