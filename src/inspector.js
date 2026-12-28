// Right-hand (desktop) / bottom (phone) panel for the selected layer.
import { VOICES } from './audiofx.js';
import { project, assets, state, TRANSFORM, BLENDS, uid, valueAt, keyIndex, isKeyed, setValue, toggleKey, CURVES, curveName, bounceOf, speedOf } from './model.js';
import { EFFECTS } from './effects.js';
import { openLibrary, remember } from './library.js';
import { easeGraph, curveTools } from './graph.js';
import { SHAPES } from './shapes.js';
import { SYSTEM_FONTS } from './media.js';
import { transformPanel, showGraph, currentTab } from './transform.js';
import { layersPanel, parentChoices, setParent, childrenOf } from './layers.js';

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k.startsWith('on')) el[k] = v; else if (v !== false && v != null) el.setAttribute(k, v);
  el.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
  return el;
}
/** Speed for video and audio, applied while the slider moves. The same footage in less or more time; keyframes stretch with it. */
function speedControl(app, l) {
  let dragging = false;
  const value = h('b', { class: 'speedvalue' }), num = h('input', { type: 'number', min: 0.25, max: 4, step: 0.05, 'aria-label': 'Speed value' });
  const range = h('input', { type: 'range', class: 'ruler', min: 0.25, max: 4, step: 0.05, value: speedOf(l), 'aria-label': 'Speed' });
  const chips = [0.25, 0.5, 1, 1.5, 2, 4].map(v => h('button', { 'data-speed': v, onclick: () => { app.pause(); app.snapshot(); set(v); app.refresh(); } }, `${v}x`));
  const show = () => {
    value.textContent = `${speedOf(l).toFixed(2)}x`; if (document.activeElement !== num) num.value = speedOf(l);
    chips.forEach(c => c.classList.toggle('on', +c.dataset.speed === speedOf(l)));
  };
  const set = v => {
    const next = Math.min(4, Math.max(0.25, v)), k = speedOf(l) / next;
    if (!Number.isFinite(k) || k === 1) return;
    const stretch = o => { for (const p of Object.values(o ?? {})) if (p?.keys) p.keys.forEach(key => (key.t *= k)); };
    stretch(l.props); stretch({ volume: l.volume }); l.effects.forEach(f => stretch(f.params));
    l.dur *= k; l.speed = next;
  };
  // one undo step per drag; playback keeps going and follows the slider
  range.oninput = () => { if (!dragging) { dragging = true; app.snapshot(); } set(+range.value); app.retime(); show(); };
  range.onchange = () => { dragging = false; app.refresh(); };
  num.onchange = () => { app.snapshot(); set(+num.value); app.refresh(); };
  show();
  return h('div', { class: 'speed' }, value, range, num, h('div', { class: 'chips' }, chips));
}
export const selected = () => project.layers.find(l => l.id === state.selected);
const localTime = l => Math.min(l.dur, Math.max(0, state.time - l.start));
export function makeEffect(type, over = {}) {
  const start = p => (p.anim ? { keys: [{ t: 0, v: p.anim[0], ease: [0, 0, 0.58, 1] }, { t: p.anim[2], v: p.anim[1], ease: 'linear' }] } : p.def);
  return { id: uid(), type, on: true, params: { ...Object.fromEntries(EFFECTS[type].params.map(p => [p.key, start(p)])), ...over } };
}

let syncers = [];
let openTool = () => {};
/** Opens one tool of the selected layer, with its easing graph showing (used by the keyframe rows). */
export function openGraph(app, tab) {
  if (tab) { showGraph(tab); openTool('transform'); } else openTool('effects');
  app.refresh();
}
let section = null, sectionLayer = null; // which tool of the selected layer is open
let focusFx = null; // the effect last touched: its keyframes are the ones on the clip
/** What the timeline should show keyframes for; null when no tool is open. */
export const keyContext = l => (section && l.id === sectionLayer ? { section, tab: currentTab(), fx: l.effects.some(f => f.id === focusFx) ? focusFx : null } : null);
/** Update keyframed values while the playhead moves, without rebuilding the panel. */
export const syncInspector = () => syncers.forEach(f => f());

