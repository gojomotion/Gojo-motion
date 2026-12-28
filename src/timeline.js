import { wide } from './am.js';
// Timeline: the clips stay put and the playhead travels across them; the view pages along when it reaches the edge.
// One row per layer (top row = front); drag a clip to move it (up or down to restack), its edges to trim.
import { project, assets, state, projectEnd, isKeyed, isHidden, TRANSFORM, speedOf } from './model.js';
import { EFFECTS } from './effects.js';
import { allMarkers, audioOf, drawWave } from './markers.js';
import { h } from './inspector.js';
import { layerMenu, popup } from './menu.js';
import { keyContext } from './inspector.js';
import { childrenOf } from './layers.js';
import { filmstrip } from './thumbs.js';

const $ = id => document.getElementById(id);
let PAD = 32; // space left of 0s, so the playhead knob is never cut off
const span = () => Math.max(projectEnd() + 2, 6, $('scroller').clientWidth / state.zoom);
/** Every keyframed property of a layer, with the row it belongs to. */
function tracks(l) {
  const list = TRANSFORM.map(d => ({ row: d.name, key: d.key, tab: d.tab ?? (d.key === 'opacity' ? 'blend' : 'move'), p: l.props[d.key] }));
  l.effects.forEach(fx => { for (const d of EFFECTS[fx.type].params) list.push({ row: EFFECTS[fx.type].name, fx, p: fx.params[d.key] }); });
  list.push({ row: 'Volume', p: l.volume });
  return list.filter(t => isKeyed(t.p));
}
/**
 * The keyframes a clip shows, as in Alight Motion: inside a tool only that tool's (Move, Rotate, Size, Skew, one
 * effect, volume, opacity); with every tool closed, all of them, and those sharing a moment move together.
 */
function shownTracks(l) {
  const all = tracks(l), at = l.id === state.selected ? keyContext(l) : null;
  if (!at) return all;
  return all.filter(t => {
    if (at.section === 'transform') return at.tab === 'shake' ? !!t.fx && EFFECTS[t.fx.type].group === 'Shake' : t.tab === at.tab;
    if (at.section === 'effects') return !!t.fx && (at.fx ? t.fx.id === at.fx : !t.fx.closed);
    if (at.section === 'blend') return t.tab === 'blend';
    return at.section === 'audio' && t.p === l.volume;
  });
}
const keyTimes = l => [...new Set(shownTracks(l).flatMap(t => t.p.keys.map(k => k.t)))].sort((a, b) => a - b);
/** The selected clip's keyframes (the ones on show), in project time. */
export function selectedKeys() {
  const l = project.layers.find(x => x.id === state.selected);
  return l ? keyTimes(l).map(t => l.start + t) : [];
}
const keysAt = (list, time) => list.flatMap(({ p }) => p.keys.filter(k => Math.abs(k.t - time) < 1 / 60).map(key => ({ p, key })));

/** Drag one diamond. It carries every key in `group` (one property's key, or all keys at that moment). A tap jumps there. */
function dragKey(e, l, group, mark, app) {
  e.preventDefault(); e.stopPropagation();
  app.pause();
  const from = { x: e.clientX, t: group[0].key.t };
  let moved = false;
  mark.setPointerCapture(e.pointerId);
  mark.onpointermove = ev => {
    if (!moved) { if (Math.abs(ev.clientX - from.x) < 4) return; moved = true; app.snapshot(); }
    let t = snap(Math.min(l.dur, Math.max(0, from.t + (ev.clientX - from.x) / state.zoom)));
    const head = state.time - l.start; // lock onto the red playhead when close
    if (head >= 0 && head <= l.dur && Math.abs(t - head) * state.zoom < 8) t = head;
    // never land on top of another key of the same property
    if (group.some(g => g.p.keys.some(k => k !== g.key && Math.abs(k.t - t) < 1 / 60))) return;
    for (const g of group) { g.key.t = t; g.p.keys.sort((a, b) => a.t - b.t); }
    mark.style.left = `${t * state.zoom}px`; mark.dataset.t = t;
    app.redraw();
  };
  mark.onpointerup = mark.onpointercancel = () => {
    mark.onpointermove = null;
    if (!moved) app.seek(l.start + from.t);
    state.selected = l.id; app.refresh();
  };
}

