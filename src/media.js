// Importing files and turning layers into drawable sources.
import { assets, uid, project } from './model.js';
import { voiced, voiceKey, wav } from './audiofx.js';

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

// A layer with a sound effect plays a processed copy of its sound next to its (then silent) picture element.
const voices = new Map(); // layer id -> {key, el}
export function voiceFor(layer) {
  const a = assets.get(layer.assetId), key = a?.audioBuffer ? voiceKey(layer) : '';
  let v = voices.get(layer.id);
  if (v && v.key !== `${a?.id}|${key}`) { v.el.pause(); URL.revokeObjectURL(v.el.src); voices.delete(layer.id); v = null; }
  if (!v && key) {
    const el = new Audio(URL.createObjectURL(wav(voiced(a, layer)))); el.preload = 'auto'; el.load();
    voices.set(layer.id, (v = { key: `${a.id}|${key}`, el }));
  }
  return v?.el ?? null;
}
/** Silence the processed copies of layers that are gone. */
export function hushVoices(keep) { for (const [id, v] of voices) if (!keep.has(id)) { v.el.pause(); URL.revokeObjectURL(v.el.src); voices.delete(id); } }

// A picture as the project background: it travels inside the project (a data URL), like imported fonts.
const backdrops = new Map(); // data URL -> Image
export function backdropImage(doc) {
  const url = doc.background === 'image' && doc.backgroundImage;
  if (!url) return null;
  let img = backdrops.get(url);
  if (!img) { img = new Image(); img.onload = () => fontsChanged(); img.src = url; backdrops.set(url, img); }
  return img.complete && img.naturalWidth ? img : null;
}
export const backdropReady = async doc => { if (doc.background === 'image' && doc.backgroundImage) { backdropImage(doc); await backdrops.get(doc.backgroundImage).decode().catch(() => {}); } };
/** A chosen picture, no larger than 4K, ready to store. */
export async function packImage(file) {
  const bitmap = await createImageBitmap(file), k = Math.min(1, 3840 / Math.max(bitmap.width, bitmap.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) });
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.95);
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
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = layer.color;
  lines.forEach((l, i) => { const y = size * 0.25 + size * 1.15 * (i + 0.5); g.fillText(l, c.width / 2, y); });
  const src = { image: c, width: c.width, height: c.height };
  texts.set(layer.id, { key, src });
  return src;
}
