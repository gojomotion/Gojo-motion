// End to end in Chrome: projects, easing graphs, draggable keyframes, timeline, effect folders, shapes, masks, exports.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('test/out', { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 240000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => localStorage.setItem('gojo-motion-seen-controls', '1'));
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => m.type() === 'error' && errors.push(m.text()));
page.on('dialog', d => d.accept());
const wait = ms => new Promise(r => setTimeout(r, ms));
const g = fn => page.evaluate(fn);
const click = t => page.evaluate(t => [...document.querySelectorAll('button')].find(b => b.textContent.startsWith(t)).click(), t);
const tool = async id => { await page.evaluate(id => { if (!document.querySelector(`[data-tool=${id}]`)) document.querySelector('.sectionbar button')?.click(); document.querySelector(`[data-tool=${id}]`).click(); }, id); await wait(250); };
const card = async n => { await tool('effects'); await click('+ Add effect'); await page.$eval('#library input[type=search]', (i, n) => { i.value = n; i.oninput({ target: i }); }, n); await wait(200);
  await page.evaluate(n => [...document.querySelectorAll('#library .card')].find(c => c.querySelector('span').textContent === n).click(), n); await wait(200); };
const drag = async (el, dx, dy = 0) => { const b = await el.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 6 }); await page.mouse.up(); await wait(700); };
const visibleGraphs = async () => { const out = []; for (const e of await page.$$('.ease')) if (await e.isVisible()) out.push(await e.$eval('.easetitle', x => x.textContent)); return out; };
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html'));
await wait(1000); await page.screenshot({ path: 'test/out/home-empty.png' });
await click('+ New project'); await wait(500);
await (await page.$('#import')).uploadFile('test/clip.mp4');
await page.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(1500);

// The way a person does it: diamond at 0, drag the timeline, change the value.
await page.click('[data-tool=transform]'); await wait(200); await page.click('.xf [aria-label="Size"]'); await wait(200); await page.click('.xf [aria-label="Add keyframe"]'); await wait(500);
await drag(await page.$('#playhead b'), 60);
console.log('time after dragging the playhead right 60px:', await g(() => window.gojo.state.time.toFixed(2)));
await page.click('.xf .chip[aria-label="Width %"]'); await wait(300); if (!(await page.$('.keypad'))) await page.click('.xf .chip[aria-label="Width %"]'); await page.keyboard.type('90'); await page.keyboard.press('Enter'); await wait(700);
await page.click('.xf [aria-label="Easing graph"]'); await wait(300);
console.log('transform graph:', await g(() => document.querySelector('.xf .graphbar small')?.textContent));
await page.screenshot({ path: 'test/out/graph2.png' });
const keys = () => g(() => JSON.stringify(window.gojo.project.layers[0].props.scale.keys?.map(k => k.t)));
console.log('scale keys:', await keys());
await drag((await page.$$('.lane u'))[1], -18);
console.log('after dragging the 2nd key in its lane:', await keys());
await drag((await page.$$('.clip u'))[1], 24);
console.log('after dragging the diamond on the clip:', await keys());
// The playhead travels; the clips stay where they are.
const headX = () => g(() => [document.getElementById('playhead').offsetLeft, document.getElementById('scroller').scrollLeft]);
await g(() => window.gojo.app.seek(0)); await wait(500); const x0 = await headX();
await page.keyboard.press('Space'); await wait(1500); const x1 = await headX(); await page.keyboard.press('Space');
console.log('playhead [x, scroll] before and during playback:', x0, x1);
const ruler = await (await page.$('#ruler')).boundingBox(); await page.mouse.click(ruler.x + 120, ruler.y + 8); await wait(500);
console.log('click on ruler at 2s ->', await g(() => window.gojo.state.time.toFixed(2)));
// An effect setting gets a graph too.
await tool('effects'); await click('+ Add effect'); await wait(2500); await page.screenshot({ path: 'test/out/folders.png' });
await page.evaluate(() => [...document.querySelectorAll('#library .card')].find(c => c.textContent.startsWith('3D')).click()); await wait(2500);
console.log('3D folder:', await g(() => [...document.querySelectorAll('#library .card span')].map(x => x.textContent)));
await page.screenshot({ path: 'test/out/folder3d.png' }); await page.click('#library [aria-label="Close effects"]');
await card('Swirl');
await g(() => window.gojo.app.seek(0)); await wait(600);
const fxKey = (await page.$$('.fx button[title="Keyframe at playhead"]'))[0];
await fxKey.click(); await wait(300);
await g(() => window.gojo.app.seek(1)); await wait(600);
await page.$eval('input[type=number][aria-label="Twist"]', i => { i.value = 20; i.onchange(); }); await wait(600);
console.log('graphs with effect keys:', await visibleGraphs());

