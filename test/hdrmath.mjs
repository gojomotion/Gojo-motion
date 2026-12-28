// HDR tool colour maths: white reaches the peak, black stays black, colours keep their ratios and nothing clips to white.
import { createBrightConverter } from '../src/hlg.js';
const A = 0.17883277, B = 0.28466892, C = 0.55991073, inv = s => (s <= 0.5 ? s * s / 3 : (Math.exp((s - C) / A) + B) / 12);
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const to2020 = ([r, g, b]) => [0.6274 * r + 0.3293 * g + 0.0433 * b, 0.0691 * r + 0.9195 * g + 0.0114 * b, 0.0164 * r + 0.088 * g + 0.8956 * b];
const COLORS = { white: [255, 255, 255], black: [0, 0, 0], 'light pink': [255, 200, 220], 'light blue': [180, 220, 255], cream: [250, 240, 200], red: [255, 0, 0], blue: [0, 0, 255], grey: [128, 128, 128], shadow: [40, 30, 50] };
for (const glow of [0, 0.4, 1]) for (const [name, rgb] of Object.entries(COLORS)) {
  const out = createBrightConverter(2, 2, glow)(new Uint8ClampedArray([...rgb, 255, ...rgb, 255, ...rgb, 255, ...rgb, 255]));
  const y = (out[0] - 64) / 876, cb = (out[4] - 512) / 896, cr = (out[5] - 512) / 896;
  const R = y + 1.4746 * cr, Bl = y + 1.8814 * cb, G = (y - 0.2627 * R - 0.0593 * Bl) / 0.678;
  const scene = [R, G, Bl].map(v => inv(Math.min(1, Math.max(0, v)))), Ys = 0.2627 * scene[0] + 0.678 * scene[1] + 0.0593 * scene[2];
  const shown = scene.map(v => v * Ys ** 0.2); // what an HLG screen displays
  const want = to2020(rgb.map(lin)), hue = a => a.map(v => (v / (Math.max(...a) || 1)).toFixed(2)).join(',');
  console.log(glow, name.padEnd(10), 'peak', Math.max(...shown).toFixed(3), '(was', Math.max(...want).toFixed(3) + ')', 'ratio', hue(shown), 'was', hue(want));
}