/** Order of the layer tools, as Alight Motion lays them out. */
const AM_ORDER = ['fill', 'blend', 'transform', 'shape', 'text', 'effects', 'audio', 'voice'];
export { getSection as section };
const getSection = () => section;
export const closeSection = () => { section = null; };
export function drawInspector(root, app) {
  const l = selected(), scroll = root.scrollTop;
  syncers = [];
  root.replaceChildren();
  if (!l) { root.append(...layersPanel(app, () => drawInspector(root, app))); return; }

  const prop = (obj, def) => {
    const range = h('input', { type: 'range', min: def.min, max: def.max, step: def.step, 'aria-label': def.name });
    const num = h('input', { type: 'number', step: def.step, 'aria-label': def.name });
    const key = h('button', { title: 'Keyframe at playhead' }, '◇');
    const ease = h('select', { 'aria-label': `${def.name} easing`, title: 'Easing from this keyframe to the next' }, [...Object.keys(CURVES), 'bounce', 'hold', 'custom'].map(e => h('option', { value: e }, e)));
    // The graph edits the stretch between two keyframes that the playhead is in (or nearest to).
    const segment = () => { const keys = obj[def.key].keys, t = localTime(l); let i = 0; while (i < keys.length - 2 && keys[i + 1].t <= t + 0.008) i++; return i; };
    const current = () => obj[def.key].keys[segment()];
    const title = h('div', { class: 'easetitle' });
    const graph = easeGraph({ begin: () => app.snapshot(), get: () => current().ease, set: v => { current().ease = v; ease.value = bounceOf(v) ? 'bounce' : curveName(v) ?? 'custom'; app.redraw(); } });
    const tools = curveTools({ ease: () => current().ease, apply: e => { current().ease = e; app.redraw(); sync(); }, begin: () => app.snapshot(), toast: app.toast });
    
    const flat = h('p', { class: 'warn' }, 'Every keyframe has the same value, so nothing moves yet. Move onto one and change it.');
    const easeRow = h('div', { class: 'ease' }, title, flat, h('div', { class: 'prop' }, h('span', {}, '↳ easing'), ease), graph.el, tools.el);
    const hint = h('p', { class: 'hint' }, 'One keyframe set. Move the playhead and change the value to get an easing graph.');
    const stretches = h('div', { class: 'stretches' });
    easeRow.insertBefore(stretches, graph.el);
    const sync = () => {
      const t = localTime(l), v = valueAt(obj[def.key], t), i = keyIndex(obj[def.key], t);
      if (document.activeElement !== num) num.value = def.digits ? v.toFixed(def.digits) : Math.round(v * 100) / 100;
      if (document.activeElement !== range) range.value = v;
      key.textContent = i >= 0 ? '◆' : '◇'; key.classList.toggle('on', isKeyed(obj[def.key]));
      const keys = isKeyed(obj[def.key]) ? obj[def.key].keys : [], show = keys.length > 1;
      easeRow.style.display = show ? '' : 'none'; hint.style.display = keys.length === 1 ? '' : 'none';
      if (show) {
        const n = segment(), e = keys[n].ease;
        title.textContent = `Easing graph: ${def.name}, ${keys[n].t.toFixed(2)}s to ${keys[n + 1].t.toFixed(2)}s`;
        if (stretches.childElementCount !== (keys.length > 2 ? keys.length - 1 : 0)) stretches.replaceChildren(...(keys.length > 2 ? keys.slice(0, -1).map((k, i) => h('button', { onclick: () => { app.pause(); app.seek(l.start + obj[def.key].keys[i].t); sync(); } }, `${i + 1}→${i + 2}`)) : []));
        [...stretches.children].forEach((b, i) => b.classList.toggle('on', i === n));
        ease.value = bounceOf(e) ? 'bounce' : (Array.isArray(e) ? curveName(e) : ['linear', 'hold'].includes(e) && e) || 'custom'; graph.draw(); tools.refresh();
        flat.style.display = keys.every(k => k.v === keys[0].v) ? '' : 'none';
      }
    };
    const write = v => { if (!Number.isFinite(v)) return; setValue(obj, def.key, localTime(l), v); sync(); app.redraw(); };
    range.onpointerdown = () => app.snapshot();
    range.oninput = () => { num.value = def.digits ? (+range.value).toFixed(def.digits) : range.value; write(+range.value); };
    range.onchange = () => app.refresh();
    num.onfocus = () => app.snapshot();
    num.oninput = () => { if (num.value !== '' && num.value !== '-') write(+num.value); };
    num.onchange = () => { write(+num.value); app.refresh(); };
    key.onclick = () => {
      const first = !isKeyed(obj[def.key]);
      app.snapshot(); toggleKey(obj, def.key, localTime(l)); app.refresh();
      if (first) app.toast('Keyframe added. Now move the playhead and change the value.');
    };
    ease.onchange = () => { if (ease.value === 'custom') return; app.snapshot(); current().ease = ['linear', 'bounce', 'hold'].includes(ease.value) ? ease.value : [...CURVES[ease.value]]; sync(); app.redraw(); };
    syncers.push(sync); sync();
    const jump = dir => { // previous / next keyframe
      const times = (obj[def.key].keys ?? []).map(k => k.t), t = localTime(l);
      const to = dir < 0 ? times.filter(k => k < t - 0.02).pop() : times.find(k => k > t + 0.02);
      if (to !== undefined) { app.seek(l.start + to); sync(); }
    };
    const nav = h('div', { class: 'keynav' }, h('button', { onclick: () => jump(-1) }, '‹ key'), h('button', { onclick: () => jump(1) }, 'key ›'));
    syncers.push(() => (nav.style.display = isKeyed(obj[def.key]) ? '' : 'none'));
    nav.style.display = isKeyed(obj[def.key]) ? '' : 'none';
    return [h('div', { class: 'prop' }, h('span', {}, def.name), range, num, key), nav, hint, easeRow];
  };
  const select = (name, value, options, set) => h('div', { class: 'prop' }, h('span', {}, name),
    h('select', { 'aria-label': name, onchange: e => { app.snapshot(); set(e.target.value); app.refresh(); } }, options.map(([v, label]) => h('option', { value: v, selected: v === value && '' }, label))));

  // Touching an effect makes it the one whose keyframes show. The card is only re-marked, never rebuilt, so the press carries on.
  const focus = (fx, card) => {
    if (focusFx === fx.id) return;
    focusFx = fx.id;
    card.parentElement.querySelectorAll('.fx').forEach(c => c.classList.toggle('focus', c === card && l.effects.length > 1));
    app.retime();
  };
  const reorder = (fx, by) => {
    const i = l.effects.indexOf(fx), j = i + by;
    if (j < 0 || j >= l.effects.length) return;
    app.snapshot(); l.effects.splice(i, 1); l.effects.splice(j, 0, fx); app.refresh();
  };
  // One effect on the layer: header buttons and its controls. Used by Effects and by Move & Transform > Shake.
  const fxCard = fx => {
      const def = EFFECTS[fx.type];
      return h('div', { class: `fx${fx.on ? '' : ' off'}${fx.closed ? ' closed' : ''}${fx.id === focusFx && l.effects.length > 1 ? ' focus' : ''}`, 'data-fx': fx.id, onpointerdown: e => focus(fx, e.currentTarget) }, h('header', {},
        h('button', { class: 'fold', 'aria-expanded': String(!fx.closed), title: 'Open or close', onclick: () => { fx.closed = !fx.closed; app.refresh(); } }, `${fx.closed ? '▸' : '▾'} ${def.name}`),
        h('button', { 'aria-label': `Move ${def.name} up`, title: 'Apply earlier', 'data-fxup': '', disabled: l.effects[0] === fx && '', onclick: () => reorder(fx, -1) }, '▲'),
        h('button', { 'aria-label': `Move ${def.name} down`, title: 'Apply later', 'data-fxdown': '', disabled: l.effects.at(-1) === fx && '', onclick: () => reorder(fx, 1) }, '▼'),
        h('button', { 'aria-label': `Duplicate ${def.name}`, title: 'Duplicate', onclick: () => { app.snapshot(); l.effects.splice(l.effects.indexOf(fx) + 1, 0, { ...structuredClone(fx), id: uid(), closed: false }); app.refresh(); } }, '⧉'),
        h('button', { onclick: () => { app.snapshot(); fx.on = !fx.on; app.refresh(); } }, fx.on ? 'On' : 'Off'),
        h('button', { 'aria-label': `Remove ${def.name}`, onclick: () => { app.snapshot(); l.effects.splice(l.effects.indexOf(fx), 1); app.refresh(); } }, '✕')),
      fx.closed ? null : def.params.map(p => (p.options ? select(p.name, String(fx.params[p.key]), p.options.map((o, n) => [String(n), o]), v => (fx.params[p.key] = +v)) : p.color ? h('div', { class: 'prop' }, h('span', {}, p.name), h('input', { type: 'color', value: fx.params[p.key], 'aria-label': p.name,
        onfocus: () => app.snapshot(), oninput: e => { fx.params[p.key] = e.target.value; app.redraw(); } })) : prop(fx.params, p))));
  };
  // The shake effects, reachable from inside Move & Transform.
  const shakePanel = () => {
    const shakes = Object.keys(EFFECTS).filter(k => EFFECTS[k].group === 'Shake');
    const mine = l.effects.filter(fx => EFFECTS[fx.type].group === 'Shake');
    return [h('div', { class: 'chips shakeadd' }, shakes.map(k => h('button', { 'data-shake': k, onclick: () => { remember(k); app.snapshot(); const added = makeEffect(k); focusFx = added.id; l.effects.push(added); app.refresh(); } }, `+ ${EFFECTS[k].name}`))),
      mine.length ? mine.map(fxCard) : h('p', { class: 'hint' }, 'Tap a shake to add it to this layer. Its controls show up here and under Effects.')].flat();
  };

  if (l.id !== sectionLayer) { section = null; sectionLayer = l.id; }
  const hasSound = !!assets.get(l.assetId)?.audioBuffer, visual = l.type !== 'audio';
  openTool = id => { section = id; };
  const tools = [
    visual && ['transform', 'Move & Transform', '✥'], visual && ['effects', `Effects${l.effects.length ? ` (${l.effects.length})` : ''}`, '✦'],
    visual && l.type !== 'null' && ['blend', 'Blending & Opacity', '◑'], l.type === 'text' && ['text', 'Text', 'T'], l.type === 'shape' && ['fill', 'Color & Fill', '◍'], l.type === 'shape' && ['shape', 'Shape Options', '◯'],
    hasSound && ['audio', 'Audio & Beats', '♪'], hasSound && ['voice', 'Audio Effects', '≈'], (l.type === 'video' || l.type === 'audio') && ['speed', 'Speed', '◔'],
  ].filter(Boolean);
  const open = id => { section = id; app.refresh(); root.scrollTop = 0; };
  if (section && !tools.some(t => t[0] === section)) section = null;
  if (!section) {
    const timed = l.type === 'video' || l.type === 'audio';
    const cut = (id, glyph, name, title, run) => h('button', { 'data-cut': id, title, 'aria-label': name, onclick: run }, h('b', {}, glyph), h('small', {}, name));
    root.append(h('div', { class: 'amrow' },
      timed && h('button', { 'data-tool': 'speed', 'aria-label': 'Speed', onclick: () => open('speed') }, h('b', {}, '◔'), h('small', {}, 'Speed')),
      // as in Alight Motion: with the playhead off the clip, the cut buttons become "bring it here" and "stretch to here"
      cut('move', '⇥▭', 'Move here', 'Slide the whole clip to the playhead', () => app.moveHere(l)),
      cut('extend', '⟼', 'Extend here', 'Stretch the clip out to the playhead', () => app.trim(state.time < l.start ? 'start' : 'end')),
      cut('start', '⇤✂', 'Trim start', 'Remove everything before the playhead', () => app.trim('start')),
      cut('split', '✂', 'Split', 'Cut in two at the playhead', () => document.getElementById('split').click()),
      cut('end', '✂⇥', 'Trim end', 'Remove everything after the playhead', () => app.trim('end')),
      timed && hasSound && h('button', { 'data-tool': 'volume', 'aria-label': 'Volume', onclick: () => open('audio') }, h('b', {}, '🔊'), h('small', {}, 'Volume'))),
    h('div', { class: 'tiles' }, AM_ORDER.map(id => tools.find(t => t[0] === id)).filter(Boolean).map(([id, name, glyph]) => h('button', { 'data-tool': id, onclick: () => open(id) }, h('b', {}, glyph), name)),
      h('button', { 'data-tool': 'presets', onclick: e => { const r = e.currentTarget.getBoundingClientRect(); app.presets(l, r.left, r.top); } }, h('b', {}, '☆'), 'Presets')));
  }
  if (section === 'speed') root.append(speedControl(app, l));
  if (!section) {
    const row = root.querySelector('.amrow'), swap = () => {
      const off = state.time < l.start - 1e-6 || state.time > l.start + l.dur + 1e-6;
      row.querySelectorAll('[data-cut]').forEach(b => (b.hidden = ['move', 'extend'].includes(b.dataset.cut) !== off));
    };
    syncers.push(swap); swap();
  }
  const framed = l.type === 'video' || l.type === 'image';
  // Fit: whole picture visible. Fill: zoomed to cover. Stretch: squashed to the canvas. All three centre it.
  const compose = fit => {
    app.pause(); app.snapshot(); l.fit = fit;
    for (const d of TRANSFORM) if (['x', 'y', 'scale', 'wide', 'tall', 'pivotX', 'pivotY'].includes(d.key) && !isKeyed(l.props[d.key])) l.props[d.key] = d.def;
    app.refresh();
  };
  const fits = () => h('div', { class: 'cuts fits' }, [['contain', 'Fit to composition'], ['cover', 'Fill composition area'], ['stretch', 'Stretch to composition area']].map(([v, label]) =>
    h('button', { 'data-fit': v, class: l.fit === v ? 'on' : '', onclick: () => compose(v) }, label)));
  if ((framed || l.type === 'shape') && section === 'transform') root.append(fits());
  if (!section && l.group) root.append(h('button', { class: 'wide', 'data-sel': 'ungroup', onclick: () => { app.snapshot(); childrenOf(l).forEach(c => setParent(c, null)); project.layers.splice(project.layers.indexOf(l), 1); state.selected = null; app.refresh(); } }, `Ungroup (${childrenOf(l).length} layers)`));
  if (section === 'transform') root.append(transformPanel(l, app, { syncers, localTime, shakePanel }));

  if (section === 'text') root.append(h('h3', {}, 'Text'),
    h('textarea', { rows: 2, 'aria-label': 'Text', onfocus: () => app.snapshot(), oninput: e => { l.text = e.target.value; app.redraw(); }, onchange: () => app.refresh() }, l.text),
    select('Font', l.font ?? '', [['', 'Default'], ...[...SYSTEM_FONTS, ...Object.keys(project.fonts ?? {})].map(f => [f, f])], v => (l.font = v)),
    h('label', { class: 'btn' }, '+ Import font', h('input', { type: 'file', accept: '.ttf,.otf,.woff,.woff2', hidden: '', onchange: e => e.target.files[0] && app.importFont(l, e.target.files[0]) })),
    h('div', { class: 'prop' }, h('span', {}, 'Color'), h('input', { type: 'color', value: l.color, 'aria-label': 'Color', oninput: e => { l.color = e.target.value; app.redraw(); } })),
    h('div', { class: 'prop' }, h('span', {}, 'Font size'), h('input', { type: 'number', value: l.size, 'aria-label': 'Font size', onchange: e => { l.size = Math.min(400, Math.max(12, +e.target.value || 120)); app.redraw(); } })));

  if (section === 'shape') {
    const number = (label, key, min, max) => h('div', { class: 'prop' }, h('span', {}, label), h('input', { type: 'number', value: l[key], 'aria-label': label,
      onchange: e => { app.snapshot(); l[key] = Math.min(max, Math.max(min, Math.round(+e.target.value) || min)); app.refresh(); } }));
    root.append(h('h3', {}, 'Shape'), select('Shape', l.shape, Object.keys(SHAPES).map(k => [k, k]), v => (l.shape = v)),
      number('Width', 'w', 4, 2000), number('Height', 'h', 4, 2000), number('Outline (0 = filled)', 'outline', 0, 200));
  }

  if (section === 'fill') {
    const mode = l.fill ?? 'solid';
    const swatch = (label, key, initial) => h('div', { class: 'prop' }, h('span', {}, label), h('input', { type: 'color', value: l[key] ?? initial, 'aria-label': label,
      onfocus: () => app.snapshot(), oninput: e => { l[key] = e.target.value; app.redraw(); } }));
    const slider = (label, key, initial, max) => {
      const num = h('input', { type: 'number', min: 0, max, value: l[key] ?? initial, 'aria-label': label });
      const range = h('input', { type: 'range', min: 0, max, value: l[key] ?? initial, 'aria-label': `${label} slider` });
      const set = v => { l[key] = Math.min(max, Math.max(0, Math.round(+v) || 0)); num.value = range.value = l[key]; app.redraw(); };
      range.onpointerdown = () => app.snapshot(); range.oninput = () => set(range.value);
      num.onchange = () => { app.snapshot(); set(num.value); };
      return h('div', { class: 'prop' }, h('span', {}, label), range, num);
    };
    // Laid out like Alight Motion's Color & Fill: fill kind on top, then gradient type, then the gradient bar.
    const kind = ['none', 'solid'].includes(mode) ? mode : 'gradient';
    const choose = (v, label, content, on) => h('button', { 'data-fill': v, title: label, 'aria-label': label, class: on ? 'on' : '', onclick: () => { app.snapshot(); l.fill = v; app.refresh(); } }, content);
    root.append(h('h3', {}, 'Color & Fill'), h('div', { class: 'cuts fits' },
      choose('none', 'No fill', '⃠ None', kind === 'none'), choose('solid', 'Solid color', '■ Solid', kind === 'solid'), choose('linear', 'Gradient', '◧ Gradient', kind === 'gradient')));
    if (kind === 'solid') root.append(swatch('Color', 'color', '#8b5cf6'));
    if (kind === 'gradient') {
      const bar = h('div', { class: 'gradbar' });
      const paintBar = () => (bar.style.background = `linear-gradient(90deg, ${l.color}, ${l.color2 ?? '#ff3d9a'})`);
      const stop = (label, key, initial) => h('input', { type: 'color', value: l[key] ?? initial, 'aria-label': label, title: label,
        onfocus: () => app.snapshot(), oninput: e => { l[key] = e.target.value; paintBar(); app.redraw(); } });
      paintBar();
      root.append(h('div', { class: 'cuts fits types' }, [['linear', 'Linear gradient'], ['radial', 'Radial gradient'], ['sweep', 'Sweep gradient']].map(([v, label]) =>
        choose(v, label, h('i', { class: `grad ${v}` }), mode === v))),
        h('div', { class: 'gradrow' }, stop(mode === 'radial' ? 'Center color' : 'Start color', 'color', '#8b5cf6'), bar, stop(mode === 'radial' ? 'Edge color' : 'End color', 'color2', '#ff3d9a')),
        ...(mode === 'radial' ? [] : [slider('Angle', 'angle', 90, 360)]), slider('Steps (0 = smooth)', 'steps', 0, 24));
    }
  }

  if (section === 'effects') {
    root.append(h('button', { class: 'primary wide', onclick: () => openLibrary(document.getElementById('library'), {
      onPick: list => { app.snapshot(); const added = list.map(([t, o]) => makeEffect(t, o)); l.effects.push(...added); focusFx = added.at(-1)?.id; app.refresh(); } }) }, '+ Add effect'));
    root.append(h('div', { class: 'chips fxclip' },
      l.effects.length > 0 && h('button', { onclick: () => app.copyEffects(l) }, 'Copy effects'),
      app.hasEffects() && h('button', { onclick: () => app.pasteEffects(l) }, 'Paste effects')));
    if (!l.effects.length) root.append(h('p', { class: 'hint' }, 'No effects on this layer yet.'));
    for (const fx of l.effects) root.append(fxCard(fx));
  }
  if (section === 'blend') {
    root.append(h('h3', {}, 'Blending mode'), h('div', { class: 'blends' }, BLENDS.map(b => h('button', { 'data-blend': b, class: (l.blend ?? 'Normal') === b ? 'on' : '',
      onclick: () => { app.snapshot(); l.blend = b; app.refresh(); } }, b))),
      h('h3', {}, 'Masks'), h('div', { class: 'chips' }, [['circleMask', 'Circle'], ['rectMask', 'Rectangle'], ['splitMask', 'Split']].map(([type, label]) =>
        h('button', { onclick: () => { app.snapshot(); l.effects.push(makeEffect(type)); app.refresh(); open('effects'); } }, `+ ${label} mask`))),
      h('p', { class: 'hint' }, 'Mask keeps the layers below only inside this layer. Exclude cuts its shape out of them.'));
    root.append(h('h3', {}, 'Opacity'), ...prop(l.props, TRANSFORM.find(d => d.key === 'opacity')));
    if (l.type !== 'adjust') root.append(select('Edges', l.edge, [['mirror', 'Mirror (no black gaps)'], ['none', 'Transparent']], v => (l.edge = v)));
  }
  if (section === 'audio') {
    const count = l.beats?.filter(b => b >= l.inPoint && b <= l.inPoint + l.dur * speedOf(l)).length ?? 0;
    root.append(h('h3', {}, 'Audio'), h('div', { class: 'chips' },
      h('button', { onclick: () => app.findBeats(l) }, 'Beat markers'),
      l.type === 'video' && h('button', { onclick: () => app.extractAudio(l) }, 'Extract audio'),
      (count > 0 || project.markers?.length > 0) && h('button', { onclick: () => { app.snapshot(); project.markers = []; project.layers.forEach(x => delete x.beats); app.refresh(); } }, 'Remove all markers')),
    count > 0 && h('p', { class: 'beatcount' }, `${count} beats marked. Beat Shake, Zoom Pulse and Beat Flash hit on them.`),
    ...prop(l, { key: 'volume', name: 'Volume (0 to 1)', min: 0, max: 1, step: 0.01 }));
  }
  if (section === 'voice') {
    const current = l.voice ?? 'none';
    root.append(h('h3', {}, 'Audio effects'), h('div', { class: 'blends voices' }, VOICES.slice(1).map(([id, name]) => h('button', { 'data-voice': id, class: current === id ? 'on' : '',
      onclick: () => { app.snapshot(); const off = l.voice === id; if (off) delete l.voice; else l.voice = id; app.pause(); app.refresh(); if (!off) app.play(); } }, name))));
    if (current !== 'none') root.append(h('div', { class: 'prop' }, h('span', {}, 'Strength'), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: l.voiceAmount ?? 1, 'aria-label': 'Strength',
      onchange: e => { app.snapshot(); l.voiceAmount = +e.target.value; app.refresh(); } })));
    root.append(h('p', { class: 'hint' }, 'Tap again to turn it off. Applies to this clip, in the preview and the export. Split the clip to use it on just one part.'));
  }
  root.scrollTop = scroll;
}
