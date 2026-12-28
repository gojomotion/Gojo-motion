import { build } from 'esbuild';
const { outputFiles } = await build({ entryPoints: ['src/markers.js'], bundle: true, format: 'esm', write: false });
const { detectBeats } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
for (const bpm of [90, 128, 150]) {
  const rate = 44100, secs = 30, data = new Float32Array(rate * secs), beat = 60 / bpm;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hit = (t, len, amp, freq) => { for (let i = 0; i < len * rate; i++) { const n = Math.floor(t * rate) + i; if (n < data.length) data[n] += amp * Math.exp((-i / (len * rate)) * 5) * (freq ? Math.sin((2 * Math.PI * freq * i) / rate) : rnd() * 2 - 1); } };
  const truth = [];
  for (let t = 0.3; t < secs; t += beat) { truth.push(t); hit(t, 0.15, 0.8, 60); hit(t + beat / 2, 0.04, 0.25); }
  for (let i = 0; i < 40; i++) hit(rnd() * secs, 0.05, 0.3, 800 + rnd() * 2000);
  const found = detectBeats({ sampleRate: rate, getChannelData: () => data });
  const good = found.filter(f => truth.some(t => Math.abs(t - f) < 0.05)).length;
  console.log(`${bpm} BPM: ${truth.length} real beats, ${found.length} marked, ${good} within 50 ms`);
}
