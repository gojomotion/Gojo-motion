// Two devices paired once stay in step, including while one is closed. Needs the Worker running: cd server && npx wrangler dev
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';
const wait = ms => new Promise(r => setTimeout(r, ms));
const server = process.env.SYNC ?? 'http://localhost:8787', app = 'file://' + path.resolve('dist/GojoMotion.html');
const errors = [], browsers = [];
let bad = 0; const is = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', name, JSON.stringify(got), ok ? '' : 'want ' + JSON.stringify(want)); };
async function device(width) {
  const profile = fs.mkdtempSync('/tmp/dev-');
  const open = async () => {
    const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', userDataDir: profile, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 60000 }); browsers.push(b);
    const p = await b.newPage(); p.on('pageerror', e => errors.push(e.message)); if (process.env.DEBUG) { p.on('response', r => { const q = r.request(); if (r.url().startsWith('http') && q.method() !== 'OPTIONS') console.log('NET', width, q.method(), r.url().replace(server, '').split('?')[0], r.status(), ((Date.now() % 1e6) / 1000).toFixed(1)); }); p.on('requestfailed', q => console.log('NETFAIL', width, q.method(), q.url().split('?')[0], q.failure()?.errorText)); p.on('console', m => console.log('CON', width, m.text().slice(0, 200))); } p.on('dialog', d => d.accept());
    await p.evaluateOnNewDocument(s => { localStorage.setItem('gojo-sync-server', s); localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); }, server);
    await p.setViewport({ width, height: 844 }); await p.goto(app); await wait(800); return { b, p };
  };
  return { open, ...(await open()) };
}
const names = p => p.$$eval('#home .project input', x => x.map(e => e.value).sort());
const until = async (fn, what, ms = 40000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(500); } console.log('timed out:', what); return false; };
const click = (p, text) => p.evaluate(t => [...document.querySelectorAll('button')].find(b => b.textContent.includes(t) && b.offsetParent).click(), text);
const add = async (p, name) => {
  await click(p, '+ New project'); await wait(300);
  await (await p.$('#import')).uploadFile('test/clip.mp4'); await p.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(300);
  await p.evaluate(n => (window.gojo.project.name = n), name); await wait(1800);
  await click(p, 'Projects'); await wait(800);
};
const pc = await device(1366), phone = await device(390);
await add(pc.p, 'From PC');
await pc.p.click('[data-connect]'); await pc.p.click('[data-show]'); await pc.p.waitForSelector('.connect canvas.qr');
await pc.p.screenshot({ path: 'test/out/sync-qr.png' });
await (await pc.p.$('.connect canvas.qr')).screenshot({ path: 'test/out/qr.png' });
await phone.p.click('[data-connect]'); await (await phone.p.$('[data-scan]')).uploadFile('test/out/qr.png');
await wait(1000); await phone.p.click('.connect [data-close]'); await pc.p.click('.connect [data-close]');
await until(async () => (await names(phone.p)).includes('From PC'), 'first sync');
is('phone got the PC project after scanning', await names(phone.p), ['From PC']);
await phone.p.screenshot({ path: 'test/out/sync-phone.png' });
is('media arrived whole', await phone.p.evaluate(async () => { const r = await new Promise(res => (indexedDB.open('gojo-motion').onsuccess = e => res(e.target.result))); return new Promise(res => (r.transaction('media').objectStore('media').getAll().onsuccess = e => res(e.target.result.map(f => f.size)))); }), [fs.statSync('test/clip.mp4').size]);

// PC off: the phone adds one, the PC gets it when it opens again.
await wait(8000); // Chrome writes storage to disk lazily; a harness close right after pairing can lose it
await pc.b.close();
await add(phone.p, 'Made on phone');
await until(() => phone.p.$eval('.syncline', e => e.textContent === 'Synced'), 'phone upload'); await wait(1500);
Object.assign(pc, await pc.open());
await until(async () => (await names(pc.p)).length === 2, 'catch up');
is('PC caught up after being closed', await names(pc.p), ['From PC', 'Made on phone']);

// Both open in the same project: an edit shows up on the other screen.
const enter = async (p, name) => { await p.evaluate(n => [...document.querySelectorAll('#home .project')].find(c => c.querySelector('input').value === n).querySelector('.thumb').click(), name); await wait(1200); };
await enter(pc.p, 'From PC'); await enter(phone.p, 'From PC');
await pc.p.evaluate(() => (window.gojo.project.layers[0].props.rotation = 33));
const t = Date.now();
await until(() => phone.p.evaluate(() => window.gojo.project.layers[0]?.props.rotation === 33), 'live edit');
is('edit appears on the other screen', await phone.p.evaluate(() => window.gojo.project.layers[0].props.rotation), 33);
console.log('     took', ((Date.now() - t) / 1000).toFixed(1), 's');

// Delete on one, gone on the other.
await click(pc.p, 'Projects'); await click(phone.p, 'Projects'); await wait(800);
await pc.p.click('#home [aria-label="Delete Made on phone"]'); await pc.p.click('#home [aria-label="Delete Made on phone"]');
await until(async () => (await names(phone.p)).length === 1, 'delete');
is('delete follows', await names(phone.p), ['From PC']);
is('no errors', errors, []);
for (const b of browsers) await b.close().catch(() => {});
process.exit(bad ? 1 : 0);
