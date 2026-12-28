// The colours in an exported MP4 are the ones that went in (decoded with ffmpeg as BT.709).
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
const colors = [[255, 128, 0], [200, 40, 40], [40, 160, 60], [30, 60, 200], [128, 128, 128], [235, 200, 160], [40, 20, 10], [250, 250, 250]];
execFileSync('python3', ['-c', `
import zlib,struct
c=${JSON.stringify(colors)}
w,h=640,360
rows=b''.join(b'\\0'+b''.join(bytes(c[(y//180)*4+x//160]) for x in range(w)) for y in range(h))
chunk=lambda t,d: struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
open('test/out/bars.png','wb').write(b'\\x89PNG\\r\\n\\x1a\\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(rows))+chunk(b'IEND',b''))`]);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 90000 });
const page = await browser.newPage(), errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
await page.evaluateOnNewDocument(() => { try { localStorage.setItem('gojo-motion-seen-controls', '1'); localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); } catch {} });
page.on('pageerror', e => e.message.includes('localStorage') || errors.push(e.message));
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(900);
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New project').click()); await wait(300);
await (await page.$('#import')).uploadFile('test/out/bars.png'); await wait(1500);
const b64 = await page.evaluate(async () => {
  const g = window.gojo, l = g.project.layers[0]; g.project.width = 1280; g.project.height = 720; l.dur = 0.5; l.fit = 'contain';
  const out = await g.exportVideo({ fps: 30, res: 720, quality: 'max' }), bytes = new Uint8Array(await out.blob.arrayBuffer());
  let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s);
});
fs.writeFileSync('test/out/color.mp4', Buffer.from(b64, 'base64'));
console.log(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=profile,color_range,color_space,color_transfer,color_primaries', '-of', 'csv=p=0', 'test/out/color.mp4']).toString().trim());
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', 'test/out/color.mp4', '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int,format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 1e8 });
let worst = 0;
colors.forEach((c, n) => {
  const x = (n % 4) * 320 + 160, y = Math.floor(n / 4) * 360 + 180, got = [...raw.subarray((y * 1280 + x) * 3, (y * 1280 + x) * 3 + 3)];
  worst = Math.max(worst, ...got.map((v, i) => Math.abs(v - c[i])));
  console.log(c.join(), '->', got.join());
});
assert(worst <= 4, 'worst channel error ' + worst);
assert.deepStrictEqual(errors, []);
console.log('PASS worst', worst);
await browser.close();
