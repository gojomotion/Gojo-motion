// Pop-up menus, and what the long-press menu on a clip does: duplicate, copy, paste, paste style, presets.
import { upgradeEffect } from './effects.js';
import { project, state, uid } from './model.js';
import { h } from './inspector.js';
import { tr } from './i18n.js';
import { toCode, fromCode } from './share.js';
import { childrenOf } from './layers.js';
import { toggleHidden } from './timeline.js';
import { qrFor } from './qr.js';
import { shareLink, linkedCode } from './site.js';

let close = () => {};
/** items: [label, action] pairs; a falsy entry is skipped, an entry without an action is a heading. */
export function popup(items, x, y) {
  close();
  const menu = h('div', { class: 'menu', role: 'menu' }, items.filter(Boolean).map(([label, action, attrs]) =>
    action ? h('button', { ...attrs, role: 'menuitem', onclick: () => { close(); action(); } }, label) : h('small', {}, label)));
  const outside = e => { if (!menu.contains(e.target)) close(); };
  const key = e => { if (e.key === 'Escape') close(); };
  close = () => { menu.remove(); removeEventListener('pointerdown', outside, true); removeEventListener('keydown', key, true); };
  document.body.append(menu);
  menu.style.left = `${Math.max(6, Math.min(x, innerWidth - menu.offsetWidth - 6))}px`;
  menu.style.top = `${Math.max(6, Math.min(y, innerHeight - menu.offsetHeight - 6))}px`;
  addEventListener('pointerdown', outside, true); addEventListener('keydown', key, true);
}

// The look and motion of a layer, without its media or place on the timeline.
const STYLE = ['props', 'effects', 'blend', 'fit', 'edge', 'volume', 'color', 'font', 'size', 'outline'];
const styleOf = l => structuredClone(Object.fromEntries(STYLE.filter(k => l[k] !== undefined).map(k => [k, l[k]])));
function applyStyle(app, l, style) {
  app.snapshot();
  const next = structuredClone(style);
  for (const key of ['color', 'font', 'size', 'outline']) if (l[key] === undefined && !(key === 'font' && l.type === 'text')) delete next[key];
  next.effects.forEach(f => (upgradeEffect(f).id = uid()));
  Object.assign(l, next); app.refresh();
}

let clipboard = null, effectClipboard = null;
export const hasEffects = () => !!effectClipboard;
export function copyEffects(app, l) { effectClipboard = structuredClone(l.effects); app.toast(`Copied ${effectClipboard.length} effect${effectClipboard.length === 1 ? '' : 's'}.`); app.refresh(); }
export function pasteEffects(app, l) { app.snapshot(); l.effects.push(...structuredClone(effectClipboard).map(f => ({ ...f, id: uid() }))); app.refresh(); }
const PRESETS = 'gojo-motion-presets';
const presets = () => { try { return JSON.parse(localStorage.getItem(PRESETS)) ?? []; } catch { return []; } };
const copy = l => ({ ...structuredClone(l), id: uid(), name: / Copy$/.test(l.name) ? l.name : `${l.name} Copy` });
function insert(app, layer, above) {
  app.snapshot();
  const at = above ? project.layers.indexOf(above) + 1 : project.layers.length;
  project.layers.splice(at, 0, layer); state.selected = layer.id; app.refresh();
}

// The layer clipboard lives for the whole session, so it carries over between projects (media stays loaded).
export const hasLayer = () => !!clipboard;
export function copyLayer(app, l) {
  clipboard = { layer: structuredClone(l), font: project.fonts?.[l.font] }; // an imported font travels with its text
  app.toast('Layer copied. Paste it here or in another project.');
}
/** Pastes at the playhead, above `above` or on top. Works in an empty project. */
export function pasteLayer(app, above) {
  if (!clipboard) return;
  const layer = { ...copy(clipboard.layer), start: state.time };
  if (!project.layers.some(x => x.id === layer.parent)) delete layer.parent; // its parent stayed behind
  insert(app, layer, above);
  if (clipboard.font && !project.fonts[layer.font]) { project.fonts = { ...project.fonts, [layer.font]: clipboard.font }; app.refresh(); }
}

