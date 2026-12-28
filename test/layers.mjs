// Layer menu (long press and right click), the simpler toolbar, clip-aware jumps and the transition effects.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 60000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text())); page.on('dialog', d => d.accept(d.type() === 'prompt' ? 'My shake' : undefined));
const wait = ms => new Promise(r => setTimeout(r, ms));
const g = (f, a) => page.evaluate(f, a);
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
const press = text => g(t => [...document.querySelectorAll('.menu button, button')].find(b => b.textContent.startsWith(t)).click(), text);
await press('+ New project'); await wait(300);
await (await page.$('#import')).uploadFile('test/still.png'); await page.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(1200);
const names = () => g(() => window.gojo.project.layers.map(l => `${l.name}@${l.start.toFixed(2)}:${l.effects.map(f => f.type)}`));
const centre = async () => { const b = await (await page.$('.clip')).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
let [x, y] = await centre();
await page.mouse.move(x, y); await page.mouse.down(); await wait(800); await page.mouse.up(); await wait(300);
console.log('long press menu:', await g(() => [...document.querySelectorAll('.menu button')].map(b => b.textContent)));
await page.screenshot({ path: 'test/out/menu.png' });
await press('Duplicate layer'); await wait(300); console.log(await names());
[x, y] = await centre();
await page.mouse.click(x, y, { button: 'right' }); await wait(300);
console.log('right click opens it:', !!(await page.$('.menu')));
await press('Copy layer'); await g(() => { const l = window.gojo.project.layers.find(l => l.id === window.gojo.state.selected); l.effects = [{ id: 'a', type: 'oscillate', on: true, params: { magnitude: 90, frequency: 2, angle: 0, phase: 0, zoom: 0 } }]; window.gojo.app.refresh(); });
[x, y] = await centre(); await page.mouse.click(x, y, { button: 'right' }); await press('Copy layer'); await press('+ Add'); await press('Text'); await wait(500);
const onText = async item => { const b = await (await page.$('.clip.text')).boundingBox(); await page.mouse.click(b.x + 30, b.y + 10, { button: 'right' }); await wait(200); await press(item); await wait(300); };
await onText('Paste style'); console.log('after paste style on text:', await names());
await onText('Save preset'); await onText('Apply preset'); console.log('saved presets:', await g(() => [...document.querySelectorAll('.menu button')].map(b => b.textContent))); await page.keyboard.press('Escape');
await g(() => window.gojo.app.seek(1)); await onText('Paste layer'); console.log(await names());
// jumps go to the selected clip first, then the project
await g(() => { const x = window.gojo, l = x.project.layers[0]; l.start = 1; l.dur = 1; x.state.selected = l.id; x.app.seek(1.5); x.app.refresh(); }); await wait(300);
const t = async id => { await page.click(id); await wait(150); return g(() => +window.gojo.state.time.toFixed(2)); };
console.log('start:', await t('#toStart'), 'again:', await t('#toStart'), 'end:', await t('#toEnd'), 'again:', await t('#toEnd'));
// transitions move as soon as they are added
await g(() => { const x = window.gojo; x.project.layers.splice(1); const l = x.project.layers[0]; l.start = 0; l.dur = 3; l.effects = []; l.edge = 'none'; x.state.selected = l.id; x.app.seek(0); x.app.refresh(); });
const pixels = () => g(() => { const c = document.createElement('canvas'); c.width = 36; c.height = 64; const k = c.getContext('2d'); k.drawImage(document.getElementById('view'), 0, 0, 36, 64); return [...k.getImageData(0, 0, 36, 64).data]; });
const lit = p => Math.round(p.reduce((s, v, i) => s + (i % 4 === 3 ? 0 : v), 0) / (36 * 64 * 3));
for (const name of ['Wipe', 'Radial Wipe', 'Page Curl', '3D Cube', 'Long Shadow']) {
  await g(() => { const l = window.gojo.project.layers[0]; l.effects = []; l.props.scale = 70; window.gojo.app.seek(0); window.gojo.app.refresh(); document.querySelector('[data-tool=effects]')?.click(); }); await wait(400);
  await press('+ Add effect');
  await page.$eval('#library input[type=search]', (i, n) => { i.value = n; i.oninput({ target: i }); }, name); await wait(300);
  await g(n => [...document.querySelectorAll('#library .card')].find(c => c.querySelector('span').textContent === n).click(), name); await wait(300);
  const seen = [];
  for (const [i, at] of [0, 0.25, 1].entries()) { await g(a => window.gojo.app.seek(a), at); await wait(600); seen.push(lit(await pixels())); if (i === 1) await page.screenshot({ path: `test/out/t-${name.replace(/ /g, '')}.png` }); }
  console.log(`${name}: brightness at 0s, 0.25s, 1s:`, seen.join(' '));
}
// fit modes on a picture that does not match the canvas, and centre snapping
await g(() => { const x = window.gojo, p = x.project; p.width = 1920; p.height = 1080; p.layers.splice(1); const l = p.layers[0]; l.effects = []; l.props.scale = 100; l.props.x = 300; x.state.selected = l.id; x.app.seek(0); x.app.refresh(); }); await wait(600);
if (await page.$('[data-tool=transform]') === null) { await page.click('[data-bar=back]'); await wait(300); }
await page.click('[data-tool=transform]'); await wait(300);
const corner = async () => { const p = await g(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; const k = c.getContext('2d'); k.drawImage(document.getElementById('view'), 0, 0, 64, 36); const at = (x, y) => [...k.getImageData(x, y, 1, 1).data].slice(0, 3).join(); return [at(2, 18), at(62, 18), at(32, 2)]; }); return p.join(' | '); };
for (const v of ['contain', 'cover', 'stretch']) { await page.click('[data-bar=more]'); await page.click(`.menu [data-fit=${v}]`); await wait(700); console.log(v, 'left | right | top:', await corner(), 'x =', await g(() => window.gojo.project.layers[0].props.x)); }
const hb = await (await page.$('#handle')).boundingBox();
await page.mouse.move(hb.x + 17, hb.y + 17); await page.mouse.down(); await page.mouse.move(hb.x + 90, hb.y + 60, { steps: 4 }); await page.mouse.move(hb.x + 22, hb.y + 14, { steps: 4 }); await wait(300);
console.log('no centre snap (x, y, guide shown):', await g(() => [window.gojo.project.layers[0].props.x, window.gojo.project.layers[0].props.y, !document.getElementById('guideX').hidden]));
await page.screenshot({ path: 'test/out/snap.png' }); await page.mouse.up(); await wait(200);
console.log('guides gone after release:', await g(() => document.getElementById('guideX').hidden));
await g(() => { const p = window.gojo.project; p.width = 1080; p.height = 1920; p.layers[0].fit = 'cover'; });
// a tap on blank timeline deselects
const blank = await (await page.$('#scroller')).boundingBox();
await g(() => { window.gojo.state.selected = window.gojo.project.layers[0].id; window.gojo.app.refresh(); });
await page.mouse.click(blank.x + blank.width - 60, blank.y + blank.height - 20); await wait(300);
console.log('deselected by blank tap:', await g(() => window.gojo.state.selected === null));
await g(() => { window.gojo.state.selected = window.gojo.project.layers[0].id; window.gojo.app.refresh(); });
// groups, parenting and the layers panel
await g(() => { const x = window.gojo, p = x.project; p.layers.splice(1); const l = p.layers[0]; l.start = 0; l.dur = 3; l.effects = []; l.props.x = 0; l.props.scale = 50; x.state.selected = null; x.app.seek(0); x.app.refresh(); }); await wait(300);
await press('+ Add'); await press('Text'); await wait(400);
await page.click('#layersBtn'); await wait(300);
const rows = await page.$$('.layerrow');
const rb = await rows[0].boundingBox(); await page.mouse.move(rb.x + 40, rb.y + 15); await page.mouse.down(); await wait(700); await page.mouse.up(); await wait(200);
await (await page.$$('.layerrow'))[1].click(); await wait(200);
console.log('selected in panel:', await g(() => document.querySelectorAll('.layerrow.on').length));
await page.click('[data-sel=group]'); await wait(500);
const tree = () => g(() => window.gojo.project.layers.map(l => `${l.type}${l.group ? '(group)' : ''}${l.parent ? '<child' : ''} x=${l.props.x}`));
console.log('grouped:', await tree());
await page.screenshot({ path: 'test/out/group.png' });
const gb = await (await page.$('#handle')).boundingBox(); await page.mouse.move(gb.x + 17, gb.y + 17); await page.mouse.down(); await page.mouse.move(gb.x + 100, gb.y + 17, { steps: 4 }); await page.mouse.up(); await wait(600);
console.log('after dragging the group on the preview:', await tree());
await page.click('[data-sel=ungroup]'); await wait(500); console.log('ungrouped, layers keep their place:', await tree());
await press('+ Add'); await press('Null object'); await wait(300); await page.click('#layersBtn'); await wait(300);
await (await page.$$('.layerrow')).at(-1).click(); await wait(300);
const nullId = await g(() => window.gojo.project.layers.find(l => l.type === 'null').id);
await page.click('[data-bar=parent]'); await wait(200); await g(() => [...document.querySelectorAll('.menu button')].find(b => b.textContent.includes('Null 1')).click()); await wait(300); assert(await g(id => window.gojo.project.layers.some(l => l.parent === id), nullId), 'parented from the layer bar'); console.log('parented to a null:', await tree());
// three keyframes, a different curve on each stretch, and the keyframe rows
await g(() => { const x = window.gojo, l = x.project.layers[0]; delete l.parent; l.props.rotation = { keys: [{ t: 0, v: 0, ease: 'linear' }, { t: 1, v: 90, ease: 'linear' }, { t: 2, v: 0, ease: 'linear' }] }; x.state.selected = l.id; x.app.seek(0); x.app.refresh(); }); await wait(500);
await page.click('[data-tool=transform]'); await wait(300); await page.click('.xf .tools [aria-label=Rotate]'); await wait(200); await page.click('.xf [aria-label="Easing graph"]'); await wait(500);
await page.click('.xf [aria-label="ease in"]'); await wait(200); await page.click('.xf [data-stretch="1"]'); await wait(300); await page.click('.xf [aria-label="ease out"]'); await wait(300);
console.log('curves per stretch:', await g(() => JSON.stringify(window.gojo.project.layers[0].props.rotation.keys.map(k => k.ease))));
await page.screenshot({ path: 'test/out/keys.png' });
await g(() => { window.gojo.project.layers.splice(1); window.gojo.app.refresh(); });
// redo, and the radial wipe directions
await g(() => { const x = window.gojo; x.state.selected = x.project.layers[0].id; x.app.refresh(); });
const count = () => g(() => window.gojo.project.layers.length);
await press('+ Add'); await press('Text'); await wait(300); const n0 = await count(); await page.click('#undo'); await wait(200); const n1 = await count(); await page.click('#redo'); await wait(200);
console.log('add, undo, redo layer counts:', n0, n1, await count());
await g(() => { window.gojo.project.layers.splice(1); window.gojo.app.refresh(); });
const wipeAt = async direction => { await g(d => { const x = window.gojo, l = x.project.layers[0]; l.props.scale = 100; l.effects = [{ id: 'w', type: 'radialWipe', on: true, params: { progress: 30, direction: d, count: 1, angle: 0, feather: 0 } }]; x.app.seek(0.1); x.app.refresh(); }, direction); await wait(600); return g(() => { const c = document.createElement('canvas'); c.width = 36; c.height = 64; const k = c.getContext('2d'); k.drawImage(document.getElementById('view'), 0, 0, 36, 64); const lit = (x, y) => k.getImageData(x, y, 1, 1).data.slice(0, 3).some(v => v > 30) ? 1 : 0; return `right-of-top ${lit(30, 8)}, left-of-top ${lit(6, 8)}`; }); };
for (const [d, name] of ['clockwise', 'counterclockwise', 'both'].entries()) console.log(name, await wipeAt(d));
// curl mid-way, and a shadow over a light background
const shot = async (type, params, at, file) => {
  await g(([type, params]) => { const x = window.gojo, p = x.project;
    if (p.layers.length === 1) p.layers.unshift({ ...structuredClone(p.layers[0]), id: 'bg', type: 'shape', shape: 'rectangle', color: '#d0d0d0', w: 1080, h: 1920, outline: 0, assetId: undefined, start: 0, dur: 3, effects: [], props: { ...p.layers[0].props, scale: 100 } });
    p.layers[1].props.scale = 55; p.layers[1].effects = [{ id: 'z', type, on: true, params }]; x.app.seek(0); x.app.refresh(); }, [type, params]);
  await g(a => window.gojo.app.seek(a), at); await wait(800); await page.screenshot({ path: `test/out/${file}.png` });
};
await shot('pageCurl', { progress: 40, angle: 20, radius: 140 }, 0.5, 'curl');
await shot('longShadow', { angle: 45, length: 300, opacity: 60, fade: 50 }, 0.6, 'shadow');
console.log('errors:', errors);
await browser.close();
