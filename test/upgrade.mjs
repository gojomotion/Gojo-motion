// An edit autosaved by the previous release must show up in the new projects screen and open.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 40000 });
const p = await b.newPage(); await p.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); }); const wait = ms => new Promise(r => setTimeout(r, ms)); const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
await p.setViewport({ width: 390, height: 844 });
await p.goto('file:///downloads/GojoMotion.html'); await wait(1000);
await (await p.$('#import')).uploadFile('test/still.png'); await wait(4000);
await p.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(1500);
console.log('cards:', await p.evaluate(() => [...document.querySelectorAll('.project input')].map(i => i.value)));
await p.evaluate(() => document.querySelector('.project .thumb').click()); await wait(1500);
console.log('opened layers:', await p.evaluate(() => window.gojo.project.layers.map(l => l.name)));
await p.evaluate(() => { window.gojo.state.selected = window.gojo.project.layers[0].id; window.gojo.app.refresh(); document.querySelector('[data-tool=transform]').click(); }); await wait(500);
console.log('transform panel opens on an old project:', await p.evaluate(() => !!document.querySelector('.xf')));
console.log('header fits on a phone:', await p.evaluate(() => document.getElementById('exportBtn').getBoundingClientRect().right <= innerWidth), 'errors:', errors);
await b.close();
