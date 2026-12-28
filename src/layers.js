// The layers panel (multi-select, group) and parenting. A group is a null object its members follow.
import { project, state, uid, newLayer, valueAt, isKeyed, isHidden } from './model.js';
import { h } from './inspector.js';

export const childrenOf = l => project.layers.filter(x => x.parent === l.id);
/** Is `l` somewhere below `of` in the parent chain? */
function descends(l, of) {
  for (let seen = 0; l?.parent && seen < 50; seen++) { if (l.parent === of.id) return true; l = project.layers.find(x => x.id === l.parent); }
  return false;
}
/** Where a layer's parents put it at time T: their combined offset, turn and size (keyframes included, effects not). */
export function parentSpace(l, T) {
  const chain = [];
  for (let p = l; p.parent && chain.length < 50;) { p = project.layers.find(x => x.id === p.parent); if (!p || p === l) break; chain.push(p); }
  let space = { x: 0, y: 0, scale: 1, rot: 0 };
  for (const p of chain.reverse()) {
    const t = T - p.start, at = key => valueAt(p.props[key], t), cos = Math.cos(space.rot), sin = Math.sin(space.rot), x = at('x') * space.scale, y = at('y') * space.scale;
    space = { x: space.x + cos * x - sin * y, y: space.y + sin * x + cos * y, scale: space.scale * (at('scale') / 100), rot: space.rot + (at('rotation') * Math.PI) / 180 };
  }
  return space;
}
export const toWorld = (s, x, y) => [s.x + (Math.cos(s.rot) * x - Math.sin(s.rot) * y) * s.scale, s.y + (Math.sin(s.rot) * x + Math.cos(s.rot) * y) * s.scale];
export const toLocal = (s, x, y) => { const dx = x - s.x, dy = y - s.y, k = s.scale || 1; return [(Math.cos(s.rot) * dx + Math.sin(s.rot) * dy) / k, (-Math.sin(s.rot) * dx + Math.cos(s.rot) * dy) / k]; };

/** Changes the parent without making the layer jump (keyframed settings are left as they are). */
export function setParent(l, parent) {
  const T = state.time, pr = l.props, before = parentSpace(l, T);
  const world = toWorld(before, valueAt(pr.x, T - l.start), valueAt(pr.y, T - l.start));
  if (parent) l.parent = parent.id; else delete l.parent;
  const after = parentSpace(l, T), [x, y] = toLocal(after, ...world), round = v => Math.round(v * 100) / 100;
  if (!isKeyed(pr.x) && !isKeyed(pr.y)) { pr.x = round(x); pr.y = round(y); }
  if (!isKeyed(pr.scale)) pr.scale = round((pr.scale * before.scale) / (after.scale || 1));
  if (!isKeyed(pr.rotation)) pr.rotation = round(pr.rotation + ((before.rot - after.rot) * 180) / Math.PI);
}
export const parentChoices = l => project.layers.filter(x => x !== l && x.type !== 'audio' && x.type !== 'adjust' && !descends(x, l));

const span = list => { const start = Math.min(...list.map(l => l.start)); return { start, dur: Math.max(...list.map(l => l.start + l.dur)) - start }; };
export function group(list) {
  const g = newLayer('null', { name: `Group ${project.layers.filter(l => l.group).length + 1}`, group: true, ...span(list) });
  project.layers.splice(Math.max(...list.map(l => project.layers.indexOf(l))) + 1, 0, g);
  for (const l of list) if (!list.some(p => p !== l && descends(l, p))) l.parent = g.id; // keep existing parenting inside the selection
  return g;
}
/** Removes layers; whatever followed them stays where it was. */
export function removeLayers(list) {
  for (const l of list) for (const child of childrenOf(l)) if (!list.includes(child)) setParent(child, null);
  project.layers = project.layers.filter(l => !list.includes(l));
}
/** Copies layers, keeping who follows whom among the copies. A group brings its members. */
export function duplicateLayers(list) {
  const all = new Set(list);
  for (const l of all) if (l.group) childrenOf(l).forEach(c => all.add(c));
  const ids = new Map([...all].map(l => [l.id, uid()]));
  const copies = project.layers.filter(l => all.has(l)).map(l => ({ ...structuredClone(l), id: ids.get(l.id), name: `${l.name} Copy`, ...(ids.has(l.parent) ? { parent: ids.get(l.parent) } : {}) }));
  project.layers.push(...copies);
  return copies;
}

