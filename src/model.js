// Project data model and keyframes. Pure data, no DOM.
/** How fast a video or audio clip plays its file. inPoint counts file seconds; start and dur count timeline seconds. */
export const speedOf = l => l.speed || 1;
export const uid = () => Math.random().toString(36).slice(2, 9);
export const project = { name: 'New project', width: 1080, height: 1080, bpm: 120, beatOffset: 0, markers: [], fonts: {}, background: '#000000', layers: [] }; // layers[0] is the bottom layer
export const assets = new Map(); // id -> {id, kind, file, url, duration, width, height, image?, audioBuffer?}
export const state = { time: 0, playing: false, selected: null, zoom: 60 };

export const EASES = {
  linear: t => t,
  'ease in': t => t * t * t,
  'ease out': t => 1 - (1 - t) ** 3,
  smooth: t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  bounce: t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; },
  overshoot: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  hold: () => 0,
};
/** Presets that are plain cubic beziers [x1, y1, x2, y2]; dragging a handle in the graph makes a custom one. */
export const BEZIERS = { linear: [0.25, 0.25, 0.75, 0.75], 'ease in': [0.32, 0, 0.67, 0], 'ease out': [0.33, 1, 0.68, 1], smooth: [0.65, 0, 0.35, 1], overshoot: [0.34, 1.56, 0.64, 1] };
function bezier([x1, y1, x2, y2]) {
  const axis = (a, b, u) => 3 * (1 - u) * (1 - u) * u * a + 3 * (1 - u) * u * u * b + u * u * u;
  return t => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (axis(x1, x2, m) < t) lo = m; else hi = m; } return axis(y1, y2, (lo + hi) / 2); };
}
/** The ready-made curves, matched to the handle positions on Alight Motion's four preset buttons (from a screen recording). */
export const CURVES = { linear: [0.25, 0.25, 0.75, 0.75], 'ease in': [0.42, 0, 1, 1], 'ease out': [0, 0, 0.58, 1], 'ease in-out': [0.42, 0, 0.58, 1], 'cubic in': [0.4, 0, 1, 1], 'cubic out': [0, 0, 0.6, 1] };
export const curveName = e => Object.keys(CURVES).find(n => String(CURVES[n]) === String(e));
/** Names shown for presets; the stored names stay the same so old projects still open. */
export const EASE_NAMES = { 'ease in': 'cubic in', 'ease out': 'cubic out', smooth: 'cubic in-out' };
/** A key's ease is a preset name or a custom [x1, y1, x2, y2]. */
export const easeFn = e => (Array.isArray(e) ? bezier(e) : bounceOf(e) ? bounce(bounceOf(e)) : EASES[e] ?? EASES.linear);
/** A shaped bounce is stored as 'bounce:count:height'; plain 'bounce' is three bounces, each a quarter as high as the last. */
export function bounceOf(e) {
  if (e === 'bounce') return { count: 3, height: 0.25 };
  const [name, count, height] = String(e).split(':');
  return name === 'bounce' ? { count: +count, height: +height } : null;
}
/** Falls to the target, then rebounds `count` times; every rebound keeps `height` of the one before. */
function bounce({ count, height }) {
  const hops = Array.from({ length: count }, (_, i) => ({ high: height ** (i + 1), long: 2 * Math.sqrt(height ** (i + 1)) }));
  const total = 1 + hops.reduce((s, h) => s + h.long, 0);
  return t => {
    let at = t * total;
    if (at < 1) return at * at;
    at -= 1;
    for (const h of hops) {
      if (at < h.long) { const u = at / h.long; return 1 - h.high * 4 * u * (1 - u); }
      at -= h.long;
    }
    return 1;
  };
}
const KEY_EPS = 1 / 60;
export const isKeyed = p => typeof p === 'object' && p !== null;

