// Three and more keyframes on one property, made the way a person makes them.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const wait = ms => new Promise(r => setTimeout(r, ms)), g = (f, a) => page.evaluate(f, a);
const press = t => g(t => [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(t)).click(), t);
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await press('+ New project'); await wait(300);
await (await page.$('#import')).uploadFile('test/clip.mp4'); await page.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(1000);
const seek = async t => { await g(t => window.gojo.app.seek(t), t); await wait(350); };
const type = async (chip, v) => { await page.click(`.xf .chip[aria-label="${chip}"]`); await wait(150); if (!(await page.$('.keypad'))) await page.click(`.xf .chip[aria-label="${chip}"]`); await page.keyboard.type(String(v)); await page.keyboard.press('Enter'); await wait(300); };
const keys = k => g(k => JSON.stringify(window.gojo.project.layers[0].props[k].keys?.map(x => [+x.t.toFixed(2), x.v])), k);
await page.click('[data-tool=transform]'); await page.click('.xf .tools [aria-label="Rotate"]'); await wait(200);
await seek(0); await page.click('.xf [aria-label="Add keyframe"]'); await wait(300);
await seek(0.7); await type('Z', 90);
await seek(1.4); await type('Z', -45);
console.log('Z rotation keys:', await keys('rotation'), '| X:', await keys('rotationX'));
await page.click('.xf [aria-label="Easing graph"]'); await wait(300);
const stretches = () => g(() => [...document.querySelectorAll('.xf .stretches button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')));
console.log('graph stretches:', await stretches());
for (const [n, name] of [[0, 'ease in'], [1, 'ease out']]) { if (await page.$(`.xf [data-stretch="${n}"]`)) await page.click(`.xf [data-stretch="${n}"]`); await wait(300); await page.click(`.xf .presets [aria-label="${name}"]`); await wait(200); }
console.log('curve per stretch:', await g(() => JSON.stringify(window.gojo.project.layers[0].props.rotation.keys.map(k => k.ease))));
const at = async t => g(async t => { const { valueAt } = window.gojo; return null; }, t);
await page.click('.xf [aria-label="Back to Rotate"]'); await wait(200);
for (const t of [0.35, 0.7, 1.05, 1.4]) { await seek(t); console.log(`shown at ${t}s:`, await g(() => document.querySelector('.xf .dial button').textContent)); }
// position: keys only on the axis that was changed later
await page.click('.xf .tools [aria-label="Move"]'); await wait(200);
await seek(0); await page.click('.xf [aria-label="Add keyframe"]'); await wait(200);
for (const [t, v] of [[0.4, 50], [0.8, -50], [1.2, 80]]) { await seek(t); await type('Y', v); }
console.log('Y keys:', await keys('y'), '| X:', await keys('x'));
await page.click('.xf [aria-label="Easing graph"]'); await wait(300); console.log('position graph stretches:', await stretches());
// all three axes keyed twice, then only Z a third time: every stretch must still be reachable and shapeable
await page.click('.xf [aria-label="Back to Move"]'); await page.click('.xf .tools [aria-label="Rotate"]'); await wait(200);
await g(() => { const p = window.gojo.project.layers[0].props; for (const k of ['rotationX', 'rotationY', 'rotation']) p[k] = 0; window.gojo.app.refresh(); });
await seek(0); await page.click('.xf [aria-label="Add keyframe"]'); await wait(200); await seek(0.6); await page.click('.xf [aria-label="Add keyframe"]'); await wait(200);
await seek(1.2); await type('Z', -120);
await page.click('.xf [aria-label="Easing graph"]'); await wait(300); console.log('uneven axes, stretches:', await stretches());
await page.click('.xf [data-stretch="1"]'); await wait(200); await page.click('.xf .presets [aria-label="ease out"]'); await wait(200);
console.log('Z keys and curves:', await g(() => JSON.stringify(window.gojo.project.layers[0].props.rotation.keys.map(k => [+k.t.toFixed(2), k.v, k.ease]))));
// an effect setting with three keys
await page.click('.sectionbar button'); await page.click('[data-tool=effects]'); await press('+ Add effect');
await page.$eval('#library input[type=search]', i => { i.value = 'swirl'; i.oninput({ target: i }); }); await wait(300);
await g(() => [...document.querySelectorAll('#library .card')].find(c => c.querySelector('span').textContent === 'Swirl').click()); await wait(300);
await seek(0); await (await page.$$('.fx button[title="Keyframe at playhead"]'))[0].click(); await wait(200);
for (const [t, v] of [[0.5, 40], [1.0, 10], [1.4, 70]]) { await seek(t); await page.$eval('input[type=number][aria-label="Twist"]', (i, v) => { i.value = v; i.onchange(); }, v); await wait(200); }
console.log('effect keys:', await g(() => JSON.stringify(window.gojo.project.layers[0].effects[0].params.angle.keys?.map(x => [+x.t.toFixed(2), x.v]))));
console.log('effect graphs:', await g(() => [...document.querySelectorAll('.ease .easetitle')].filter(e => e.offsetParent).map(e => e.textContent)), await g(() => [...document.querySelectorAll('.fx button')].map(b => b.textContent).filter(x => x.includes('→'))));
// many keys, each stretch with a curve of its own
await page.click('.sectionbar button'); await page.click('[data-tool=transform]'); await page.click('.xf .tools [aria-label="Size"]'); await wait(200);
await seek(0); await page.click('.xf [aria-label="Add keyframe"]'); await wait(200);
for (let i = 1; i <= 7; i++) { await seek(i * 0.2); await page.click('.xf [aria-label="Add keyframe"]'); await wait(120); }
if (await page.$('.xf .body.graphing')) await page.click('.xf [aria-label="Easing graph"]');
await page.click('.xf [aria-label="Easing graph"]'); await wait(300);
const names = ['ease in', 'ease out', 'ease in', 'ease out', 'ease in-out', 'linear', 'ease in'];
for (const [i, name] of names.entries()) { await page.click(`.xf [data-stretch="${i}"]`); await wait(150); await page.click(`.xf .presets [aria-label="${name}"]`); await wait(100); }
console.log('8 size keys, curve on each stretch:', await g(() => window.gojo.project.layers[0].props.scale.keys.map(k => String(k.ease)).join(' / ')));
console.log('errors:', errors);
await browser.close();