/** A diamond on the clip: drag to retime, hold or right-click to delete. */
function pressKey(e, l, list, mark, app) {
  const time = Number(mark.dataset.t), from = e.clientX, x = e.clientX, y = e.clientY;
  dragKey(e, l, keysAt(list, time), mark, app);
  const move = mark.onpointermove, up = mark.onpointerup;
  const held = setTimeout(() => { mark.onpointermove = mark.onpointerup = mark.onpointercancel = null; removeKey(app, list, time, x, y); }, 600);
  mark.onpointermove = ev => { if (Math.abs(ev.clientX - from) >= 4) clearTimeout(held); move(ev); };
  mark.onpointerup = mark.onpointercancel = ev => { clearTimeout(held); up(ev); };
}
function removeKey(app, list, time, x, y) {
  popup([[`Keyframe at ${time.toFixed(2)}s`], ['Delete keyframe', () => {
    app.snapshot();
    for (const { p, key } of keysAt(list, time)) if (p.keys.length > 1) p.keys.splice(p.keys.indexOf(key), 1);
    app.refresh();
  }]], x, y);
}
const snap = t => Math.round(t * 120) / 120;
export function toggleHidden(app, l) {
  app.snapshot();
  l.hidden = !l.hidden;
  app.refresh();
}

/** A clock the way Alight Motion writes it: minutes, seconds, frames. */
const stamp = s => [s / 60, s % 60, (s * 60) % 60].map(v => String(Math.floor(v + 1e-6)).padStart(2, '0')).join(':');
export function drawTimeline(app) {
  const z = state.zoom;
  PAD = wide.matches ? 32 : $('scroller').clientWidth / 2;
  $('tl').style.width = `${Math.ceil(span() * z) + PAD * 2}px`;
  $('ruler').style.marginLeft = $('rows').style.marginLeft = `${PAD}px`;
  $('tl').style.setProperty('--pad', `${PAD}px`); $('tl').style.setProperty('--sec', `${z}px`);
  const step = z > 150 ? 0.5 : z > 50 ? 1 : 2, ruler = [];
  for (let t = 0; t <= span(); t += step) ruler.push(h('span', { style: `left:${t * z}px` }, wide.matches ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${t % 1 ? '.5' : ''}` : `${t}s`));
  if ($('zoomPct')) $('zoomPct').textContent = `${Math.round(z / 60 * 100)}%`;
  const len = 60 / project.bpm;
  if (!allMarkers().length && len * z > 5) for (let t = project.beatOffset; t <= span(); t += len) ruler.push(h('i', { style: `left:${t * z}px` }));
  const marks = allMarkers();
  for (const m of marks) ruler.push(h('b', { class: 'mark', 'data-at': m, style: `left:${m * z}px` }));
  $('ruler').replaceChildren(...ruler);
  $('rows').style.backgroundImage = ''; 
  const lines = marks.map(m => h('div', { class: 'markline', style: `left:${m * z}px` }));
  $('rows').replaceChildren(...lines, ...[...project.layers].reverse().flatMap(l => {
    const label = `${l.parent ? '↳ ' : ''}${l.type === 'text' ? l.text : l.type === 'adjust' ? 'FX layer' : l.group ? `⊟ ${l.name}` : l.name}`;
    const clip = h('div', { class: `clip ${l.type}${l.id === state.selected ? ' sel' : ''}${isHidden(l) ? ' off' : ''}`, 'data-id': l.id, style: `left:${l.start * z}px;width:${Math.max(24, l.dur * z)}px` },
      h('span', { class: 'cliplabel' }, label), h('em', { class: 'l' }), h('em', { class: 'r' }), keyTimes(l).map(t => h('u', { class: 'key', title: `Keyframe at ${t.toFixed(2)}s. Drag to move, hold or right-click to delete.`, style: `left:${t * z}px`, 'data-t': t })));
    clip.onpointerdown = e => { touching = false; if (e.button === 0) drag(e, l, clip, app); };
    clip.oncontextmenu = e => { e.preventDefault(); if (touching) return; if (e.target.tagName === 'U') return removeKey(app, shownTracks(l), Number(e.target.dataset.t), e.clientX, e.clientY); state.selected = l.id; app.refresh(); layerMenu(l, app, e.clientX, e.clientY); };
    const film = filmstrip(l, Math.max(24, l.dur * z), wide.matches ? 28 : 34, z, () => { if (!holding) drawTimeline(app); });
    if (film) { clip.prepend(film); clip.classList.add('pictured'); }
    if (l.type === 'audio' && audioOf(l)) {
      const wave = h('canvas', { class: 'wave', width: Math.min(4000, Math.max(1, Math.round(l.dur * z))), height: 30 });
      drawWave(wave, audioOf(l), l.inPoint, l.dur * speedOf(l)); clip.prepend(wave);
    }
    const eye = h('button', { class: `eye${l.hidden ? ' shut' : ''}`, 'data-eye': l.id, 'aria-pressed': String(!!l.hidden), 'aria-label': `${l.hidden ? 'Show' : 'Hide'} ${label}`, title: l.hidden ? 'Show layer' : 'Hide layer',
      onclick: () => toggleHidden(app, l) });
    const small = film && h('canvas', { class: 'chipthumb', width: 40, height: 40 });
    if (small) small.getContext('2d').drawImage(film, 0, 0, film.height, film.height, 0, 0, 40, 40);
    const row = h('div', { class: 'row' }, h('div', { class: 'rowchip' }, eye, small), clip);
    return [row];
  }));
  // keep the selected row in sight when the timeline is short
  const scroller = $('scroller'), row = $('rows').querySelector('.clip.sel')?.parentElement;
  if (row && (row.offsetTop < scroller.scrollTop || row.offsetTop + row.offsetHeight > scroller.scrollTop + scroller.clientHeight - 24)) scroller.scrollTop = Math.max(0, row.offsetTop - 4);
  shown = null;
  drawPlayhead();
}
let shown = null, placed = null, holding = false; // a clip or key is being dragged: the view must not scrub // the time the view last followed
/** Places the playhead over the clips. When time moves (playing, stepping), the view pages to keep it in sight. */
export function drawPlayhead() {
  const s = $('scroller'), at = PAD + state.time * state.zoom;
  if (!wide.matches) { if (s.clientWidth && !holding && Math.abs(s.scrollLeft - state.time * state.zoom) > 1) { s.scrollLeft = state.time * state.zoom; placed = s.scrollLeft; } }
  else if (shown !== state.time && s.clientWidth) {
    if (at > s.scrollLeft + s.clientWidth - 32) s.scrollLeft = at - s.clientWidth * 0.15;
    else if (at < s.scrollLeft + PAD) s.scrollLeft = at - (state.playing ? PAD : s.clientWidth * 0.5);
    shown = state.time;
  }
  const head = $('playhead'), x = wide.matches || holding ? at - s.scrollLeft : PAD;
  head.style.left = `${x}px`; head.hidden = x < -2 || x > s.clientWidth + 2;
  head.querySelector('b').textContent = stamp(state.time);
  // as in Alight Motion: on a beat marker's own frame the flag pops and the whole playhead turns red
  const near = state.playing ? 1 / 40 : Math.max(0.6 / state.zoom, 1 / 120);
  let onBeat = false;
  for (const flag of $('ruler').querySelectorAll('.mark')) { const hit = Math.abs(flag.dataset.at - state.time) < near; flag.classList.toggle('on', hit); onBeat ||= hit; }
  head.classList.toggle('beat', onBeat);
  // keyframes swell the way they do under a mouse, again only on their own frame (by time, so pixel rounding cannot miss)
  for (const clip of $('rows').querySelectorAll('.clip')) {
    const start = project.layers.find(l => l.id === clip.dataset.id)?.start ?? 0;
    for (const key of clip.querySelectorAll('u')) key.classList.toggle('under', !head.hidden && Math.abs(start + Number(key.dataset.t) - state.time) < near);
  }
}

/**
 * What an edge at one of `times` should lock onto. Other clips' edges win over the playhead and markers, so clips
 * butt together with no black frame between them. Returns the shift and the exact time locked to, or null.
 */
function magnet(times, edges, loose, reach = 10) {
  for (const targets of [edges, loose]) {
    let best = null;
    for (const t of times) for (const o of targets) if (Math.abs(o - t) * state.zoom < reach && (!best || Math.abs(o - t) < Math.abs(best.by))) best = { by: o - t, to: o, from: t };
    if (best) return best;
  }
  return null;
}

let touching = false; // a long touch is a pick-up, not a right click
function drag(e, l, clip, app) {
  touching = e.pointerType === 'touch';
  e.preventDefault(); document.activeElement?.blur();
  const mode = e.target.tagName === 'EM' ? e.target.className : 'move';
  const from = { x: e.clientX, start: l.start, dur: l.dur, inPoint: l.inPoint };
  const a = assets.get(l.assetId), timed = a && a.kind !== 'image';
  const list = e.target.tagName === 'U' && shownTracks(l); // read before selecting: what is on screen is what moves
  state.selected = l.id;
  if (list) return pressKey(e, l, list, e.target, app);
  let moved = false, held = false;
  // Holding still picks the clip up: drag it from there, or let go without moving for the layer menu.
  const hold = mode === 'move' && setTimeout(() => { held = true; clip.classList.add('dragging'); navigator.vibrate?.(15); }, 450);
  const info = $('triminfo');
  const readout = () => {
    const time = v => v.toFixed(2);
    info.textContent = `Start ${time(l.start)}   End ${time(l.start + l.dur)}   Duration ${time(l.dur)}\nIn ${time(l.inPoint)}   Out ${time(l.inPoint + l.dur * speedOf(l))}   Change ${l.dur >= from.dur ? '+' : ''}${time(mode === 'move' ? l.start - from.start : l.dur - from.dur)}`;
    info.hidden = false;
  };
  const members = l.group ? childrenOf(l).map(c => ({ c, start: c.start })) : [];
  const edges = [0, ...project.layers.filter(o => o !== l).flatMap(o => [o.start, o.start + o.dur])], loose = [state.time, ...allMarkers()];
  const y = e.clientY;
  clip.setPointerCapture(e.pointerId);
  holding = true;
  // Holding a clip near either side scrolls the timeline along with it.
  const scroller = $('scroller'), scrolled = scroller.scrollLeft;
  let last = null, frame = 0;
  const follow = () => {
    frame = 0;
    const box = scroller.getBoundingClientRect(), push = last.clientX > box.right - 40 ? 8 : last.clientX < box.left + 40 ? -8 : 0;
    if (!push) return;
    const was = scroller.scrollLeft;
    if (push > 0) $('tl').style.width = `${Math.max($('tl').offsetWidth, was + scroller.clientWidth + 200)}px`; // room to keep going
    scroller.scrollLeft = was + push;
    if (scroller.scrollLeft !== was) { apply(last); frame = requestAnimationFrame(follow); }
  };
  const apply = ev => {
    const px = ev.clientX - from.x + scroller.scrollLeft - scrolled, py = ev.clientY - y;
    if (!moved) { if (Math.hypot(px, py) < (e.pointerType === 'touch' ? 8 : 4)) return; moved = true; clearTimeout(hold); app.pause(); app.snapshot(); clip.classList.add('dragging'); }
    let d = px / state.zoom;
    // A locked edge takes the target time exactly; only free drags are rounded to the 1/120s grid.
    const longest = timed ? a.duration : 600;
    if (mode === 'move') {
      // The red playhead pulls hardest, so a clip is easy to drop exactly on it.
      const start = from.start + d, hit = magnet([start, start + l.dur], [state.time], [], 14) ?? magnet([start, start + l.dur], edges, loose);
      clip.classList.toggle('atplayhead', !!hit && hit.to === state.time);
      l.start = Math.max(0, !hit ? snap(start) : hit.from === start ? hit.to : hit.to - l.dur);
      clip.style.transform = Math.abs(py) > 16 ? `translateY(${py}px)` : '';
      for (const m of members) { m.c.start = Math.max(0, m.start + l.start - from.start); const el = $('rows').querySelector(`[data-id="${m.c.id}"]`); if (el) el.style.left = `${m.c.start * state.zoom}px`; }
    } else if (mode === 'r') {
      const end = from.start + from.dur + d, hit = magnet([end], edges, loose);
      l.dur = Math.min(timed ? (longest - l.inPoint) / speedOf(l) : longest, Math.max(0.1, hit ? hit.to - l.start : snap(end - l.start)));
    } else {
      const edge = from.start + d, hit = magnet([edge], edges, loose);
      d = hit ? hit.to - from.start : snap(edge) - from.start;
      // Dragging the left edge out reveals earlier footage. With no room left before 0s, the clip grows to the right instead.
      const back = timed ? from.inPoint / speedOf(l) : longest - from.dur;
      d = Math.max(-back, Math.min(from.dur - 0.1, d));
      l.start = Math.max(0, from.start + d); l.dur = from.dur - d; if (timed) l.inPoint = from.inPoint + d * speedOf(l);
    }
    clip.style.left = `${l.start * state.zoom}px`; clip.style.width = `${Math.max(24, l.dur * state.zoom)}px`;
    app.redraw(); readout();
  };
  clip.onpointermove = ev => { last = ev; apply(ev); if (moved && !frame) frame = requestAnimationFrame(follow); };
  clip.onpointerup = clip.onpointercancel = ev => {
    cancelAnimationFrame(frame); clearTimeout(hold); clip.onpointermove = null; info.hidden = true; holding = false;
    // dropped on another layer's row: take its place in the stack
    if (moved && mode === 'move' && Math.abs(ev.clientY - y) > 16) {
      const rows = [...$('rows').querySelectorAll('.row')], over = rows.findIndex(r => { const box = r.getBoundingClientRect(); return ev.clientY >= box.top && ev.clientY < box.bottom; });
      const to = over >= 0 ? project.layers.length - 1 - over : ev.clientY < y ? project.layers.length - 1 : 0;
      project.layers.splice(project.layers.indexOf(l), 1); project.layers.splice(to, 0, l);
    }
    app.refresh();
    if (held && !moved && ev.type === 'pointerup') setTimeout(() => layerMenu(l, app, ev.clientX, ev.clientY));
  };
}

export function bindScrub(app) {
  const scroller = $('scroller'), head = $('playhead');
  const timeAt = x => Math.min(span(), Math.max(0, (x - scroller.getBoundingClientRect().left + scroller.scrollLeft - PAD) / state.zoom));
  /** Drag the playhead (from its knob or the ruler); near an edge the view follows. */
  const scrub = (el, jumpNow, tap) => e => {
    document.activeElement?.blur(); app.pause(); e.preventDefault();
    const from = { x: e.clientX, grab: jumpNow ? 0 : state.time - timeAt(e.clientX) };
    let moved = false;
    if (jumpNow) app.seek(timeAt(e.clientX));
    el.setPointerCapture(e.pointerId);
    el.onpointermove = ev => {
      if (Math.abs(ev.clientX - from.x) > 3) moved = true;
      if (!moved) return;
      holding = true;
      const box = scroller.getBoundingClientRect();
      if (ev.clientX > box.right - 28) scroller.scrollLeft += 14; else if (ev.clientX < box.left + 28) scroller.scrollLeft -= 14;
      app.seek(Math.max(0, timeAt(ev.clientX) + from.grab));
    };
    el.onpointerup = el.onpointercancel = ev => { el.onpointermove = null; holding = false; drawPlayhead(); if (!moved && ev.type === 'pointerup') tap?.(); };
  };
  $('ruler').onpointerdown = scrub($('ruler'), true);
  head.querySelector('b').onpointerdown = scrub(head.querySelector('b'), false, () => app.toggleMarker()); // the time pill: tap drops a marker, hold and drag moves the playhead
  // Empty track space: a tap deselects and leaves the playhead where it is (only the ruler, the playhead and a phone
  // swipe move it). A mouse drag pans the view; fingers pan it natively.
  let press = null;
  $('tl').onpointerdown = e => {
    press = null;
    if (e.button !== 0 || e.target.closest('.clip, .key, .eye, #ruler')) return;
    document.activeElement?.blur();
    const from = press = { x: e.clientX, y: e.clientY, left: scroller.scrollLeft, mouse: e.pointerType === 'mouse', dragged: false };
    if (!from.mouse) return;
    const move = ev => { if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) >= 6) from.dragged = true; if (from.dragged) scroller.scrollLeft = from.left - (ev.clientX - from.x); };
    const done = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', done); removeEventListener('pointercancel', done); };
    addEventListener('pointermove', move); addEventListener('pointerup', done); addEventListener('pointercancel', done);
  };
  // "click" rather than a pixel count on pointerup: a finger tap that wobbles is still a tap, and a swipe never clicks
  $('tl').onclick = () => {
    const tap = press && !press.dragged; press = null;
    if (tap && state.selected) { state.selected = null; app.refresh(); }
  };
  // Swiping the phone timeline moves through the video.
  scroller.onscroll = () => {
    // our own scrolling reports back a frame late: it must not undo a jump made in between
    const ours = placed !== null && Math.abs(scroller.scrollLeft - placed) < 0.5;
    if (!ours) placed = null;
    if (!ours && !wide.matches && !holding && !state.playing) { const time = scroller.scrollLeft / state.zoom; if (Math.abs(time - state.time) * state.zoom > 1.5) app.seek(time); }
    drawPlayhead();
  };
  scroller.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); state.zoom = Math.min(300, Math.max(20, state.zoom * Math.exp(-e.deltaY / 200))); $('zoom').value = state.zoom; drawTimeline(app);
  }, { passive: false });
  // two fingers zoom the timeline
  let pinch = null;
  const gap = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  scroller.addEventListener('touchstart', e => {
    if (e.touches.length !== 2) return;
    pinch = { gap: gap(e), zoom: state.zoom };
    holding = true;
    // Redrawing replaces the rows under the fingers, so listen on the touched elements themselves: they keep getting the events.
    const targets = [...new Set([...e.touches].map(t => t.target))];
    const move = ev => { if (!pinch || ev.touches.length !== 2) return; ev.preventDefault(); ev.stopPropagation(); state.zoom = Math.min(300, Math.max(20, pinch.zoom * gap(ev) / pinch.gap)); $('zoom').value = state.zoom; drawTimeline(app); };
    const end = ev => { if (ev.touches.length) return; pinch = null; holding = false; for (const t of targets) { t.removeEventListener('touchmove', move); t.removeEventListener('touchend', end); t.removeEventListener('touchcancel', end); } drawPlayhead(); };
    for (const t of targets) { t.addEventListener('touchmove', move, { passive: false }); t.addEventListener('touchend', end); t.addEventListener('touchcancel', end); }
  }, { passive: true });
  new ResizeObserver(() => { drawTimeline(app); app.redraw(); }).observe(scroller);
}
