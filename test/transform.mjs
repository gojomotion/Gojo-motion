// Transform panel: every tool changes the picture, keys and curves animate it, old projects get the new properties.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 60000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const wait = ms => new Promise(r => setTimeout(r, ms));
const g = (f, a) => page.evaluate(f, a);
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(1000);
await g(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/still.png');
await page.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(1200);
const pixels = () => g(() => { const c = document.createElement('canvas'); c.width = 36; c.height = 64; const x = c.getContext('2d'); x.drawImage(document.getElementById('view'), 0, 0, 36, 64); return [...x.getImageData(0, 0, 36, 64).data]; });
const diff = (a, b) => Math.round(a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length);
const press = async name => { await page.click(`.xf [aria-label="${name}"]`); await wait(250); };
const drag = async (sel, dx, dy = 0, from = [0.5, 0.5]) => { const b = await (await page.$(sel)).boundingBox(); const x = b.x + b.width * from[0], y = b.y + b.height * from[1]; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 8 }); await page.mouse.up(); await wait(600); };
const props = keys => g(k => JSON.stringify(Object.fromEntries(k.map(n => [n, window.gojo.project.layers[0].props[n]]))), keys);
const shot = n => page.screenshot({ path: `test/out/xf-${n}.png` });
await g(() => { window.gojo.project.layers[0].edge = 'none'; window.gojo.app.refresh(); }); await wait(400);
await page.click('[data-tool=transform]'); await wait(300);
let before = await pixels(), after;
const changed = async name => { after = await pixels(); console.log(`${name}: picture change ${diff(before, after)}`); before = after; };
await drag('.pad', 40, 30); console.log(await props(['x', 'y'])); await changed('move'); await shot('move');
await press('Rotate'); await drag('.dial', -80, 80, [0.97, 0.5]); console.log(await props(['rotation'])); await changed('rotate Z'); await shot('rotate');
await press('Y'); await drag('.dial', -30, 45, [0.97, 0.5]); console.log(await props(['rotationY'])); await changed('rotate Y');
await press('Size'); await drag('.scrub', -90); console.log(await props(['scale', 'wide'])); await changed('size linked');
await press('Link width and height'); await drag('.scrub', 60); console.log(await props(['scale', 'wide', 'tall'])); await changed('width only');
await press('Skew'); await drag('.scrub', 80); console.log(await props(['skewX'])); await changed('skew'); await shot('skew');
// keypad
await page.click('.xf .chip[aria-label="Skew X"]'); await wait(300); await shot('keypad'); await page.keyboard.type('5'); await page.keyboard.press('Enter'); await wait(500); console.log('typed', await props(['skewX']));
// keyframes + curve on Move, with the pivot
await press('Move'); await press('Reset'); await press('Add keyframe');
await g(() => window.gojo.app.seek(1)); await wait(500); await drag('.pad', 0, -90); await press('Easing graph'); await wait(400);
await g(() => window.gojo.app.seek(0.25)); await wait(600); const eased = await pixels();
await press('linear'); await wait(600); console.log('curve preset changes the in-between frame:', diff(eased, await pixels()), await props(['y'])); await shot('graph');
await drag('.xf .graph', 30, -30, [0.3, 0.75]); console.log('after dragging a handle', await props(['x']));
const curve = () => g(() => JSON.stringify(window.gojo.project.layers[0].props.x.keys[0].ease));
const tool = async n => { await page.click(`.xf [data-curve=${n}]`); await wait(200); return curve(); };
console.log('overshoot on:', await tool('overshoot'), 'off:', await tool('overshoot'), 'invert:', await tool('invert'));
await tool('copy'); await page.click('.xf [aria-label="ease in"]'); await wait(200); console.log('after preset', await curve(), 'pasted back:', await tool('paste'));
await press('Easing graph'); await g(() => window.gojo.app.seek(0)); await wait(500);
for (let i = 0; i < 2; i++) { await page.click('.pad'); await wait(80); } await wait(400);
await drag('.pad', 50, 50); console.log(await props(['pivotX', 'pivotY'])); console.log('pivot dot shown:', await g(() => !document.getElementById('pivot').hidden)); await shot('pivot');
// old project without the new properties
await g(() => { const p = window.gojo.project.layers[0].props; for (const k of ['z', 'rotationX', 'rotationY', 'wide', 'tall', 'skewX', 'skewY', 'pivotX', 'pivotY']) delete p[k]; window.blob = window.gojo.packProject(); });
await g(() => window.gojo.openProject(window.blob).then(() => window.gojo.app.refresh())); await wait(800);
console.log('reopened old project:', await props(['z', 'wide', 'skewX', 'pivotX']));
await page.setViewport({ width: 390, height: 844 }); await g(() => { window.gojo.state.selected = window.gojo.project.layers[0].id; window.gojo.app.refresh(); }); await wait(1200);
await page.evaluate(() => document.querySelector('[data-tool=transform]')?.click()); await wait(300); await page.screenshot({ path: 'test/out/xf-phone.png' });
for (const n of ['Move', 'Rotate', 'Size']) { await press(n); await shot('phone-' + n); }
await press('Easing graph'); await shot('phone-graph');
console.log('errors:', errors);
await browser.close();