let picked = null; // ids while selecting several, otherwise null
const label = l => (l.type === 'text' ? l.text : l.type === 'adjust' ? 'FX layer' : l.name);
const GLYPH = { video: '▶', image: '▣', audio: '♪', text: 'T', shape: '◯', adjust: '✦', null: '⊕' };
/** The list shown in the side panel when no single layer is open. Front-most layer first. */
export function layersPanel(app, redraw) {
  if (picked) picked = new Set([...picked].filter(id => project.layers.some(l => l.id === id)));
  const chosen = () => project.layers.filter(l => picked?.has(l.id));
  const act = (run, message) => () => { app.pause(); app.snapshot(); run(chosen()); picked = null; app.refresh(); if (message) app.toast(message); };
  const depth = l => { let n = 0; for (let p = l; p?.parent && n < 4; n++) p = project.layers.find(x => x.id === p.parent); return n; };
  const row = l => {
    let timer, held = false;
    const el = h('button', { class: `layerrow${picked?.has(l.id) ? ' on' : ''}${isHidden(l) ? ' off' : ''}`, 'data-layer': l.id, style: `margin-left:${depth(l) * 14}px` },
      h('b', {}, picked ? (picked.has(l.id) ? '☑' : '☐') : GLYPH[l.type] ?? '▪'), h('span', {}, l.group ? `⊟ ${l.name}` : label(l)));
    const toggle = () => { picked.has(l.id) ? picked.delete(l.id) : picked.add(l.id); redraw(); };
    el.onpointerdown = e => { held = false; if (!picked && e.button === 0) timer = setTimeout(() => { held = true; picked = new Set([l.id]); redraw(); }, 450); };
    el.onpointerup = el.onpointerleave = el.onpointercancel = () => clearTimeout(timer);
    el.oncontextmenu = e => { e.preventDefault(); clearTimeout(timer); if (!picked) { picked = new Set([l.id]); redraw(); } };
    el.onclick = e => {
      if (held) return;
      if (picked) return toggle();
      if (e.ctrlKey || e.metaKey || e.shiftKey) { picked = new Set([l.id]); return redraw(); }
      state.selected = l.id; app.refresh();
    };
    return el;
  };
  if (!project.layers.length) return [h('h3', {}, 'Layers'), h('p', {}, 'Nothing here yet. Tap + Add.')];
  return [h('h3', {}, picked ? `${picked.size} selected` : 'Layers'),
    picked ? h('div', { class: 'chips selbar' },
      h('button', { class: 'primary', 'data-sel': 'group', disabled: picked.size < 2 && '', onclick: act(list => (state.selected = group(list).id), 'Grouped. Move, scale or shake the group and its layers follow.') }, 'Group'),
      h('button', { 'data-sel': 'copy', onclick: act(duplicateLayers) }, 'Duplicate'),
      h('button', { 'data-sel': 'delete', onclick: act(removeLayers) }, 'Delete'),
      h('button', { 'data-sel': 'all', onclick: () => { picked = new Set(project.layers.map(l => l.id)); redraw(); } }, 'All'),
      h('button', { 'data-sel': 'done', onclick: () => { picked = null; redraw(); } }, 'Done'))
      : h('p', { class: 'hint' }, 'Tap a layer to edit it. Hold one (or right-click) to select several and group them. Higher rows draw on top.'),
    h('div', { class: 'layerlist' }, [...project.layers].reverse().map(row))];
}
