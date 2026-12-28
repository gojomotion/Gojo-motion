// Clip edges: trim in, drag back out (mouse and touch), and snapping flush against the previous clip.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const wait = ms => new Promise(r => setTimeout(r, ms)), g = (f, a) => page.evaluate(f, a);
const press = t => g(t => [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(t)).click(), t);
const phone = process.argv[2] === 'phone';
await page.setViewport(phone ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await press('+ New project'); await wait(300);
await (await page.$('#import')).uploadFile('test/clip.mp4'); await page.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(1200);
const cdp = await page.createCDPSession();
async function drag(x, y, dx) {
  if (!phone) { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y, { steps: 6 }); await page.mouse.up(); }
  else {
    const touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === null ? [] : [{ x: at, y }] });
    await touch('touchStart', x); for (let i = 1; i <= 8; i++) { await touch('touchMove', x + dx * i / 8); await wait(30); } await touch('touchEnd', null);
  }
  await wait(400);
}
const edge = async (i, side) => { const b = await (await page.$$('.clip'))[i].boundingBox(); return [side === 'r' ? b.x + b.width - 5 : b.x + 5, b.y + b.height / 2]; };
const clips = () => g(() => window.gojo.project.layers.map(l => [+l.start.toFixed(4), +l.dur.toFixed(4), +l.inPoint.toFixed(4)].join('/')));
console.log('start/dur/in:', await clips());
await drag(...await edge(0, 'r'), -40); console.log('right edge in:', await clips());
await drag(...await edge(0, 'r'), 120); console.log('right edge back out:', await clips());
await drag(...await edge(0, 'l'), 40); console.log('left edge in:', await clips());
await drag(...await edge(0, 'l'), -120); console.log('left edge back out:', await clips());
// with the playhead sitting on a trimmed end (what the Trim end button leaves behind)
await g(() => { window.gojo.app.seek(0.8); }); await wait(200); await g(() => document.querySelector('[data-cut=end]').click()); await wait(300); console.log('trim end button:', await clips());
await drag(...await edge(0, 'r'), 80); console.log('dragged out from under the playhead:', await clips());
// a second clip dropped near the first one's end locks exactly onto it, even with the playhead close by
await g(() => { const x = window.gojo, a = x.project.layers[0]; a.start = 0; a.dur = 1.0037; a.inPoint = 0; x.project.layers.push({ ...structuredClone(a), id: 'b', start: 1.5, dur: 0.4 }); x.state.selected = null; x.app.seek(1.03); x.app.refresh(); }); await wait(500);
const gap = await g(() => (1.5 - 1.0037) * window.gojo.state.zoom);
const b = await (await page.$('.clip[data-id="b"]')).boundingBox();
await drag(b.x + b.width / 2, b.y + b.height / 2, -gap + 4);
console.log('gap after snapping (seconds):', await g(() => { const [a, b] = window.gojo.project.layers; return b.start - (a.start + a.dur); }));
// extend with the buttons, and with the left edge when the clip already sits at 0s
await g(() => { const x = window.gojo, a = x.project.layers[0]; x.project.layers.splice(1); Object.assign(a, { start: 0, dur: 0.5, inPoint: 0.6 }); x.project.layers.push({ ...structuredClone(a), id: 'long', start: 0, dur: 2 }); x.state.selected = a.id; x.app.seek(1.2); x.app.refresh(); }); await wait(400);
await drag(...await edge(1, 'l'), -24); console.log('left edge out at 0s:', await clips());
await g(() => document.querySelector('[data-cut=end]').click()); await wait(300); console.log('Trim end past the clip stretches it:', await clips());
console.log('errors:', errors);
await browser.close();
