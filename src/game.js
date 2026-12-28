// "Orb Hop", a tiny tap-to-fly game for the export screen. It lives in its own worker with its own canvas, so it
// draws beside the export instead of inside it: no work on the export's thread beyond passing on the taps.
import { h } from './inspector.js';

const WORKER = `
const W = 260, H = 180, R = 9, GAP = 62, SPEED = 85;
let g, y, v, pipes, score, best = 0, state = 'ready', last = 0, wait = 0, timer = 0;
const reset = () => { y = H / 2; v = 0; score = 0; pipes = [{ x: W + 30, gap: 60, done: false }]; };
function flap() {
  if (state === 'over' && performance.now() < wait) return;
  if (state !== 'play') { reset(); state = 'play'; last = performance.now(); clearInterval(timer); timer = setInterval(step, 33); }
  v = -175;
}
function step() {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  v += 520 * dt; y += v * dt;
  for (const p of pipes) {
    p.x -= SPEED * dt;
    if (!p.done && p.x + 24 < 50 - R) { p.done = true; score++; }
    if (p.x < 50 + R - 2 && p.x + 24 > 50 - R + 2 && (y - R + 2 < p.gap - GAP / 2 || y + R - 2 > p.gap + GAP / 2)) over();
  }
  if (pipes[pipes.length - 1].x < W - 130) pipes.push({ x: W, gap: 45 + Math.random() * (H - 100), done: false });
  if (pipes[0].x < -30) pipes.shift();
  if (y > H - R - 6 || y < R) over();
  draw();
}
function over() { if (state !== 'play') return; state = 'over'; best = Math.max(best, score); wait = performance.now() + 500; clearInterval(timer); postMessage(best); }
function box(x, y, w, h, r, c) { g.fillStyle = c; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); }
function draw() {
  g.fillStyle = '#111f30'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#3f648f'; for (const [sx, sy] of [[30, 24], [96, 58], [150, 18], [214, 44], [242, 110], [70, 128]]) g.fillRect(sx, sy, 2, 2);
  for (const p of pipes) for (const [top, len] of [[-8, p.gap - GAP / 2 + 8], [p.gap + GAP / 2, H]]) { box(p.x, top, 24, len, 7, '#5ca1f0'); box(p.x + 4, top + 4, 4, Math.max(0, len - 8), 2, '#8bc1ff'); }
  g.fillStyle = '#2f8fff'; g.fillRect(0, H - 5, W, 5);
  g.save(); g.translate(50, y); g.rotate(Math.max(-0.45, Math.min(0.7, v / 420)));
  g.fillStyle = '#2f8fff'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
  box(-12, v < 0 ? 0 : -5, 10, 6, 3, '#2f8fff');
  g.fillStyle = '#fff'; g.beginPath(); g.arc(3.5, -2.5, 3.2, 0, 7); g.fill();
  g.fillStyle = '#0b0d12'; g.beginPath(); g.arc(4.4, -2.3, 1.5, 0, 7); g.fill();
  g.restore();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 18px system-ui'; g.fillText(score, W / 2, 24);
  if (state !== 'play') { g.font = '600 12px system-ui'; g.fillText(state === 'over' ? 'Best ' + best + '. Tap to try again' : 'Tap to fly while you wait', W / 2, H - 22); }
}
onmessage = e => {
  if (e.data === 'tap') return flap();
  if (e.data === 'stop') { clearInterval(timer); return close(); }
  const c = e.data.canvas, k = e.data.scale; c.width = W * k; c.height = H * k; g = c.getContext('2d'); g.scale(k, k); reset(); draw();
};`;

/** A game to put on the export screen, or null where a browser cannot run one off the main thread. */
export function exportGame() {
  if (typeof Worker === 'undefined' || !HTMLCanvasElement.prototype.transferControlToOffscreen) return null;
  try {
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })), worker = new Worker(url);
    const canvas = h('canvas', { class: 'minigame', tabindex: 0, 'aria-label': 'Mini game: tap or press Space to fly' });
    const off = canvas.transferControlToOffscreen();
    worker.postMessage({ canvas: off, scale: Math.min(2, devicePixelRatio || 1) }, [off]);
    let playedAt = 0;
    const tap = e => { e.preventDefault(); e.stopPropagation(); playedAt = performance.now(); worker.postMessage('tap'); };
    const key = e => { if (e.code === 'Space' || e.code === 'ArrowUp') { if (!e.repeat) tap(e); else e.preventDefault(); } };
    canvas.addEventListener('pointerdown', tap);
    addEventListener('keydown', key, true);
    return {
      el: canvas,
      /** Someone is playing: the export should hand the thread back often enough for taps to get through. */
      busy: () => performance.now() - playedAt < 4000,
      stop() { removeEventListener('keydown', key, true); worker.postMessage('stop'); URL.revokeObjectURL(url); },
    };
  } catch { return null; }
}
