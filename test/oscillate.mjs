// Oscillate against Alight Motion's published behaviour: direction of travel, Hz, waves, phase, and frequency that adds up.
import { build } from 'esbuild';
const out = await build({ stdin: { contents: "export { EFFECTS, cycles } from './src/effects.js'; export { CURVES } from './src/model.js';", resolveDir: '.' }, bundle: true, format: 'esm', write: false, loader: { '.jpg': 'dataurl' }, logLevel: 'error' });
const { EFFECTS, cycles, CURVES } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const at = (t, over = {}) => { const p = { direction: 0, angle: 0, frequency: 1, magnitude: 100, wave: 0, phase: 0, ...over }, s = { x: 0, y: 0, scale: 1, rot: 0 }; EFFECTS.oscillate.motion(p, t, s, { raw: p }); return s; };
let bad = 0; const is = (name, got, want) => { const ok = Math.abs(got - want) < 0.01; if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', name, got.toFixed(3), 'want', want); };
is('0 deg goes right first', at(0.25).x, 100); is('90 deg goes down first', at(0.25, { angle: 90 }).y, 100); is('1 Hz is back after 1 s', at(1).x, 0);
is('sine at 1/8', at(0.125).x, 70.711); is('triangle at 1/8', at(0.125, { wave: 1 }).x, 50); is('phase 0.25 starts at the far end', at(0, { phase: 0.25 }).x, 100);
is('ramp 0 to 4 Hz over 2 s', cycles({ keys: [{ t: 0, v: 0, ease: 'linear' }, { t: 2, v: 4, ease: 'linear' }] }, 2), 4);
is('after the ramp it keeps counting', cycles({ keys: [{ t: 0, v: 0, ease: 'linear' }, { t: 2, v: 4, ease: 'linear' }] }, 3), 8);
is('old project phase 90 degrees', (() => { const p = { frequency: 1, angle: 0, magnitude: 100, phase: 90, zoom: 0 }, s = { x: 0, y: 0, scale: 1 }; EFFECTS.oscillate.motion(p, 0, s, { raw: p }); return s.x; })(), 100);
is('cubic out preset', CURVES['cubic out'][2], 0.6);
is('cubic in mirrors it', CURVES['cubic in'][0], 1 - CURVES['cubic out'][2]);
if (bad) process.exit(1);
