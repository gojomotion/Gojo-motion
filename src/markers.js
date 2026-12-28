// Markers: ones the user places, plus beats found in audio. Beats are stored in source time on their layer,
// so they move and trim with the clip.
import { project, assets, speedOf } from './model.js';

/** Every marker in project time, sorted. */
export function allMarkers() {
  const list = [...(project.markers ?? [])];
  for (const l of project.layers) for (const b of l.beats ?? []) if (b >= l.inPoint && b <= l.inPoint + l.dur * speedOf(l)) list.push(l.start + (b - l.inPoint) / speedOf(l));
  return list.sort((a, b) => a - b);
}
export const nextMarker = (t, end) => allMarkers().find(m => m > t + 0.02 && m <= end) ?? end;
export const previousMarker = t => allMarkers().filter(m => m < t - 0.02).pop() ?? 0;
export function toggleMarker(t) {
  project.markers ??= [];
  const i = project.markers.findIndex(m => Math.abs(m - t) < 0.06);
  if (i >= 0) project.markers.splice(i, 1); else project.markers.push(t);
  return i < 0;
}

/** How sharply the loudness rises in each 512-sample slice, the low end (kick) counting double. */
function onsets(data, rate, hop) {
  const n = Math.floor(data.length / hop), out = new Float32Array(n), a = 1 - Math.exp((-2 * Math.PI * 150) / rate);
  let lp = 0, lowBefore = 0, fullBefore = 0;
  for (let i = 0; i < n; i++) {
    let l = 0, f = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) { lp += a * (data[j] - lp); l += lp * lp; f += data[j] * data[j]; }
    const low = Math.log1p((100 * l) / hop), full = Math.log1p((100 * f) / hop);
    out[i] = 2 * Math.max(0, low - lowBefore) + Math.max(0, full - fullBefore);
    lowBefore = low; fullBefore = full;
  }
  return out;
}
/** Beat times (seconds into the file). Finds the song's tempo, then the chain of hits that best keeps it
 *  (dynamic-programming beat tracking), so off-beat hats and vocals are not marked. */
export function detectBeats(buffer) {
  const rate = buffer.sampleRate, hop = 512, fps = rate / hop, o = onsets(buffer.getChannelData(0), rate, hop), n = o.length;
  const sd = Math.sqrt(o.reduce((s, v) => s + v * v, 0) / Math.max(1, n));
  if (!(sd > 0.02) || n < fps * 2) return [];
  for (let i = 0; i < n; i++) o[i] /= sd;
  // tempo: the lag at which the hits best line up with themselves, favouring everyday tempos
  let period = 0, best = 0;
  for (let lag = Math.floor((fps * 60) / 190); lag <= Math.ceil((fps * 60) / 65); lag++) {
    let sum = 0;
    for (let i = lag + 1; i < n - 1; i++) sum += o[i] * (o[i - lag] + 0.5 * (o[i - lag - 1] + o[i - lag + 1]));
    const score = (sum / (n - lag)) * Math.exp(-0.5 * (Math.log2((60 * fps) / lag / 125) / 0.9) ** 2);
    if (score > best) { best = score; period = lag; }
  }
  if (!period) return [];
  const score = new Float32Array(n), back = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let top = 0;
    for (let j = Math.max(0, i - 2 * period); j <= i - Math.round(period / 2); j++) {
      const value = score[j] - 100 * Math.log((i - j) / period) ** 2;
      if (value > top) { top = value; back[i] = j; }
    }
    score[i] = o[i] + top;
  }
  let at = n - 1;
  for (let i = Math.max(0, n - period); i < n; i++) if (score[i] > score[at]) at = i;
  const frames = [];
  for (; at >= 0; at = back[at]) frames.push(at);
  return frames.reverse().map(f => { // settle on the exact hit nearby
    let top = f;
    for (let j = Math.max(0, f - 3); j <= Math.min(n - 1, f + 3); j++) if (o[j] > o[top]) top = j;
    return o[top] > 0.5 ? Math.round((top / fps) * 1000) / 1000 : null;
  }).filter(t => t !== null);
}
export const audioOf = layer => assets.get(layer?.assetId)?.audioBuffer;

const peaks = new WeakMap(), PEAKS = 200; // loudness per 1/200 s of a file
/** Draws the waveform of the part of the file a clip uses. */
export function drawWave(canvas, buffer, from, dur) {
  let list = peaks.get(buffer);
  if (!list) {
    const data = buffer.getChannelData(0), hop = Math.max(1, Math.floor(buffer.sampleRate / PEAKS));
    list = new Float32Array(Math.ceil(data.length / hop));
    for (let i = 0; i < data.length; i++) { const n = (i / hop) | 0; if (Math.abs(data[i]) > list[n]) list[n] = Math.abs(data[i]); }
    peaks.set(buffer, list);
  }
  const g = canvas.getContext('2d'), { width, height } = canvas, rate = buffer.sampleRate / Math.max(1, Math.floor(buffer.sampleRate / PEAKS));
  g.fillStyle = 'rgba(255,255,255,.75)';
  for (let x = 0; x < width; x++) {
    const a = Math.floor((from + (x / width) * dur) * rate), b = Math.max(a + 1, Math.floor((from + ((x + 1) / width) * dur) * rate));
    let top = 0; for (let i = a; i < b; i++) top = Math.max(top, list[i] ?? 0);
    const h = Math.max(1, Math.min(1, top) * height);
    g.fillRect(x, (height - h) / 2, 1, h);
  }
}
