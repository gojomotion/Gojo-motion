// Keyframes follow the open tool; with no tool open all show and stacked ones move together. The time pill scrubs.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import assert from 'node:assert';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 60000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
for (const [tag, viewport] of [['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['desktop', { width: 1366, height: 800 }]]) {
  const context = await browser.createBrowserContext(), page = await context.newPage(), phone = tag === 'phone';
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
  page.on('pageerror', e => e.message.includes('localStorage') || errors.push(e.message));
  await page.setViewport(viewport); await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
  await (await page.$('#import')).uploadFile('test/still.png'); await wait(1500);
  const click = async sel => { await page.evaluate(s => document.querySelector(s).click(), sel); await wait(250); };
  const shown = () => page.evaluate(() => [...document.querySelectorAll('#rows .clip.sel u')].map(u => +(+u.dataset.t).toFixed(2)).sort((a, b) => a - b).join(' '));
  await page.evaluate(() => { const g = window.gojo; g.state.selected = g.project.layers[0].id; g.project.layers[0].dur = 2; g.state.zoom = 100; g.app.refresh(); });
  await wait(300); await click('[data-tool="transform"]'); await click('.xf .tools [aria-label="Shake"]');
  const shakes = await page.$$eval('[data-shake]', b => b.map(x => x.dataset.shake));
  await click(`[data-shake="${shakes[0]}"]`); await click(`[data-shake="${shakes[1]}"]`);
  await page.evaluate(() => {
    const g = window.gojo, l = g.project.layers[0], keys = (...t) => ({ keys: t.map((at, i) => ({ t: at, v: 10 + i * 5, ease: 'linear' })) });
    l.props.x = keys(0.2, 1); l.props.rotation = keys(0.4, 1); l.props.scale = keys(1.6); l.props.opacity = keys(1.9);
    const [a, b] = l.effects, num = fx => Object.keys(fx.params).find(k => typeof fx.params[k] === 'number');
    a.params[num(a)] = keys(0.7); b.params[num(b)] = keys(1.35); g.app.seek(0); g.app.refresh();
  });
  await wait(300);
  const tab = name => click(`.xf .tools [aria-label="${name}"]`);
  await tab('Move'); assert.strictEqual(await shown(), '0.2 1', 'move');
  await tab('Rotate'); assert.strictEqual(await shown(), '0.4 1', 'rotate');
  await tab('Size'); assert.strictEqual(await shown(), '1.6', 'size');
  await tab('Skew'); assert.strictEqual(await shown(), '', 'skew');
  await tab('Shake'); assert.strictEqual(await shown(), '0.7 1.35', 'shake tab');
  await click('[data-bar="back"]'); assert.strictEqual(await shown(), '0.2 0.4 0.7 1 1.35 1.6 1.9', 'everything');
  assert.strictEqual(await page.$$eval('.lane', x => x.length), 0, 'no rows under the clip');
  await click('[data-tool="effects"]');
  const cards = await page.$$eval('.fx[data-fx]', x => x.map(e => e.dataset.fx));
  for (const [n, time] of [[0, '0.7'], [1, '1.35']]) {
    await page.evaluate(id => document.querySelector(`.fx[data-fx="${id}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), cards[n]); await wait(200);
    assert.strictEqual(await shown(), time, 'effect ' + n);
  }
  await click('[data-bar="back"]');
  // next / previous step through the selected clip's keyframes, from between them too
  const step = async (id, from) => { await page.evaluate(t => window.gojo.app.seek(t), from); await wait(150); await click(id); return page.evaluate(() => +window.gojo.state.time.toFixed(2)); };
  assert.strictEqual(await step('#nextMark', 0.5), 0.7, 'next keyframe'); const back = await step('#prevMark', 0.5); assert.strictEqual(back, 0.4, 'previous keyframe ' + back);
  assert.strictEqual(await step('#nextMark', 0.7), 1, 'next from a keyframe');
  const lit = async t => { await page.evaluate(x => window.gojo.app.seek(x), t); await wait(800); return page.$$eval('#rows .clip.sel u.under', u => u.map(x => +x.dataset.t)); };
  assert.deepStrictEqual(await lit(0.7), [0.7], 'lit on its own frame'); assert.deepStrictEqual(await lit(0.73), [], 'not two frames away');
  await page.evaluate(() => window.gojo.app.seek(0)); await wait(900);
  // drag the diamond at a given time sideways
  const pull = async (time, by) => {
    const box = await (await page.evaluateHandle(t => [...document.querySelectorAll('#rows .clip.sel u')].find(u => Math.abs(u.dataset.t - t) < 0.01), time)).boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    if (phone) { const touch = await page.touchscreen.touchStart(x, y); for (let i = 1; i <= 6; i++) await touch.move(x + by * i / 6, y); await touch.end(); }
    else { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + by, y, { steps: 6 }); await page.mouse.up(); }
    await wait(400);
  };
  const times = () => page.evaluate(() => { const p = window.gojo.project.layers[0].props; return { x: p.x.keys[1].t, r: p.rotation.keys[1].t, zoom: window.gojo.state.zoom }; });
  await pull(1, 30); let k = await times();
  assert(k.x > 1.1 && Math.abs(k.x - k.r) < 1e-9, `${tag}: stacked keys move together ${JSON.stringify(k)} ${errors}`);
  await click('[data-tool="transform"]'); await tab('Rotate'); const before = k.x;
  await pull(k.r, -30); k = await times();
  assert(k.r < before - 0.1 && k.x === before, `${tag}: in Rotate only rotation moves ${JSON.stringify(k)}`);
  await click('[data-bar="back"]');
  // the time pill: hold and drag scrubs, tap marks
  await page.evaluate(() => { window.gojo.app.seek(0.5); }); await wait(500);
  const pill = await (await page.$('#playhead b')).boundingBox(), x = pill.x + pill.width / 2, y = pill.y + pill.height / 2;
  const at = () => page.evaluate(() => ({ t: +window.gojo.state.time.toFixed(3), marks: window.gojo.project.markers?.length ?? 0, zoom: window.gojo.state.zoom, text: document.querySelector('#playhead b').textContent }));
  const expected = 0.5 + 60 / (await at()).zoom;
  if (phone) {
    const touch = await page.touchscreen.touchStart(x, y); for (let i = 1; i <= 10; i++) { await touch.move(x + 6 * i, y + i); await wait(30); }
    await page.screenshot({ path: `test/out/pill-drag-${tag}.png` }); await touch.end();
  } else { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y + 10, { steps: 10 }); await page.screenshot({ path: `test/out/pill-drag-${tag}.png` }); await page.mouse.up(); }
  await wait(500);
  let now = await at();
  assert(Math.abs(now.t - expected) < 0.06 && now.marks === 0, `${tag}: drag scrubs one to one ${now.t} want ${expected}`);
  const p2 = await (await page.$('#playhead b')).boundingBox();
  phone ? await page.touchscreen.tap(p2.x + p2.width / 2, p2.y + p2.height / 2) : await page.mouse.click(p2.x + p2.width / 2, p2.y + p2.height / 2);
  await wait(500); const after = await at();
  assert(after.marks === 1 && after.t === now.t, `${tag}: tap drops a marker ${JSON.stringify(after)}`);
  await page.screenshot({ path: `test/out/keys-${tag}.png` });
  if (phone) { // two fingers on the preview: only the selected clip changes size
    const cdp = await page.createCDPSession(), v = await (await page.$('#view')).boundingBox(), cx = v.x + v.width / 2, cy = v.y + v.height / 2;
    const send = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }] });
    const size = () => page.evaluate(() => [window.gojo.project.layers[0].props.scale, window.gojo.state.zoom, document.getElementById('view').style.transform]);
    await page.evaluate(() => { const l = window.gojo.project.layers[0]; l.props.scale = 100; window.gojo.app.refresh(); }); await wait(400);
    const was = await size();
    await send('touchStart', 30); for (let k = 1; k <= 6; k++) await send('touchMove', 30 + k * 5); await send('touchEnd'); await wait(400);
    const now = await size();
    assert(now[0] > 150 && now[1] === was[1] && !now[2], 'pinch resizes the clip only ' + JSON.stringify([was, now]));
  }
  console.log(tag, 'ok', after.text);
  await context.close();
}
assert.deepStrictEqual(errors, []);
console.log('PASS');
await browser.close();
