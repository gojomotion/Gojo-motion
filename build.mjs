// npm run build -> dist/GojoMotion.html (one file, opens on a PC) and dist/site/index.html (for a web host).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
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

// The AI tools sit beside the app in ai/. Models travel as scripts because a page opened from disk cannot fetch files.
mkdirSync('dist/ai', { recursive: true });
await build({ entryPoints: ['src/ai/engine.js'], bundle: true, format: 'iife', globalName: 'GojoAI', minify: true, outfile: 'dist/ai/engine.js', target: ['chrome113'], legalComments: 'inline', logLevel: 'error' });
const pack = (name, file) => writeFileSync(`dist/ai/${name}.js`, `(window.GOJO_AI??={}).${name}="${gzipSync(readFileSync(file)).toString('base64')}";`);
pack('runtime', 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm');
pack('rife', 'models/rife-4.25-fp32.onnx');
pack('esrgan', 'models/realesr-animevideov3.onnx');
pack('real', 'models/realesr-general-x4v3.onnx');
cpSync('models/LICENSES.txt', 'dist/ai/LICENSES.txt');

// The public site: a download page, the web app under app/, and version.json for update notices.
const { version } = JSON.parse(readFileSync('package.json'));
mkdirSync('dist/pages', { recursive: true });
cpSync('dist/site', 'dist/pages/app', { recursive: true });
cpSync('dist/ai', 'dist/pages/app/ai', { recursive: true });
// Hex Clash (Nate's mini game) shares the site: every release has to carry it, or the gh-pages force-push wipes it.
cpSync('clash', 'dist/pages/clash', { recursive: true });
cpSync('poop', 'dist/pages/poop', { recursive: true }); // Nate's tap race, shared the same way
writeFileSync('dist/pages/version.json', JSON.stringify({ version }));
writeFileSync('dist/pages/index.html', readFileSync('src/download.html', 'utf8').replaceAll('VERSION', version));
// For hot updates: the iPhone and Android apps compare version.txt and fetch these two files.
writeFileSync('dist/version.txt', version);
mkdirSync('dist/pages/hot/ai', { recursive: true });
cpSync('dist/GojoMotion.html', 'dist/pages/hot/GojoMotion.html');
cpSync('dist/ai/engine.js', 'dist/pages/hot/ai/engine.js');
writeFileSync('dist/pages/hot/version.txt', version);
