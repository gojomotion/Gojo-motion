// Home-screen tools: tap, pick, process, done popup, Export. AI models run here on the CPU, so clips are tiny.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const clip = 'test/out/tiny.mp4';
execSync(`ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=192x128:rate=24:duration=0.25 -f lavfi -i sine=duration=0.25 -vf scale=out_color_matrix=bt709:out_range=tv,format=yuv420p -c:v libx264 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -shortest ${clip}`);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], protocolTimeout: 100000 });
const page = await browser.newPage(); await page.evaluateOnNewDocument(() => { localStorage.setItem('gojo-motion-seen-controls', '1'); if (!localStorage.getItem('gojo-motion-lang')) localStorage.setItem('gojo-motion-lang', 'en'); localStorage.setItem('gojo-motion-version', '99.0.0'); });
const errors = []; page.on('pageerror', e => { errors.push(e.message); console.log('PAGEERR', e.message.slice(0, 200)); });
const wait = ms => new Promise(r => setTimeout(r, ms));
await page.setViewport({ width: 1366, height: 800 });
await page.goto('file://' + path.resolve('dist/GojoMotion.html')); await wait(800);
await page.screenshot({ path: 'test/out/ai-home.png' });
await page.setViewport({ width: 390, height: 844 }); await wait(400); await page.screenshot({ path: 'test/out/ai-home-phone.png' }); await page.setViewport({ width: 1366, height: 800 });
for (const kind of (process.env.KINDS ?? 'fps,hdr,upscale,interpolate').split(',')) {
  if (kind === 'upscale' || kind === 'interpolate') await page.evaluate(light => { window.GOJO_FORCE_WASM = !light; Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true }); }, !!process.env.LIGHT);
  const [chooser] = await Promise.all([page.waitForFileChooser(), page.click(`[data-ai=${kind}]`)]);
  await chooser.accept([path.resolve(clip)]); await wait(400);
  if (await page.$('.toolbox [data-go]')) { await page.screenshot({ path: `test/out/ai-${kind}-ask.png` }); await page.click('.toolbox [data-go]'); }
  await page.waitForFunction(() => document.querySelector('#export-result') || document.querySelector('.toolbox [data-go]'), { timeout: 90000, polling: 300 });
  await wait(500);
  console.log(kind, await page.$eval('.toolbox', e => e.querySelector('h2').textContent + ' | ' + (e.querySelector('.hint[role=status]') ?? e.querySelector('div .hint'))?.textContent + ' | ' + (e.querySelector('#export-result')?.getAttribute('download') ?? '')));
  const b64 = await page.evaluate(async () => { const r = document.querySelector('.toolbox').lastResult; if (!r) return null; const u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for (const c of u) s += String.fromCharCode(c); return { s: btoa(s), ext: r.ext ?? 'mp4' }; });
  if (b64) { const f = `test/out/ai-${kind}.${b64.ext}`; fs.writeFileSync(f, Buffer.from(b64.s, 'base64')); console.log(execSync(`ffprobe -v error -show_entries stream=codec_name,pix_fmt,width,height,nb_frames,r_frame_rate,duration -of csv=p=0 ${f}`).toString().trim()); }
  await page.screenshot({ path: `test/out/ai-${kind}.png` });
  await page.evaluate(() => document.querySelector('.toolbox').close()); await wait(200);
}
console.log('errors', errors);
await browser.close();