/** Value of a number-or-keyframed property at layer-local time t. The ease on a key shapes the move to the next key. */
export function valueAt(p, t) {
  if (!isKeyed(p)) return p;
  const k = p.keys;
  if (t <= k[0].t) return k[0].v;
  if (t >= k[k.length - 1].t) return k[k.length - 1].v;
  let i = 0;
  while (k[i + 1].t < t) i++;
  const a = k[i], b = k[i + 1];
  return a.v + (b.v - a.v) * easeFn(a.ease)((t - a.t) / (b.t - a.t));
}
export const keyIndex = (p, t) => (isKeyed(p) ? p.keys.findIndex(k => Math.abs(k.t - t) < KEY_EPS) : -1);
export function setValue(obj, key, t, v) {
  const p = obj[key];
  if (!isKeyed(p)) { obj[key] = v; return; }
  const i = keyIndex(p, t);
  if (i >= 0) p.keys[i].v = v;
  else { p.keys.push({ t, v, ease: 'linear' }); p.keys.sort((a, b) => a.t - b.t); }
}
export function toggleKey(obj, key, t) {
  const p = obj[key], i = keyIndex(p, t);
  if (i >= 0) { const v = p.keys[i].v; p.keys.splice(i, 1); if (!p.keys.length) obj[key] = v; return; }
  const v = valueAt(p, t);
  if (!isKeyed(p)) obj[key] = { keys: [{ t, v, ease: 'linear' }] };
  else setValue(obj, key, t, v);
}

// `tab` is the tool in the Transform panel that owns the property. Pivot and opacity have no tab of their own.
export const BLENDS = ['Normal', 'Multiply', 'Screen', 'Overlay', 'Add', 'Darken', 'Lighten', 'Difference', 'Soft Light', 'Mask', 'Exclude'];
export const TRANSFORM = [
  { key: 'x', name: 'Position X', def: 0, tab: 'move' },
  { key: 'y', name: 'Position Y', def: 0, tab: 'move' },
  { key: 'z', name: 'Position Z', def: 0, tab: 'move' },
  { key: 'rotationX', name: 'Rotation X', def: 0, tab: 'rotate' },
  { key: 'rotationY', name: 'Rotation Y', def: 0, tab: 'rotate' },
  { key: 'rotation', name: 'Rotation', def: 0, tab: 'rotate' },
  { key: 'scale', name: 'Scale %', def: 100, tab: 'size' },
  { key: 'wide', name: 'Width %', def: 100, tab: 'size' },
  { key: 'tall', name: 'Height %', def: 100, tab: 'size' },
  { key: 'skewX', name: 'Skew X', def: 0, tab: 'skew' },
  { key: 'skewY', name: 'Skew Y', def: 0, tab: 'skew' },
  { key: 'pivotX', name: 'Pivot X', def: 0 },
  { key: 'pivotY', name: 'Pivot Y', def: 0 },
  { key: 'opacity', name: 'Opacity %', min: 0, max: 100, step: 1, def: 100 },
];
/** Fills in properties that older saved projects do not have. */
export function complete(doc) {
  for (const l of doc.layers) for (const d of TRANSFORM) l.props[d.key] ??= d.def;
  return doc;
}
export function newLayer(type, extra = {}) {
  return { id: uid(), type, name: type, start: 0, dur: 3, inPoint: 0, volume: 1, hidden: false, fit: 'natural',   // own size; Fit / Fill / Stretch are chosen by the user
    edge: type === 'video' || type === 'adjust' ? 'mirror' : 'none',
    props: Object.fromEntries(TRANSFORM.map(p => [p.key, p.def])), effects: [], ...extra };
}
export const projectEnd = () => Math.max(0, ...project.layers.map(l => l.start + l.dur));
/** Off with the eye, itself or as part of a hidden group. A hidden layer keeps its place, effects and keyframes. */
export function isHidden(l) {
  for (let n = 0; l && n < 8; n++) {
    if (l.hidden) return true;
    const id = l.parent;
    l = project.layers.find(p => p.id === id && p.group);
  }
  return false;
}
export const activeAt = (l, T) => !isHidden(l) && T >= l.start - 1e-6 && T < l.start + l.dur - 1e-6;
