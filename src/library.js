// Effects tab: every effect and preset is demonstrated live on a Gojo picture, rendered by the real compositor.
import gojo from './assets/gojo.jpg';
import { newLayer } from './model.js';
import { EFFECTS, PRESETS } from './effects.js';
import { createRenderer } from './renderer.js';
import { h, makeEffect } from './inspector.js';

const W = 135, H = 180;
const image = new Image(); image.src = gojo;
let renderer, cards = [], running = false, last = 0;

function card(name, list, onPick) {
  const canvas = h('canvas', { width: W, height: H });
  const layer = newLayer('video', { dur: 1e6, effects: list.map(([t, o]) => makeEffect(t, o)) });
  if (list.some(([t]) => t === 'longShadow' || t === 'dropShadow')) layer.props.scale = 55; // a full frame has no room to cast one
  cards.push({ canvas, demo: { width: 1080, height: 1440, layers: [layer] } });
  return h('button', { class: 'card', onclick: onPick }, canvas, h('span', {}, name));
}
// Stronger or more frequent settings for the tiny preview only.
const DEMO = { motionBlur: [['oscillate', { magnitude: 160, frequency: 1.5 }], ['motionBlur', { shutter: 300 }]], flash: [['flash', { every: 1 }]],
  zoomPulse: [['zoomPulse', { every: 1, amount: 35 }]], blur: [['blur', { radius: 24 }]],
  // Shadows need room around the picture and a colour that shows on the dark card.
  longShadow: [['longShadow', { color: '#5b8cff', length: 320 }]], dropShadow: [['dropShadow', { color: '#5b8cff', opacity: 100, distance: 90 }]] };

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
const COVERS = { 'Color & Light': 'invert', 'Matte & Mask': 'circleMask', Transitions: 'radialWipe', '3D': 'cubeFlip', Motion: 'swirl' };
const cover = folder => (EFFECTS[COVERS[folder]] ? demo(COVERS[folder]) : contents(folder)[0].list);
const ORDER = ['Presets', 'Shake', 'Motion', 'Transitions', '3D', 'Distortion', 'Color & Light', 'Drawing & Edge', 'Blur', 'Matte & Mask'];
const contents = folder => (folder === 'Presets' ? Object.entries(PRESETS).map(([name, list]) => ({ name, list, folder }))
  : Object.entries(EFFECTS).filter(([, e]) => e.group === folder).map(([type, e]) => ({ name: e.name, list: demo(type), type, folder })));

/** The effects window: category folders first, a folder's effects after opening it, search across everything. */
export function openLibrary(dialog, { onPick }) {
  let folder = null, query = '';
  const title = h('h2', {}), body = h('div', {});
  const back = h('button', { onclick: () => { folder = null; draw(); } }, '‹ Back');
  const search = h('input', { type: 'search', placeholder: 'Search effects', 'aria-label': 'Search effects', oninput: e => { query = e.target.value.trim().toLowerCase(); draw(); } });
  const effect = item => card(item.name, item.list, () => { dialog.close(); onPick(item.type ? [[item.type, {}]] : item.list); });
  function draw() {
    cards = cards.filter(c => c.canvas.isConnected && !dialog.contains(c.canvas)); // the old view's demos are going away
    back.hidden = !folder || !!query;
    title.textContent = query ? 'Search' : folder ?? 'Effects';
    let items;
    if (query) items = ORDER.flatMap(contents).filter(i => `${i.name} ${i.folder}`.toLowerCase().includes(query)).map(effect);
    else if (folder) items = contents(folder).map(effect);
    else items = ORDER.filter(f => contents(f).length).map(f => { const el = card(f, cover(f), () => { folder = f; draw(); }); el.classList.add('folder'); el.append(h('small', {}, `${contents(f).length} inside`)); return el; });
    body.replaceChildren(items.length ? h('div', { class: 'cards' }, items) : h('p', { class: 'hint' }, 'No effect matches that.'));
    if (!running) { running = true; requestAnimationFrame(loop); }
  }
  dialog.replaceChildren(h('header', {}, back, title, search, h('button', { 'aria-label': 'Close effects', onclick: () => dialog.close() }, '✕')), body);
  draw();
  dialog.showModal();
}
