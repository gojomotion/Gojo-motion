// Export against its source: how close are the frames? usage: node test/quality.mjs [standard|high|max]
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
const quality = process.argv[2] ?? 'max';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 110000 });
const page = await browser.newPage(), errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
page.on('pageerror', e => e.message.includes('localStorage') || errors.push(e.message));
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/out/detail.mp4'); await page.waitForFunction(() => window.gojo.project.layers.length === 1); await wait(1500);
const out = await page.evaluate(async q => {
  const g = window.gojo, r = await g.exportVideo({ fps: 30, res: 720, quality: q }), bytes = new Uint8Array(await r.blob.arrayBuffer());
  let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { b64: btoa(s), size: `${r.width}x${r.height}`, canvas: `${g.project.width}x${g.project.height}` };
}, quality);
fs.writeFileSync('test/out/quality.mp4', Buffer.from(out.b64, 'base64'));
const stat = f => spawnSync('ffmpeg', ['-i', 'test/out/quality.mp4', '-i', 'test/out/detail.mp4', '-lavfi', f, '-f', 'null', '-']).stderr.toString().split('\n').filter(l => /PSNR|SSIM/.test(l)).join('').replace(/^.*\] /, '');
console.log(quality, out.canvas, '->', out.size, (fs.statSync('test/out/quality.mp4').size * 8 / 1e6).toFixed(1) + ' Mbit for 1s');
console.log(stat('psnr')); console.log(stat('ssim'));
assert.deepStrictEqual(errors, []);
await browser.close();
