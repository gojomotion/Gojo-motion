// The picture strip on a video or image clip: frames of the source, grabbed once per file.
import { assets, speedOf } from './model.js';

const cache = new Map(); // asset id -> { frames: canvas[], step }
const SIZE = 72, MAX = 24;
const tile = (source, w, h) => {
  const c = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), k = Math.max(SIZE / w, SIZE / h);
  c.getContext('2d').drawImage(source, (SIZE - w * k) / 2, (SIZE - h * k) / 2, w * k, h * k);
  return c;
};

async function grab(a, entry, done) {
  if (a.kind === 'image') { entry.frames[0] = tile(a.image, a.width, a.height); return done(); }
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  const next = name => new Promise((res, rej) => { video.addEventListener(name, res, { once: true }); video.addEventListener('error', rej, { once: true }); });
  const loaded = next('loadeddata'); video.src = a.url; video.load(); await loaded;
  const count = Math.min(MAX, Math.max(1, Math.ceil(a.duration * 2)));
  entry.step = a.duration / count;
  for (let i = 0; i < count; i++) {
    const seeked = next('seeked'); video.currentTime = (i + 0.3) * entry.step; await seeked;
    entry.frames[i] = tile(video, video.videoWidth, video.videoHeight);
    if (i === 0 || i === count - 1 || i % 6 === 5) done();
  }
  video.removeAttribute('src'); video.load();
}

/** A canvas filled with the clip's pictures, or null until the first one is ready (`done` asks for a redraw). */
export function filmstrip(layer, width, height, zoom, done) {
  const a = assets.get(layer.assetId);
  if (!a || (a.kind !== 'video' && a.kind !== 'image')) return null;
  let entry = cache.get(a.id);
  if (!entry || entry.url !== a.url) {
    cache.set(a.id, (entry = { url: a.url, frames: [], step: 1 }));
    grab(a, entry, done).catch(() => {});
  }
  if (!entry.frames.length) return null;
  const c = Object.assign(document.createElement('canvas'), { className: 'film', width: Math.min(8000, Math.max(1, Math.round(width * 2))), height: height * 2 });
  // a very long clip is drawn narrower and stretched back by CSS, so each picture keeps its shape
  const k = Math.min(1, c.width / (width * 2)), g = c.getContext('2d'), side = height * 2;
  for (let x = 0; x < c.width; x += side * k) {
    const at = a.kind === 'image' ? 0 : layer.inPoint + (x / k / 2 / zoom) * speedOf(layer);
    const frame = entry.frames[Math.min(entry.frames.length - 1, Math.max(0, Math.floor(at / entry.step)))] ?? entry.frames.findLast(Boolean);
    if (frame) g.drawImage(frame, x, 0, side * k, side);
  }
  return c;
}