await click('+ Shape'); await wait(600); await card('Circle Mask'); await wait(500);
for (const n of ['Pixelate', 'Kaleidoscope', 'Wave Warp', 'Pinch / Bulge', 'Mirror', 'Rectangle Mask', 'Split Mask', '3D Flip', '3D Swing']) { await card(n); await wait(150); await g(() => { const l = window.gojo.project.layers.at(-1); l.effects.at(-1).on = false; window.gojo.app.refresh(); }); }
await g(() => { window.gojo.app.seek(0.6); window.gojo.app.refresh(); }); await wait(1500);
await page.screenshot({ path: 'test/out/shape.png' });
await g(() => { for (const f of window.gojo.project.layers.at(-1).effects) f.on = true; window.gojo.app.refresh(); }); await wait(1500);
const frames = await g(async () => (await window.gojo.exportVideo({ fps: 30, res: 720 })).frames);
console.log('export with shape, masks, warps and keyed swirl, frames:', frames);
await page.setViewport({ width: 390, height: 844 }); await wait(1500);
await page.screenshot({ path: 'test/out/phone12.png' });
await page.setViewport({ width: 1366, height: 800 }); await wait(500);
// 240 fps export, then 120 fps and HDR exports.
console.log('240 fps export:', await g(async () => { const r = await window.gojo.exportVideo({ fps: 240, res: 720 }); return `${r.codecLabel} ${r.frames} frames`; }));
for (const opts of [{ fps: 120, res: 720 }, { fps: 30, res: 720, hdr: true }]) {
  const out = await page.evaluate(async o => { const r = await window.gojo.exportVideo(o); const b64 = await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.readAsDataURL(r.blob); }); return { b64, frames: r.frames, codec: r.codecLabel }; }, opts);
  writeFileSync(`test/out/${opts.hdr ? 'hdr' : 'shake120'}.mp4`, Buffer.from(out.b64, 'base64')); console.log('export', opts.fps, out.codec, out.frames);
}
// Projects: leave, come back after a restart, open, make another, round-trip a project file.
const snap = await g(() => JSON.stringify(window.gojo.project));
await click('‹ Projects'); await wait(1200);
await click('+ New project'); await wait(500); await click('+ Text'); await wait(2000); await click('‹ Projects'); await wait(1200);
await page.reload(); await wait(2500);
console.log('cards after reload:', await g(() => [...document.querySelectorAll('.project input')].map(i => i.value)));
await page.screenshot({ path: 'test/out/home.png' });
await page.evaluate(() => [...document.querySelectorAll('.project .thumb')].at(-1).click());
await page.waitForFunction(() => document.getElementById('home').hidden); await wait(1000);
console.log('first project restored exactly:', snap === await g(() => JSON.stringify(window.gojo.project)));
console.log('project file round trip:', await page.evaluate(async () => { const x = window.gojo, was = JSON.stringify(x.project), f = x.packProject(); await x.openProject(f); return JSON.stringify(x.project) === was; }));
await click('‹ Projects'); await wait(1200);
const del = async () => page.evaluate(() => document.querySelector('.project .meta button').click());
const count = () => g(() => document.querySelectorAll('.project').length);
const n = await count(); await del(); await del(); await wait(1000);
console.log('delete:', n, '->', await count());
// Music import marks beats; markers by hand; step and jump buttons.
await click('+ New project'); await wait(500);
await (await page.$('#import')).uploadFile('test/beat.wav'); await wait(2500);
const time = () => g(() => +window.gojo.state.time.toFixed(2));
const press = async id => { await page.click('#' + id); await wait(250); return time(); };
console.log('beats found:', await g(() => JSON.stringify(window.gojo.project.layers[0].beats)));
console.log('next marker x2:', await press('nextMark'), await press('nextMark'), 'previous:', await press('prevMark'));
console.log('frame +1:', await press('nextFrame'), 'end:', await press('toEnd'), 'start:', await press('toStart'));
await g(() => window.gojo.app.seek(0.26)); await wait(500); await page.click('#playhead b'); await wait(500);
console.log('marker from tapping the playhead:', await g(() => JSON.stringify(window.gojo.project.markers)));
await page.screenshot({ path: 'test/out/markers.png' });
await page.click('.clip.audio'); await wait(300); await tool('audio');
console.log('waveform on the clip:', await g(() => !!document.querySelector('.clip.audio canvas')), 'chip:', await g(() => document.querySelector('.beatcount')?.textContent));
await click('Remove all markers'); await wait(300);
console.log('after removing all:', await g(() => JSON.stringify([window.gojo.project.markers, window.gojo.project.layers[0].beats ?? null])));
await (await page.$('#import')).uploadFile('test/clip.mp4'); await wait(2500);
if (await g(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Extract audio'))) {
  await click('Extract audio'); await wait(1500);
  console.log('extracted:', await g(() => JSON.stringify(window.gojo.project.layers.map(l => [l.type, l.name, l.volume]))), 'export frames:', await g(async () => (await window.gojo.exportVideo({ fps: 30, res: 720 })).frames));
} else console.log('test clip has no sound, extract not exercised');
// Cut, then drag a clip up a row with snapping.
await click('+ New project'.length ? '‹ Projects' : ''); await wait(1200); await click('+ New project'); await wait(500);
await (await page.$('#import')).uploadFile('test/clip.mp4'); await wait(2500);
await g(() => window.gojo.app.seek(0.7)); await wait(500); await page.click('#split'); await wait(500);
const layers = () => g(() => JSON.stringify(window.gojo.project.layers.map(l => [l.type, +l.start.toFixed(2), +l.dur.toFixed(2), +l.inPoint.toFixed(2)])));
console.log('after cut:', await layers());
await page.click('#extract'); await wait(800); console.log('after extract:', await layers());
await click('+ Text'); await wait(500);
await drag((await page.$$('.clip.video'))[0], 4, -100); console.log('dragged a video clip up:', await layers());
await page.screenshot({ path: 'test/out/cut.png' });
await page.setViewport({ width: 390, height: 844 }); await wait(1500); await page.screenshot({ path: 'test/out/phone13.png' });
await page.setViewport({ width: 1366, height: 800 }); await wait(800);
await g(() => { const x = window.gojo; x.state.selected = x.project.layers[0].id; x.app.refresh(); x.app.seek(0.4); }); await wait(500);
await page.click('[data-cut=start]'); await wait(300); console.log('trim start:', await layers());
await g(() => window.gojo.app.seek(0.55)); await wait(400); await page.click('[data-cut=end]'); await wait(300); console.log('trim end:', await layers());
await g(() => { window.gojo.app.seek(0); }); await wait(300);
const held = await (await page.$('.clip.video')).boundingBox(), lane = await (await page.$('#scroller')).boundingBox();
await page.mouse.move(held.x + held.width / 2, held.y + held.height / 2); await page.mouse.down(); await page.mouse.move(lane.x + lane.width - 10, held.y + held.height / 2, { steps: 6 }); await wait(2500);
console.log('held at the right edge: scroll', await g(() => document.getElementById('scroller').scrollLeft), 'clip on screen', await g(() => { const c = document.querySelector('.clip.dragging').getBoundingClientRect(), s = document.getElementById('scroller').getBoundingClientRect(); return c.left < s.right && c.right > s.left; }));
await page.mouse.up(); await wait(500);
await page.setViewport({ width: 390, height: 844 }); await wait(800);
console.log('cut button on screen on phone:', await g(() => document.getElementById('split').getBoundingClientRect().right <= innerWidth));
console.log('errors:', errors);
await browser.close();
