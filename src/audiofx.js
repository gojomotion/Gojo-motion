// Sound effects (underwater, echo, voice filters). Plain sample maths, so preview and export use the very same audio.
// A processed track keeps the length of the original: trims, splits and speed all still line up.

export const VOICES = [['none', 'Original'], ['underwater', 'Underwater'], ['muffled', 'Next room'], ['echo', 'Echo'], ['hall', 'Big hall'],
  ['phone', 'Phone call'], ['megaphone', 'Megaphone'], ['deep', 'Deep voice'], ['chipmunk', 'Chipmunk'], ['robot', 'Robot'], ['bass', 'Bass boost']];

const map = (x, fn) => { const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = fn(x[i], i); return y; };

// RBJ cookbook filters
function biquad(x, rate, type, freq, q = 0.707, db = 0) {
  const w = 2 * Math.PI * Math.min(freq, rate * 0.45) / rate, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40), s = 2 * Math.sqrt(A) * al;
  let b0, b1, b2, a0, a1, a2;
  if (type === 'low') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'high') { b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { // low shelf
    b0 = A * (A + 1 - (A - 1) * c + s); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - s);
    a0 = A + 1 + (A - 1) * c + s; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - s;
  }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return map(x, v => { const y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; return y; });
}
const tap = (x, i, delay) => { const p = i - delay; if (p < 0) return 0; const n = p | 0, f = p - n; return x[n] * (1 - f) + (x[n + 1] ?? 0) * f; };
const drive = (x, gain) => map(x, v => Math.tanh(v * gain));
/** Pitch up or down without changing length: two read heads sweep a short delay and cross-fade. */
function pitch(x, rate, ratio) {
  if (Math.abs(ratio - 1) < 1e-3) return x;
  const size = rate * 0.05, step = (1 - ratio) / size;
  return map(x, (_, i) => {
    let p = (i * step) % 1; if (p < 0) p += 1;
    const q = (p + 0.5) % 1, g = Math.sin(Math.PI * p) ** 2;
    return tap(x, i, p * size) * g + tap(x, i, q * size) * (1 - g);
  });
}
/** Feedback delay, the tail only. */
function repeats(x, delay, feedback, damp = 0) {
  const d = Math.round(delay), y = new Float32Array(x.length);
  let low = 0;
  for (let i = d; i < x.length; i++) { low = (x[i - d] + feedback * y[i - d]) * (1 - damp) + low * damp; y[i] = low; }
  return y;
}
function hall(x, rate) {
  let sum = new Float32Array(x.length);
  for (const [ms, fb] of [[29.7, 0.84], [37.1, 0.83], [41.1, 0.82], [43.7, 0.81]]) { const c = repeats(x, (ms / 1000) * rate, fb, 0.3); sum = map(sum, (v, i) => v + c[i] / 4); }
  for (const ms of [5, 1.7]) {
    const d = Math.round((ms / 1000) * rate), y = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) y[i] = -0.7 * sum[i] + (i >= d ? sum[i - d] + 0.7 * y[i - d] : 0);
    sum = y;
  }
  return sum;
}

/** One channel through one effect. amount 0..1: how strong. */
export function process(x, rate, voice, amount = 1) {
  const a = Math.min(1, Math.max(0, amount)), low = (s, f, q) => biquad(s, rate, 'low', f, q), high = (s, f, q) => biquad(s, rate, 'high', f, q);
  const mix = wet => map(x, (v, i) => v * (1 - a) + wet[i] * a), add = (wet, gain) => map(x, (v, i) => v + wet[i] * gain * a);
  let out;
  if (voice === 'underwater') {
    const wobble = map(x, (_, i) => tap(x, i, rate * (0.004 + 0.003 * Math.sin((2 * Math.PI * 1.3 * i) / rate))));
    out = mix(map(low(low(wobble, 520, 1.6), 700), v => v * 1.3));
  } else if (voice === 'muffled') out = mix(low(low(x, 650), 650));
  else if (voice === 'echo') out = add(repeats(x, rate * 0.28, 0.45, 0.15), 0.7);
  else if (voice === 'hall') out = add(hall(x, rate), 0.6);
  else if (voice === 'phone') out = mix(map(low(low(high(high(x, 400), 400), 2900), 2900), v => v * 2.6));
  else if (voice === 'megaphone') out = mix(map(drive(low(high(high(x, 600), 600), 3600, 1.2), 5), v => v * 0.6));
  else if (voice === 'deep') out = pitch(x, rate, 0.72 ** a);
  else if (voice === 'chipmunk') out = pitch(x, rate, 1.55 ** a);
  else if (voice === 'robot') { const ring = repeats(x, rate * 0.008, 0.75); out = mix(map(x, (v, i) => (v + ring[i]) * 0.55 * (0.55 + 0.45 * Math.sign(Math.sin((2 * Math.PI * 55 * i) / rate))))); }
  else if (voice === 'bass') out = biquad(x, rate, 'shelf', 160, 0.707, 14 * a);
  else return x;
  // soft ceiling: untouched up to 0.9, rounded off above it
  for (let i = 0; i < out.length; i++) { const v = out[i], m = Math.abs(v); if (m > 0.9) out[i] = Math.sign(v) * (0.9 + 0.1 * Math.tanh((m - 0.9) / 0.1)); }
  return out;
}

export const voiceKey = l => (l.voice && l.voice !== 'none' ? `${l.voice}|${l.voiceAmount ?? 1}` : '');

const cache = new Map(); // asset + effect -> AudioBuffer, newest last
/** The sound a layer should make: the asset's own, or a processed copy of it. */
export function voiced(asset, layer) {
  const key = voiceKey(layer), src = asset.audioBuffer;
  if (!key || !src) return src;
  const id = `${asset.id}|${key}`;
  let out = cache.get(id);
  if (!out) {
    out = new AudioBuffer({ length: src.length, numberOfChannels: src.numberOfChannels, sampleRate: src.sampleRate });
    for (let c = 0; c < src.numberOfChannels; c++) out.copyToChannel(process(src.getChannelData(c), src.sampleRate, layer.voice, layer.voiceAmount ?? 1), c);
    cache.set(id, out);
    if (cache.size > 6) cache.delete(cache.keys().next().value);
  }
  return out;
}

/** 16-bit WAV, so the preview can play a processed track through an ordinary audio element. */
export function wav(buffer) {
  const ch = Math.min(2, buffer.numberOfChannels), n = buffer.length, data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const text = (at, s) => [...s].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); text(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
  data.setUint32(24, buffer.sampleRate, true); data.setUint32(28, buffer.sampleRate * ch * 2, true); data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true); text(36, 'data'); data.setUint32(40, n * ch * 2, true);
  for (let c = 0; c < ch; c++) { const s = buffer.getChannelData(c); for (let i = 0; i < n; i++) data.setInt16(44 + (i * ch + c) * 2, Math.max(-1, Math.min(1, s[i])) * 32767, true); }
  return new Blob([data.buffer], { type: 'audio/wav' });
}
