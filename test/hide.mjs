// The eye on each timeline row: a hidden layer leaves the canvas and the export, keeps everything, and comes back.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => e.message.startsWith('SecurityError: Failed to read the \'localStorage') || errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const wait = ms => new Promise(r => setTimeout(r, ms));
const g = (f, a) => page.evaluate(f, a);
const phone = process.argv[2] === 'phone';
await page.setViewport(phone ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
const press = text => g(t => [...document.querySelectorAll('.menu button, button')].find(b => b.textContent.startsWith(t)).click(), text);
await press('+ New project'); await wait(300);
await (await page.$('#import')).uploadFile('test/clip.mp4'); await page.waitForFunction(() => window.gojo.project.layers.length === 1, { timeout: 30000 }); await wait(1200);
await (await page.$('#import')).uploadFile('test/still.png'); await page.waitForFunction(() => window.gojo.project.layers.length === 2); await wait(1200);
await g(() => { const x = window.gojo, l = x.project.layers[1]; l.start = 0; l.props.scale = 40; l.effects = [{ id: 'a', type: 'oscillate', on: true, params: { magnitude: 90, frequency: 2, angle: 0, phase: 0, zoom: 0 } }]; x.state.selected = l.id; x.app.seek(0.3); x.app.refresh(); }); await wait(900);
const shot = () => g(() => { const c = document.createElement('canvas'); c.width = 72; c.height = 128; const k = c.getContext('2d'); k.drawImage(document.getElementById('view'), 0, 0, 72, 128); return c.toDataURL(); });
const before = await shot(), saved = await g(() => JSON.stringify(window.gojo.project.layers));
const eye = async i => { const id = await g(i => window.gojo.project.layers[i].id, i); const b = await (await page.$(`[data-eye="${id}"]`)).boundingBox(); phone ? await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2) : await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await wait(700); };
await page.screenshot({ path: `test/out/eye-on${phone ? '-phone' : ''}.png` });
await eye(1);
const off = await shot(); assert(off !== before, 'canvas changed'); assert(await g(() => window.gojo.project.layers[1].hidden));
assert(await g(() => !!document.querySelector('.clip.off') && !!document.querySelector('.eye.shut')));
await page.screenshot({ path: `test/out/eye-off${phone ? '-phone' : ''}.png` });
await eye(1);
assert(await shot() === before, 'same picture after showing again');
assert(await g(s => JSON.stringify(window.gojo.project.layers.map(l => ({ ...l, hidden: false }))) === s, saved), 'nothing else changed');
// hidden video leaves the picture and mutes
await eye(0); assert(await shot() !== before, 'video hidden'); await eye(0); assert(await shot() === before);
// undo
await eye(1); await g(() => document.getElementById('undo').click()); await wait(700); assert(await g(() => !window.gojo.project.layers[1].hidden), 'undo');
// a hidden group hides its members
await g(() => { const x = window.gojo, [a, b] = x.project.layers; x.project.layers.push({ ...structuredClone(a), id: 'grp', type: 'null', group: true, name: 'G', effects: [], start: 0, dur: 5, props: { ...structuredClone(a.props) } }); b.parent = 'grp'; x.app.refresh(); }); await wait(700);
const grouped = await shot(); await eye(2); assert(await shot() === off, 'group hides member'); await eye(2); assert(await shot() === grouped);
// menu entry
const c = await (await page.$('.clip.image')).boundingBox(); await page.mouse.click(c.x + 40, c.y + 10, { button: 'right' }); await wait(300); await press('Hide layer'); await wait(500);
assert(await g(() => window.gojo.project.layers[1].hidden)); await eye(1);
// the eye stays on screen when the timeline is scrolled
await g(() => { window.gojo.state.zoom = 300; window.gojo.app.seek(4); window.gojo.app.refresh(); window.gojo.app.seek(3); }); await wait(900);
console.log('eye x after scroll:', await g(() => [Math.round(document.querySelector('#scroller').scrollLeft), Math.round(document.querySelector('.eye').getBoundingClientRect().left)]));
await page.screenshot({ path: `test/out/eye-scrolled${phone ? '-phone' : ''}.png` });
// export leaves hidden layers out (decoded from the file itself)
const frame = () => g(async () => { const r = await window.gojo.exportVideo({ fps: 30, res: 720 }); const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(r.blob); await new Promise(f => (v.onloadeddata = f)); v.currentTime = 0.3; await new Promise(f => (v.onseeked = f)); const c = document.createElement('canvas'); c.width = 36; c.height = 64; const k = c.getContext('2d'); k.drawImage(v, 0, 0, 36, 64); return k.getImageData(0, 0, 36, 64).data.reduce((s, x, i) => s + (i % 4 === 3 ? 0 : x), 0); });
await g(() => { const x = window.gojo; x.project.layers.splice(2); x.project.layers[1].parent = undefined; x.project.layers.forEach(l => (l.dur = 0.6)); x.app.refresh(); });
const full = await frame(); await g(() => window.gojo.project.layers.forEach(l => (l.hidden = true))); const none = await frame();
console.log('export brightness, shown vs hidden:', full, none); assert(full > 100000 && none < 20000);
console.log('errors:', errors); assert(!errors.length); console.log('PASS'); await browser.close();