/** A box holding a code to copy out, or waiting for one to be pasted in. */
function codeBox(title, value, action, run) {
  const area = h('textarea', { rows: 5, 'aria-label': title, ...(value ? { readonly: '' } : { placeholder: 'GOJO1:…' }) }, value);
  const box = h('dialog', { class: 'codebox' }, h('h3', {}, title), area, h('div', { class: 'chips' },
    h('button', { class: 'primary', onclick: () => run(area, box) }, action), h('button', { onclick: () => box.close() }, 'Close')));
  box.onclose = () => box.remove();
  box.onkeydown = e => e.stopPropagation(); // typing here must not trigger timeline shortcuts
  document.body.append(box); box.showModal(); area.select();
  return box;
}
const copyText = async (app, text, done) => {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = h('textarea', {}, text); document.querySelector('.codebox').append(t); t.select(); document.execCommand('copy'); t.remove(); }
  app.toast(done);
};
const shareCode = async (app, l) => {
  const code = await toCode(styleOf(l));
  const box = codeBox('Share code (effects, keyframes, blending)', code, 'Copy code', () => copyText(app, code, 'Code copied.'));
  box.querySelector('.chips').prepend(h('button', { onclick: () => copyText(app, shareLink(code), 'Link copied.') }, 'Copy link'));
  box.append(qrFor(shareLink(code), 'QR code of the share link'));
};
const useCode = (app, l) => {
  const box = codeBox('Paste a share code or link', '', 'Apply to this layer', async (area, box) => {
  try { const style = await fromCode(area.value); box.close(); applyStyle(app, l, style); app.toast('Code applied.'); }
  catch (e) { app.toast(e.message); }
  });
  box.querySelector('textarea').value = linkedCode(); // opened from a share link
};

function moveTo(app, l, time) {
  app.pause(); app.snapshot();
  const by = time - l.start;
  for (const x of [l, ...(l.group ? childrenOf(l) : [])]) x.start = Math.max(0, x.start + by);
  app.refresh();
}
export function presetMenu(l, app, x, y) {
  popup([['Presets'], ['Save preset', () => savePreset(app, l)], ...presets().map(p => [p.name, () => applyStyle(app, l, p.style)])], x, y);
}
function savePreset(app, l) {
  const name = prompt(tr('Name this preset'), `Preset ${presets().length + 1}`)?.trim();
  if (!name) return;
  try { localStorage.setItem(PRESETS, JSON.stringify([...presets().filter(p => p.name !== name), { name, style: styleOf(l) }])); app.toast(`Preset "${name}" saved.`); }
  catch { app.toast('Could not save the preset on this device.'); }
}
export function layerMenu(l, app, x, y) {
  popup([
    [l.name],
    [l.hidden ? 'Show layer' : 'Hide layer', () => toggleHidden(app, l)],
    ['Move to playhead', () => moveTo(app, l, state.time)],
    ['Duplicate layer', () => insert(app, copy(l), l)],
    ['Copy layer', () => copyLayer(app, l)],
    clipboard && ['Paste layer at playhead', () => pasteLayer(app, l)],
    clipboard && ['Paste style', () => { applyStyle(app, l, styleOf(clipboard.layer)); app.toast('Style pasted.'); }],
    l.effects.length && ['Copy effects', () => copyEffects(app, l)],
    effectClipboard && ['Paste effects', () => pasteEffects(app, l)],
    ['Save preset', () => {
      const name = prompt(tr('Name this preset'), `Preset ${presets().length + 1}`)?.trim();
      if (!name) return;
      try { localStorage.setItem(PRESETS, JSON.stringify([...presets().filter(p => p.name !== name), { name, style: styleOf(l) }])); app.toast(`Preset "${name}" saved.`); }
      catch { app.toast('Could not save the preset on this device.'); }
    }],
    presets().length && ['Apply preset…', () => popup([['Presets'], ...presets().map(p => [p.name, () => applyStyle(app, l, p.style)])], x, y)],
    ['Share code…', () => shareCode(app, l)],
    ['Paste share code…', () => useCode(app, l)],
    ['Delete layer', () => document.getElementById('del').click()],
  ], x, y);
}
