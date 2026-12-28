// The Transform panel: Move / Rotate / Size / Skew, each with its own keyframe button and easing graph.
import { project, valueAt, setValue, toggleKey, keyIndex, isKeyed, TRANSFORM, BEZIERS, EASE_NAMES, CURVES, curveName, easeFn, bounceOf } from './model.js';
import { easeGraph, curveTools } from './graph.js';
import { snapPosition, hideGuides } from './guides.js';
import { h } from './inspector.js';

const view = { tab: 'move', mode: 'main', axis: 'rotation', size: 'w', skew: 'skewX', linked: true, pivot: false, pro: false };
/** Opens the easing graph for one tool. */
export const showGraph = tab => { view.tab = tab; view.mode = 'graph'; };
export const currentTab = () => view.tab;
export const editingPivot = () => view.pivot && view.tab === 'move';
const TABS = [['move', 'Move', '✥'], ['rotate', 'Rotate', '⟳'], ['size', 'Size', '⤢'], ['skew', 'Skew', '▱'], ['shake', 'Shake', '≋']];
const round = v => Math.round(v * 100) / 100;

export function transformPanel(l, app, { syncers, localTime, shakePanel }) {
  const root = h('div', { class: 'xf' });
  const t = () => localTime(l);
  const get = key => valueAt(l.props[key], t());
  const set = (key, v) => { if (Number.isFinite(v)) { setValue(l.props, key, t(), round(v)); app.redraw(); } };
  const group = () => TRANSFORM.filter(d => d.tab === view.tab).map(d => d.key);
  let live = []; // repainters for the view that is showing
  const sync = () => live.forEach(f => f());
  syncers.push(sync);

  /** Drag helper: snapshot on the first real movement, rebuild lanes on release. */
  function drag(el, start, move, tap) {
    el.onpointerdown = e => {
      e.preventDefault(); app.pause();
      const from = { x: e.clientX, y: e.clientY }, state = start(e);
      let moved = false;
      el.setPointerCapture(e.pointerId);
      el.onpointermove = ev => {
        if (!moved) { if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 3) return; moved = true; app.snapshot(); }
        move(ev, ev.clientX - from.x, ev.clientY - from.y, state); sync();
      };
      el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; hideGuides(); if (moved) app.refresh(); else tap?.(); };
    };
  }

  /** A readout. Tap selects it (when it drives a dial or ruler); tap again, or tap a plain one, to type. */
  function chip(label, read, write, { key, selected, select } = {}) {
    const value = h('b', {}), el = h('button', { class: 'chip', 'aria-label': label }, value, h('small', {}, label));
    el.onclick = () => { if (select && !selected()) { select(); draw(); } else keypad(label, read(), write); };
    live.push(() => { value.textContent = read().toFixed(key === 'deg' ? 1 : 2) + (key === 'deg' ? '°' : ''); el.classList.toggle('on', !!selected?.()); el.classList.toggle('keyed', group().some(k => isKeyed(l.props[k]))); });
    return el;
  }

  function keypad(label, value, write) {
    view.mode = 'keys'; live = [];
    let text = String(round(value)), fresh = true, signed = false; // signed: ± was pressed on the old value
    const out = h('output', {}, text);
    const press = k => {
      if (k === '✓') { const v = Number(text); if (text !== '' && Number.isFinite(v)) { app.pause(); app.snapshot(); write(v); } view.mode = 'main'; app.refresh(); return; }
      // While the old value is still showing, ± only flips its sign: the next digit starts a new number with that sign.
      if (k === '±') { text = text.startsWith('-') ? text.slice(1) : `-${text}`; signed ||= fresh; }
      else if (k === '−') { text = '-'; fresh = false; }
      else if (k === '⌫') { text = fresh ? '' : text.slice(0, -1); fresh = false; }
      else { if (fresh) text = signed && text.startsWith('-') ? '-' : ''; if (k !== '.' || !text.includes('.')) text += k; fresh = false; } out.textContent = text || '0';
    };
    const pad = h('div', { class: 'keypad', tabindex: 0, onkeydown: e => {
      const k = e.key === 'Enter' ? '✓' : e.key === 'Backspace' ? '⌫' : e.key === '-' ? (fresh ? '−' : '±') : /^[0-9.]$/.test(e.key) ? e.key : null;
      if (e.key === 'Escape') { view.mode = 'main'; draw(); }
      if (k) { e.preventDefault(); press(k); }
      e.stopPropagation();
    } }, h('div', { class: 'readout' }, h('small', {}, label), out),
    ['7', '8', '9', '⌫', '4', '5', '6', '±', '1', '2', '3', '✓', '0', '.'].map(k => h('button', { 'data-k': k, onclick: () => press(k) }, k)));
    root.replaceChildren(pad); pad.focus({ preventScroll: true });
  }

  // ---- the four tools ----
  function move() {
    const [kx, ky] = view.pivot ? ['pivotX', 'pivotY'] : ['x', 'y'];
    const pad = h('div', { class: 'pad' }, h('b', {}, view.pivot ? 'Drag to move the pivot' : 'Drag here to move the layer'),
      h('small', {}, view.pivot ? 'Double-tap to go back to moving' : 'Double-tap to move the pivot'));
    let lastTap = 0;
    drag(pad, () => ({ x: get(kx), y: get(ky), k: project.width / document.getElementById('view').getBoundingClientRect().width }),
      (ev, dx, dy, s) => {
        let px = Math.round(s.x + dx * s.k), py = Math.round(s.y + dy * s.k);
        if (!view.pivot) [px, py] = snapPosition(px, py, s.k, l.parent ? null : app.extent(l));
        set(kx, px); set(ky, py);
      },
      () => { const now = performance.now(); if (now - lastTap < 350) { view.pivot = !view.pivot; draw(); app.redraw(); } lastTap = now; });
    return [h('div', { class: 'readouts' }, chip(view.pivot ? 'Pivot X' : 'X', () => get(kx), v => set(kx, v)), chip(view.pivot ? 'Pivot Y' : 'Y', () => get(ky), v => set(ky, v)),
      chip('Z', () => get('z'), v => set('z', Math.min(1500, v)))), pad];
  }

  function rotate() {
    const axis = (name, key) => chip(name, () => get(key), v => set(key, v), { key: 'deg', selected: () => view.axis === key, select: () => (view.axis = key) });
    const knob = h('i', {}), turns = h('small', {}), value = h('button', { 'aria-label': 'Type the angle' });
    const dial = h('div', { class: 'dial', role: 'slider', 'aria-label': 'Rotation dial' }, knob, turns, value);
    value.onpointerdown = e => e.stopPropagation();
    value.onclick = () => keypad('Angle', get(view.axis), v => set(view.axis, v));
    const angle = e => { const r = dial.getBoundingClientRect(); return (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI; };
    drag(dial, e => ({ last: angle(e), total: get(view.axis) }), (ev, dx, dy, s) => {
      const a = angle(ev); let d = a - s.last; if (d > 180) d -= 360; if (d < -180) d += 360;
      s.last = a; s.total += d; set(view.axis, Math.round(s.total * 10) / 10);
    });
    live.push(() => {
      const v = get(view.axis), full = Math.trunc(v / 360), rest = v - full * 360;
      turns.textContent = full ? `${full}×` : ''; value.textContent = `${rest.toFixed(1)}°`;
      knob.style.transform = `rotate(${rest}deg)`;
    });
    return [h('div', { class: 'axes' }, axis('X', 'rotationX'), axis('Y', 'rotationY'), axis('Z', 'rotation')), dial];
  }

  /** Horizontal ruler: drag to scrub the selected value. */
  function ruler(read, write, perPixel, label) {
    const el = h('div', { class: 'scrub', role: 'slider', 'aria-label': label }, h('b', {}));
    drag(el, () => ({ v: read() }), (ev, dx, dy, s) => { write(s.v + dx * perPixel); el.style.backgroundPositionX = `${dx}px`; });
    return el;
  }

  function size() {
    const axis = which => (which === 'w' ? 'wide' : 'tall');
    const read = which => (get('scale') * get(axis(which))) / 100;
    const write = (which, v) => {
      v = Math.max(1, v);
      if (view.linked) set('scale', (get('scale') * v) / read(which));
      else set(axis(which), (v * 100) / get('scale'));
    };
    const field = (name, which) => chip(name, () => read(which), v => write(which, v), { selected: () => view.size === which, select: () => (view.size = which) });
    const link = h('button', { class: view.linked ? 'link on' : 'link', 'aria-label': 'Link width and height', 'aria-pressed': String(view.linked), onclick: () => { view.linked = !view.linked; draw(); } }, '🔗');
    return [h('div', { class: 'readouts' }, field('Width %', 'w'), link, field('Height %', 'h')), ruler(() => read(view.size), v => write(view.size, v), 0.5, 'Size ruler')];
  }

  function skew() {
    const limit = v => Math.max(-70, Math.min(70, v));
    const field = (name, key) => chip(name, () => get(key), v => set(key, limit(v)), { key: 'deg', selected: () => view.skew === key, select: () => (view.skew = key) });
    return [h('div', { class: 'readouts' }, field('Skew X', 'skewX'), field('Skew Y', 'skewY')), ruler(() => get(view.skew), v => set(view.skew, limit(v)), 0.25, 'Skew ruler')];
  }

  // ---- easing graph for the current tool ----
  function graph() {
    const tracks = () => group().map(k => l.props[k]).filter(p => isKeyed(p) && p.keys.length > 1);
    const name = TABS.find(x => x[0] === view.tab)[1];
    const back = h('button', { 'aria-label': `Back to ${name}`, onclick: () => { view.mode = 'main'; draw(); } }, '‹');
    if (!tracks().length) return [back, h('p', { class: 'warn' }, `Put two ${name} keyframes (◆) at two different times, then shape the curve between them here.`)];
    // Every keyed time of this tool: one axis may have keyframes the others do not.
    const times = () => [...new Set(tracks().flatMap(p => p.keys.map(k => k.t)))].sort((a, b) => a - b);
    const segment = () => { const k = times(), now = t(); let i = 0; while (i < k.length - 2 && k[i + 1] <= now + 0.008) i++; return i; };
    // The key that drives each axis through this stretch, axes that actually move first (their curve is the one shown).
    const starts = () => {
      const at = times()[segment()];
      return tracks().map(p => { const i = p.keys.findLastIndex(k => k.t <= at + 1 / 120); return i >= 0 && i < p.keys.length - 1 ? [p.keys[i], p.keys[i + 1].v !== p.keys[i].v] : null; })
        .filter(Boolean).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    };
    const ease = () => starts()[0]?.ease ?? 'linear';
    const apply = e => { starts().forEach(k => (k.ease = Array.isArray(e) ? [...e] : e)); app.redraw(); };
    const progress = () => { const k = times(), n = segment(); return Math.min(1, Math.max(0, (t() - k[n]) / (k[n + 1] - k[n]))); };
    const editor = easeGraph({ begin: () => app.snapshot(), get: ease, set: apply, at: progress });
    const tools = curveTools({ ease, apply: e => { apply(e); sync(); }, begin: () => app.snapshot(), toast: app.toast });
    const title = h('small', {}), curve = h('p', { class: 'curve' }), flat = h('p', { class: 'warn' }, 'Both keyframes are identical, so nothing moves yet.');
    const icon = e => {
      const c = h('canvas', { width: 26, height: 26 }), g = c.getContext('2d'), f = easeFn(e);
      g.strokeStyle = '#2f8fff'; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i <= 26; i++) g.lineTo(2 + (i / 26) * 22, 20 - (i === 26 ? 1 : f(i / 26)) * 14);
      g.stroke(); return c;
    };
    const choices = view.pro ? [['bounce', 'bounce'], ['hold', 'hold']] : Object.entries(CURVES);
    const presets = choices.map(([name, e]) => h('button', { title: name, 'aria-label': name, onclick: () => { app.snapshot(); apply(e); sync(); } }, icon(e)));
    const numbers = [0, 1, 2, 3].map(i => h('input', { type: 'number', step: 0.01, 'aria-label': ['x1', 'y1', 'x2', 'y2'][i], onchange: ev => {
      const points = [...(Array.isArray(ease()) ? ease() : BEZIERS[ease()] ?? BEZIERS.linear)], v = Number(ev.target.value);
      if (!Number.isFinite(v)) return;
      points[i] = i % 2 ? Math.max(-0.5, Math.min(1.5, v)) : Math.max(0, Math.min(1, v));
      app.snapshot(); apply(points); sync();
    } }));
    const stretches = h('div', { class: 'stretches' }, times().slice(0, -1).map((at, i) => h('button', { 'data-stretch': i, onclick: () => { app.pause(); app.seek(l.start + at); sync(); } }, `${i + 1}→${i + 2}`)));
    live.push(() => { if (tracks().length) [...stretches.children].forEach((b, i) => b.classList.toggle('on', i === segment())); });
    const step = d => { const k = times(), n = Math.max(0, Math.min(k.length - 2, segment() + d)); app.pause(); app.seek(l.start + k[n]); sync(); };
    live.push(() => {
      if (!tracks().length) return;
      const n = segment(), k = times(), e = ease();
      title.textContent = `${k[n].toFixed(2)}–${k[n + 1].toFixed(2)}s`;
      editor.draw(); tools.refresh();
      curve.textContent = `${bounceOf(e) ? 'bounce' : Array.isArray(e) ? curveName(e) ?? 'Custom curve' : EASE_NAMES[e] ?? e}. Drag the dots to change it.`;
      const points = Array.isArray(e) ? e : BEZIERS[e];
      numbers.forEach((input, i) => { if (document.activeElement !== input) input.value = points ? points[i] : ''; });
      flat.style.display = tracks().every(p => p.keys.every(key => key.v === p.keys[0].v)) ? '' : 'none';
    });
    const mode = (label, pro) => h('button', { class: view.pro === pro ? 'on' : '', onclick: () => { view.pro = pro; draw(); } }, label);
    return [times().length > 2 ? stretches : null, h('div', { class: 'graphbar' }, back, mode('Simple', false), mode('Pro', true),
      h('button', { 'aria-label': 'Previous keyframe pair', onclick: () => step(-1) }, '‹'), title, h('button', { 'aria-label': 'Next keyframe pair', onclick: () => step(1) }, '›')),
    h('div', { class: 'graphrow' }, editor.el, h('div', { class: 'presets' }, presets)), curve,
    view.pro ? h('div', { class: 'numbers' }, numbers) : null,
    tools.el,
    flat];
  }

  function rail() {
    const key = h('button', { 'aria-label': 'Add keyframe', title: 'Keyframe this tool at the playhead' });
    key.onclick = () => {
      const keys = group(), now = t(), all = keys.every(k => keyIndex(l.props[k], now) >= 0), first = !keys.some(k => isKeyed(l.props[k]));
      app.pause(); app.snapshot();
      for (const k of keys) if (all || keyIndex(l.props[k], now) < 0) toggleKey(l.props, k, now);
      app.refresh();
      if (first && !all) app.toast('Keyframe added. Move the playhead, then drag to change it.');
    };
    live.push(() => { const on = group().some(k => keyIndex(l.props[k], t()) >= 0); key.textContent = on ? '◆' : '◇'; key.classList.toggle('on', group().some(k => isKeyed(l.props[k]))); });
    const reset = () => {
      app.pause(); app.snapshot();
      for (const d of TRANSFORM.filter(d => d.tab === view.tab)) l.props[d.key] = d.def;
      if (view.tab === 'move') l.props.pivotX = l.props.pivotY = 0;
      app.refresh(); app.toast('Reset, keyframes included. Undo brings them back.');
    };
    return h('div', { class: 'rail' }, key,
      h('button', { 'aria-label': 'Easing graph', title: 'Easing graph', class: view.mode === 'graph' ? 'on' : '', onclick: () => { view.mode = view.mode === 'graph' ? 'main' : 'graph'; draw(); } }, '📈'),
      h('button', { 'aria-label': 'Reset', title: 'Reset this tool', onclick: reset }, '↺'));
  }

  function draw() {
    live = [];
    if (view.mode === 'keys') view.mode = 'main';
    if (view.tab === 'shake') view.mode = 'main';
    const shaking = view.tab === 'shake'; // shakes are effects: they bring their own keyframes and curves
    const body = view.mode === 'graph' ? graph() : { move, rotate, size, skew, shake: shakePanel }[view.tab]();
    root.classList.toggle('shaking', shaking);
    root.replaceChildren(...[shaking ? null : rail(), h('div', { class: `body ${view.mode === 'graph' ? 'graphing' : view.tab}` }, body),
      h('div', { class: 'tools' }, TABS.map(([id, name, glyph]) => h('button', { class: view.tab === id ? 'on' : '', 'aria-label': name, onclick: () => { view.tab = id; draw(); app.retime(); app.redraw(); } }, h('b', {}, glyph), name)))].filter(Boolean));
    sync();
  }
  draw();
  return root;
}
