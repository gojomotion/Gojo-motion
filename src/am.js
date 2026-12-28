// Controls placed where Alight Motion has them: the layer bar (back, name, parent, duplicate, delete, more),
// the + button and its sheet on phones, and where undo and redo live on each screen size. Gojo's own look.
import { project, state, assets, isHidden } from './model.js';
import { h, selected, section, closeSection } from './inspector.js';
import { parentChoices, setParent } from './layers.js';
import { popup, layerMenu } from './menu.js';
import { tr } from './i18n.js';

/** Wide screens get the desktop arrangement, narrow ones the phone arrangement. */
export const wide = matchMedia('(min-width:900px)');
const $ = id => document.getElementById(id);
const press = id => () => $(id).click();
const at = e => { const r = e.currentTarget.getBoundingClientRect(); return [r.left, r.bottom + 4]; };
const nameOf = l => (l.type === 'text' ? l.text : l.type === 'adjust' ? 'FX layer' : l.name);
const TITLES = { transform: 'Move & Transform', effects: 'Effects', blend: 'Blending & Opacity', text: 'Text', fill: 'Color & Fill', shape: 'Shape Options', audio: 'Audio', voice: 'Audio Effects', speed: 'Speed' };

function more(app, l, x, y) {
  const fit = mode => () => app.compose(l, mode), visual = l.type !== 'audio';
  const sized = ['video', 'image', 'shape'].includes(l.type);
  const sizing = (mode, label) => sized && [`${l.fit === mode ? '✓ ' : ''}${tr(label)}`, fit(mode), { 'data-fit': mode }];
  popup([
    sizing('contain', 'Fit to composition'), sizing('cover', 'Fill composition area'), sizing('stretch', 'Stretch to composition area'),
    l.type === 'video' && assets.get(l.assetId)?.audioBuffer && ['Extract audio', () => app.extractAudio(l)],
    l.type === 'video' && ['Freeze frame', press('freeze')],
    assets.get(l.assetId)?.audioBuffer && ['Beat markers', () => app.findBeats(l)],
    visual && ['Move up', () => app.move(l, 1)], visual && ['Move down', () => app.move(l, -1)],
    [isHidden(l) ? 'Show' : 'Hide', () => { app.snapshot(); l.hidden = !l.hidden; app.refresh(); }],
    ['Layers', () => { app.layers = true; state.selected = null; app.refresh(); }],
    ['Layer menu…', () => layerMenu(l, app, x, y)],
  ], x, y);
}

function parentMenu(app, l, x, y) {
  const choices = parentChoices(l);
  if (!choices.length && !l.parent) return app.toast('Add a Null object, then pick it here as the parent.');
  popup([['Parent'], [`${l.parent ? '' : '✓ '}None`, () => { app.snapshot(); setParent(l, null); app.refresh(); }],
    ...choices.map(p => [`${l.parent === p.id ? '✓ ' : ''}${nameOf(p)}`, () => { app.snapshot(); setParent(l, p); app.refresh(); }])], x, y);
}

// desktop: the icon rail down the left edge of the panel while a tool is open
const rail = document.createElement('nav'); rail.id = 'rail'; rail.hidden = true; $('app').append(rail);
const layerbar = $('layerbar'); // kept: redrawing the side panel takes it out of the page for a moment
/** Called after every change. Draws the layer bar in the header (phone) or on top of the side panel (desktop). */
export function drawLayerBar(app) {
  const l = selected(), bar = layerbar, root = $('app'), desktop = wide.matches;
  root.classList.toggle('sel', !!l);
  root.classList.toggle('layers', !l && !!app.layers);
  if (l) app.layers = false;
  $('fab').hidden = desktop || !!l;
  $('projName').textContent = project.name;
  const home = desktop ? $('inspector') : document.querySelector('#app > header');
  if (bar.parentElement !== home) home.prepend(bar);
  const [undo, redo] = [$('undo'), $('redo')];
  if (desktop) { if (undo.parentElement.tagName !== 'HEADER') $('settingsBtn').before(undo, redo); }
  else if (undo.parentElement.tagName === 'HEADER') $('toStart').before(undo, redo);
  bar.hidden = !l;
  const open = l ? section() : null, railed = !!open && desktop;
  rail.hidden = !railed; root.classList.toggle('railed', railed);
  root.classList.toggle('tooling', !!open && !desktop); // phone: only the layer being worked on keeps its track
  if (!l) return bar.replaceChildren();
  const back = h('button', { 'data-bar': 'back', 'aria-label': open ? 'Back to layer menu' : 'Done with this layer', onclick: () => { if (open) closeSection(); else state.selected = null; app.refresh(); } }, desktop && !open ? '✕' : '←');
  rail.replaceChildren(...(railed ? [back,
    h('button', { 'aria-label': 'Presets', title: 'Presets', onclick: e => app.presets(l, ...at(e)) }, '☆'),
    h('button', { 'aria-label': 'More', title: 'More', onclick: e => more(app, l, ...at(e)) }, '⋯')] : []));
  // the desktop panel keeps the layer's name and actions in its header while a tool is open; the phone shows the tool's name
  const titled = open && !desktop;
  bar.replaceChildren(
    ...(railed ? [] : [back]),
    h('b', { translate: titled ? 'yes' : 'no' }, titled ? TITLES[open] : nameOf(l)),
    ...(titled || l.type === 'audio' || l.type === 'adjust' ? [] : [h('button', { 'data-bar': 'parent', class: l.parent ? 'on' : '', 'aria-label': 'Parent', title: 'Parent', onclick: e => parentMenu(app, l, ...at(e)) }, '⛓')]),
    ...(titled ? [] : [
      h('button', { 'data-bar': 'dup', 'aria-label': 'Duplicate layer', title: 'Duplicate', onclick: press('dup') }, '⧉'),
      h('button', { 'data-bar': 'del', 'aria-label': 'Delete layer', title: 'Delete', onclick: press('del') }, '🗑'),
      h('button', { 'data-bar': 'more', 'aria-label': 'More', title: 'More', onclick: e => more(app, l, ...at(e)) }, '⋯')]),
    ...(railed ? [h('button', { 'data-bar': 'close', 'aria-label': 'Done with this layer', title: 'Done with this layer', onclick: () => { closeSection(); state.selected = null; app.refresh(); } }, '✕')] : []));
}

/** The + button's sheet, tabs in Alight Motion's order as far as Gojo Motion has them. */
export function addSheet(app, pasteable, paste) {
  const box = h('dialog', { class: 'sheet' });
  const tile = (glyph, name, run) => h('button', { onclick: () => { box.close(); run(); } }, h('b', {}, glyph), name);
  box.append(h('div', { class: 'tiles' }, tile('◯', 'Shape', press('addShape')), tile('▣', 'Media', press('import')), tile('♪', 'Audio', press('import')), tile('T', 'Text', press('addText')),
    tile('⊕', 'Null object', press('addNull')), tile('✦', 'Effects layer', press('addAdjust')), pasteable && tile('⎘', 'Paste', paste), tile('✕', 'Close', () => {})));
  box.onclose = () => box.remove();
  box.onclick = e => { if (e.target === box) box.close(); };
  document.body.append(box); box.showModal();
}
