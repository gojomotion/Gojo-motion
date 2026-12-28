// Easing graph for one keyframe: the curve from this keyframe to the next, with two draggable bezier handles.
import { BEZIERS, easeFn, bounceOf } from './model.js';
import { h } from './inspector.js';

let copied = null;
const pointsOf = e => (Array.isArray(e) ? e : BEZIERS[e]);
const overshoots = p => !!p && (p[1] < 0 || p[1] > 1 || p[3] < 0 || p[3] > 1);
/** Overshoot on/off, invert, copy and paste for the curve being edited. ease() reads it, apply(e) writes it. */
export function curveTools({ ease, apply, begin, toast }) {
  const set = e => { begin(); apply(e); refresh(); };
  const over = h('button', { 'data-curve': 'overshoot', title: 'Let the curve swing past its target' }, 'Overshoot');
  over.onclick = () => {
    const [a, b, c, d] = pointsOf(ease()) ?? BEZIERS.smooth, clamp = v => Math.min(1, Math.max(0, v));
    set(overshoots([a, b, c, d]) ? [a, clamp(b), c, clamp(d)] : [a, b, c, 1.45]);
  };
  const invert = h('button', { 'data-curve': 'invert', onclick: () => {
    const p = pointsOf(ease());
    if (!p) return toast('Bounce and hold cannot be inverted.');
    set([1 - p[2], 1 - p[3], 1 - p[0], 1 - p[1]].map(v => Math.round(v * 100) / 100));
  } }, 'Invert');
  const copy = h('button', { 'data-curve': 'copy', onclick: () => { copied = structuredClone(ease()); toast('Curve copied. Open another graph and tap Paste.'); refresh(); } }, 'Copy');
  const paste = h('button', { 'data-curve': 'paste', onclick: () => set(structuredClone(copied)) }, 'Paste');
  function refresh() {
    const on = overshoots(pointsOf(ease()));
    over.classList.toggle('on', on); over.setAttribute('aria-pressed', String(on)); paste.disabled = copied === null;
  }
  return { el: h('div', { class: 'curvetools' }, over, invert, copy, paste), refresh };
}

const SIZE = 240, PAD = 50; // room above and below for overshoot
const X = x => 10 + x * (SIZE - 20);
const Y = y => PAD + (1 - y) * (SIZE - 2 * PAD);

export function easeGraph({ get, set, begin, at }) {
  const canvas = h('canvas', { width: SIZE, height: SIZE, class: 'graph', 'aria-label': 'Easing curve. Drag the two handles.' });
  const g = canvas.getContext('2d');
  const points = () => { const e = get(); return Array.isArray(e) ? e : BEZIERS[e] ?? [1 / 3, 1 / 3, 2 / 3, 2 / 3]; };
  let sx = 1, sy = 1; // drawing units to pixels: the graph stretches to its box, so dots and text are squared up again
  const dot = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, r / sx, r / sy, 0, 0, 7); g.fill(); };
  const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  const RAIL = Y(0) + 24, MOST = 8;
  const railX = n => X((n - 1) / (MOST - 1));
  const peak = ({ count, height }) => { // the top of the first rebound
    let total = 1;
    for (let i = 1; i <= count; i++) total += 2 * Math.sqrt(height ** i);
    return [X((1 + Math.sqrt(height)) / total), Y(1 - height)];
  };
  function draw() {
    const w = canvas.clientWidth || SIZE, tall = canvas.clientHeight || SIZE;
    if (canvas.width !== w || canvas.height !== tall) { canvas.width = w; canvas.height = tall; }
    sx = w / SIZE; sy = tall / SIZE; g.setTransform(sx, 0, 0, sy, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    g.fillStyle = '#2b3138'; g.fillRect(0, 0, SIZE, SIZE);
    g.strokeStyle = '#59636d'; g.lineWidth = 1; g.setLineDash([3, 4]);
    g.strokeRect(X(0), Y(1), X(1) - X(0), Y(0) - Y(1));
    const now = at?.(); if (now !== undefined) { g.strokeStyle = '#fff'; line(X(now), Y(1), X(now), Y(0)); } // where the playhead is
    g.setLineDash([]);
    const [a, b, c, d] = points(), f = easeFn(get());
    g.strokeStyle = '#21e6a3'; g.lineWidth = 3; g.beginPath();
    for (let i = 0; i <= 300; i++) g.lineTo(X(i / 300), Y(i === 300 ? 1 : f(i / 300)));
    g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 3;
    if (Array.isArray(get()) || BEZIERS[get()]) for (const [px, py, from] of [[a, b, [0, 0]], [c, d, [1, 1]]]) { line(X(from[0]), Y(from[1]), X(px), Y(py)); dot(X(px), Y(py), 9, '#fff'); }
    dot(X(0), Y(0), 5, '#21e6a3'); dot(X(1), Y(1), 5, '#21e6a3');
    const shaped = bounceOf(get());
    if (shaped) { // one dot on the first rebound (how high), one on the rail below (how many)
      const [x, y] = peak(shaped);
      g.strokeStyle = '#59636d'; g.lineWidth = 3; line(X(0), RAIL, X(1), RAIL);
      dot(x, y, 10, '#fff'); dot(railX(shaped.count), RAIL, 10, '#fff');
    }
    g.fillStyle = '#9aa5b1'; g.font = '600 10px system-ui'; g.textAlign = 'center';
    g.save(); g.translate(SIZE / 2, SIZE - 8); g.scale(1 / sx, 1 / sy);
    g.fillText(shaped ? `${shaped.count} BOUNCE${shaped.count === 1 ? '' : 'S'}: DRAG THE DOTS` : 'CUBIC BEZIER EASING', 0, 0);
    g.restore();
  }
  canvas.onpointerdown = e => {
    e.preventDefault();
    const at = ev => { const r = canvas.getBoundingClientRect(); return [((ev.clientX - r.left) / r.width) * SIZE, ((ev.clientY - r.top) / r.height) * SIZE]; };
    const [mx, my] = at(e), b = bounceOf(get());
    if (b) {
      const counting = my > Y(0) + 8;
      const move = ev => {
        const [x, y] = at(ev);
        if (counting) b.count = Math.round(Math.min(1, Math.max(0, (x - 10) / (SIZE - 20))) * (MOST - 1)) + 1;
        else b.height = Math.round(Math.min(0.8, Math.max(0.05, (y - PAD) / (SIZE - 2 * PAD))) * 100) / 100;
        set(`bounce:${b.count}:${b.height}`); draw();
      };
      begin(); canvas.setPointerCapture(e.pointerId); move(e);
      canvas.onpointermove = move;
      canvas.onpointerup = canvas.onpointercancel = () => (canvas.onpointermove = null);
      return;
    }
    const p = [...points()];
    const handle = Math.hypot(mx - X(p[0]), my - Y(p[1])) < Math.hypot(mx - X(p[2]), my - Y(p[3])) ? 0 : 2;
    const free = overshoots(p); // handles leave the box only while overshoot is on
    begin(); canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = ev => {
      const [x, y] = at(ev);
      p[handle] = Math.round(Math.min(1, Math.max(0, (x - 10) / (SIZE - 20))) * 100) / 100;
      p[handle + 1] = Math.round(Math.min(free ? 1.5 : 1, Math.max(free ? -0.5 : 0, 1 - (y - PAD) / (SIZE - 2 * PAD))) * 100) / 100;
      set([...p]); draw();
    };
    canvas.onpointerup = canvas.onpointercancel = () => (canvas.onpointermove = null);
  };
  new ResizeObserver(() => canvas.clientWidth && draw()).observe(canvas);
  return { el: canvas, draw };
}
