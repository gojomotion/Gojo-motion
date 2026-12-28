// Effects tab: every effect is demonstrated live on a Gojo picture, rendered by the real compositor.
import gojo from './assets/gojo.jpg';
import { newLayer } from './model.js';
import { EFFECTS } from './effects.js';
import { LIBRARIES } from './catalog.js';
import { createRenderer } from './renderer.js';
import { h, makeEffect } from './inspector.js';

const W = 135, H = 180;
// the last ten effects picked, newest first
const RECENT = 'gojo-recent-effects';
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT)).filter(k => Object.hasOwn(EFFECTS, k)); } catch { return []; } };
export function remember(type) { try { localStorage.setItem(RECENT, JSON.stringify([type, ...recent().filter(k => k !== type)].slice(0, 10))); } catch { /* private window */ } }
const image = new Image(); image.src = gojo;
let renderer, cards = [], running = false, last = 0;

function card(name, list, onPick) {
  const canvas = h('canvas', { width: W, height: H });
  const layer = newLayer('video', { dur: 1e6, fit: 'cover', effects: list.map(([t, o]) => makeEffect(t, o)) });
  if (list.some(([t]) => t === 'longShadow' || t === 'dropShadow')) layer.props.scale = 55; // a full frame has no room to cast one
  const layers = [layer];
  if (list.some(([t]) => t === 'displace' || t === 'polarDisplace')) layers.unshift(newLayer('video', { dur: 1e6, fit: 'cover' })); // a map needs something behind it
  cards.push({ canvas, demo: { width: 1080, height: 1440, layers } });
  return h('button', { class: 'card', onclick: onPick }, canvas, h('span', {}, name));
}
// Stronger or more frequent settings for the tiny preview only.
const DEMO = { motionBlur: [['oscillate', { magnitude: 160, frequency: 1.5 }], ['motionBlur', { tune: 3 }]], flash: [['flash', { every: 1 }]],
  zoomPulse: [['zoomPulse', { every: 1, amount: 35 }]], blur: [['blur', { strength: 0.6 }]],
  // Shadows need room around the picture and a colour that shows on the dark card.
  longShadow: [['longShadow', { color: '#2f8fff', length: 320 }]], dropShadow: [['dropShadow', { color: '#2f8fff', opacity: 100, distance: 90 }]] };

function loop(now) {
  cards = cards.filter(c => c.canvas.isConnected);
  if (!cards.length) { running = false; return; }
  if (now - last > 66 && image.complete) {
    last = now;
    const T = (now / 1000) % 4;
    renderer ??= createRenderer(document.createElement('canvas'));
    for (const c of cards) {
      const box = c.canvas.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) continue;
      renderer.render(T, W / 1080, () => ({ image, width: image.naturalWidth, height: image.naturalHeight }), c.demo);
      c.canvas.getContext('2d').drawImage(renderer.canvas, 0, 0, W, H);
    }
  }
  requestAnimationFrame(loop);
}

const demo = (type) => DEMO[type] ?? [[type, {}]];
const COVERS = { Shake: 'oscillate', Color: 'invert', 'Mask & Key': 'circleMask', '3D': 'cubeFlip', 'Move/Transform': 'swirl', Distort: 'kaleidoscope', Drawing: 'findEdges', Blur: 'blur', Opacity: 'noiseDissolve' };
const one = type => ({ name: EFFECTS[type].name, list: demo(type), type });
/** A folder is a name plus either effects or more folders. */
const folderOf = (name, keys) => ({ name, items: keys.map(one) });
const tree = () => [...Object.entries(LIBRARIES).map(([name, categories]) => ({ name, folders: categories.map(([c, keys]) => folderOf(c, keys)) }))];
const count = f => (f.items ? f.items.length : f.folders.reduce((n, x) => n + x.items.length, 0));
const cover = f => (EFFECTS[COVERS[f.name]] ? demo(COVERS[f.name]) : f.items ? f.items[0].list : cover(f.folders[0]));

/** The effects window: folders first (libraries hold the source app's categories), search across everything. */
export function openLibrary(dialog, { onPick }) {
  let path = [], query = '';
  const title = h('h2', {}), body = h('div', {});
  const back = h('button', { onclick: () => { path.pop(); draw(); } }, '‹ Back');
  const search = h('input', { type: 'search', placeholder: 'Search effects', 'aria-label': 'Search effects', oninput: e => { query = e.target.value.trim().toLowerCase(); draw(); } });
  const effect = item => card(item.name, item.list, () => { remember(item.type); dialog.close(); onPick([[item.type, {}]]); });
  const open = f => { const el = card(f.name, cover(f), () => { path.push(f); draw(); }); el.classList.add('folder'); el.append(h('small', {}, `${count(f)} inside`)); return el; };
  /** Every effect once, with the folder names it can be searched by. */
  const everything = () => {
    const found = new Map();
    for (const top of tree()) for (const f of top.folders ?? [top]) for (const item of f.items) {
      const key = item.type, entry = found.get(key) ?? { item, words: item.name };
      entry.words += ` ${top.name} ${f.name}`; found.set(key, entry);
    }
    return [...found.values()];
  };
  function draw() {
    cards = cards.filter(c => c.canvas.isConnected && !dialog.contains(c.canvas)); // the old view's demos are going away
    const here = path.at(-1);
    back.hidden = !here || !!query;
    title.textContent = query ? 'Search' : here ? path.map(f => f.name).join(' › ') : 'Effects';
    const items = query ? everything().filter(e => e.words.toLowerCase().includes(query)).map(e => effect(e.item))
      : here?.items ? here.items.map(effect) : (here?.folders ?? tree()).map(open);
    const used = !query && !here ? recent().map(k => effect(one(k))) : [];
    body.replaceChildren(...(!query && !here ? [h('h3', {}, 'Recent'), used.length ? h('div', { class: 'cards recent' }, used) : h('p', { class: 'hint' }, 'Effects you use show up here.'), h('h3', {}, 'All effects')] : []),
      items.length ? h('div', { class: 'cards' }, items) : h('p', { class: 'hint' }, 'No effect matches that.'));
    if (!running) { running = true; requestAnimationFrame(loop); }
  }
  dialog.replaceChildren(h('header', {}, back, title, search, h('button', { 'aria-label': 'Close effects', onclick: () => dialog.close() }, '✕')), body);
  draw();
  dialog.showModal();
}
