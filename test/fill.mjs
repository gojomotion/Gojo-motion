// Shape Color & Fill: solid, linear, radial, angle and even steps.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const wait = ms => new Promise(r => setTimeout(r, ms)), g = (f, a) => page.evaluate(f, a);
const press = t => g(t => [...document.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(t)).click(), t);
await page.setViewport({ width: 1100, height: 700 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await press('+ New project'); await wait(300); await press('+ Add'); await press('Shape'); await wait(500);
await g(() => { const l = window.gojo.project.layers[0]; Object.assign(l, { shape: 'rectangle', w: 800, h: 1200 }); window.gojo.app.refresh(); document.querySelector('[data-tool=fill]').click(); });
await page.click('[data-fill=linear]'); await wait(700); await page.screenshot({ path: 'test/out/fill-1.png' });
await g(() => { const i = document.querySelector('#inspector input[type=number][aria-label="Steps (0 = smooth)"]'); i.value = 6; i.onchange(); const a = document.querySelector('#inspector input[type=number][aria-label="Angle"]'); a.value = 180; a.onchange(); }); await wait(700); await page.screenshot({ path: 'test/out/fill-2.png' });
await page.click('[data-fill=radial]'); await wait(700); await page.screenshot({ path: 'test/out/fill-3.png' });
await page.click('[data-fill=sweep]'); await wait(600); await page.screenshot({ path: 'test/out/fill-4.png' });
console.log('layer:', await g(() => { const { fill, color, color2, angle, steps } = window.gojo.project.layers[0]; return { fill, color, color2, angle, steps }; }));
console.log('errors:', errors);
await browser.close();
