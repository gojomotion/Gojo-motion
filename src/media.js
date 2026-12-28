// Importing files and turning layers into drawable sources.
import { assets, uid, project } from './model.js';

export const audioCtx = () => (audioCtx.ctx ??= new AudioContext());
const once = (el, ev) => new Promise((res, rej) => { el.addEventListener(ev, res, { once: true }); el.addEventListener('error', () => rej(new Error('This browser cannot open that file.')), { once: true }); });

export async function importFile(file, id = uid()) {
  const kind = file.type.startsWith('image') ? 'image' : file.type.startsWith('audio') || /\.(mp3|m4a|wav|aac|ogg)$/i.test(file.name) ? 'audio' : 'video';
  const a = { id, kind, file, name: file.name, url: URL.createObjectURL(file), duration: 5, width: 0, height: 0 };
  if (kind === 'image') {
    const img = new Image(); img.src = a.url; await img.decode();
    a.image = img; a.width = img.naturalWidth; a.height = img.naturalHeight;
  } else {
    const el = document.createElement(kind); el.preload = 'auto'; el.playsInline = true; el.src = a.url;
    const ready = once(el, 'loadedmetadata'); el.load(); await ready;
    a.duration = el.duration; a.width = el.videoWidth || 0; a.height = el.videoHeight || 0;
    try { a.audioBuffer = await audioCtx().decodeAudioData(await file.arrayBuffer()); } catch { a.audioBuffer = null; }
  }
  assets.set(a.id, a);
  return a;
}

// One media element per layer, so the same clip can overlap itself.
const elements = new Map();
export function elementFor(layer, onFrame) {
  let el = elements.get(layer.id);
  if (!el) {
    const a = assets.get(layer.assetId);
    el = document.createElement(a.kind); el.preload = 'auto'; el.playsInline = true; el.setAttribute('playsinline', ''); el.src = a.url;
    for (const ev of ['loadeddata', 'seeked']) el.addEventListener(ev, onFrame);
    elements.set(layer.id, el); el.load();
  }
  return el;
}

export const SYSTEM_FONTS = ['Impact', 'Arial Black', 'Georgia', 'Times New Roman', 'Courier New', 'Trebuchet MS', 'Verdana', 'Comic Sans MS'];
const faces = new Map(); // imported font name -> 'loading' | 'ready'
let fontsChanged = () => {};
export const onFontReady = fn => (fontsChanged = fn);
/** Imported fonts travel inside the project (project.fonts: name -> data URL); register each once. */
function useFont(name) {
  const data = project.fonts?.[name];
  if (!data || faces.has(name)) return faces.get(name);
  faces.set(name, 'loading');
  new FontFace(name, `url(${data})`).load().then(face => { document.fonts.add(face); faces.set(name, 'ready'); fontsChanged(); }, () => faces.set(name, 'failed'));
  return 'loading';
}

const texts = new Map();
export function textSource(layer) {
  const key = [layer.text, layer.color, layer.size, layer.font, useFont(layer.font)].join('|');
  let t = texts.get(layer.id);
  if (t?.key === key) return t.src;
  const c = document.createElement('canvas'), g = c.getContext('2d'), size = layer.size;
  const font = `900 ${size}px ${layer.font ? `"${layer.font}", ` : ''}system-ui, -apple-system, "Segoe UI", sans-serif`, lines = (layer.text || ' ').split('\n');
  g.font = font;
  c.width = Math.ceil(Math.max(...lines.map(l => g.measureText(l).width)) + size); c.height = Math.ceil(lines.length * size * 1.15 + size * 0.5);
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = layer.color; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = size / 10;
  lines.forEach((l, i) => { const y = size * 0.25 + size * 1.15 * (i + 0.5); g.strokeText(l, c.width / 2, y); g.fillText(l, c.width / 2, y); });
  const src = { image: c, width: c.width, height: c.height };
  texts.set(layer.id, { key, src });
  return src;
}

/** Project size from the first clip, capped at 1080p. */
export function sizeFrom(a) {
  const k = Math.min(1, 1920 / Math.max(a.width, a.height), 1080 / Math.min(a.width, a.height));
  project.width = Math.round((a.width * k) / 2) * 2; project.height = Math.round((a.height * k) / 2) * 2;
}
