// npm run build -> dist/GojoMotion.html (one file, opens on a PC) and dist/site/index.html (for a web host).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
const js = (await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: true, write: false, target: ['chrome110', 'safari16.4'], charset: 'utf8', legalComments: 'inline', define: { __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version) }, loader: { '.jpg': 'dataurl' } })).outputFiles[0].text;
const html = readFileSync('src/index.html', 'utf8')
  .replace('/*CSS*/', () => readFileSync('src/styles.css', 'utf8'))
  .replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'));
mkdirSync('dist/site', { recursive: true });
writeFileSync('dist/GojoMotion.html', html.replace('<!--PWA-->', `<link rel="icon" href="data:image/png;base64,${readFileSync('src/assets/favicon.png', 'base64')}">`));
writeFileSync('dist/site/index.html', html.replace('<!--PWA-->', '<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="apple-touch-icon.png"><link rel="icon" href="icon-192.png">'));
for (const f of ['manifest.webmanifest', 'sw.js']) cpSync(`src/pwa/${f}`, `dist/site/${f}`);
for (const f of ['icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png']) cpSync(`src/assets/${f}`, `dist/site/${f}`);
writeFileSync('dist/site/_headers', '/*\n  Cache-Control: no-cache\n'); // hosts that honour it never serve a stale build
console.log(`built ${(html.length / 1e6).toFixed(2)} MB`);
