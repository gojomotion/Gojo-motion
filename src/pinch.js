// Preview Pan and Zoom: two fingers (or Ctrl + wheel) zoom and slide the preview. The video itself is untouched.
import { h } from './inspector.js';

export let pinching = false;
export function bindPreview(stage, view, redraw) {
  let zoom = 1, x = 0, y = 0, start = null;
  const chip = h('button', { id: 'viewzoom', hidden: '', title: 'Fit the preview again', onclick: () => set(1, 0, 0), onpointerdown: e => e.stopPropagation() });
  stage.append(chip);
  function set(k, dx, dy) {
    zoom = Math.min(8, Math.max(0.5, k));
    if (Math.abs(zoom - 1) < 0.04) { zoom = 1; dx = dy = 0; }
    x = dx; y = dy;
    view.style.transform = zoom === 1 ? '' : `translate(${x}px,${y}px) scale(${zoom})`;
    chip.hidden = zoom === 1; chip.textContent = `🔍 ${Math.round(zoom * 100)}% ✕`;
    redraw();
  }
  // fingers relative to the middle of the stage, which is where the unzoomed preview is centred
  const fingers = e => {
    const r = stage.getBoundingClientRect(), [a, b] = e.touches;
    return { gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2 - r.left - r.width / 2, y: (a.clientY + b.clientY) / 2 - r.top - r.height / 2 };
  };
  stage.addEventListener('touchstart', e => { if (e.touches.length === 2) { pinching = true; start = { ...fingers(e), zoom, vx: x, vy: y }; } }, { passive: true });
  stage.addEventListener('touchmove', e => {
    if (!start || e.touches.length !== 2) return;
    e.preventDefault();
    const now = fingers(e), k = Math.min(8, Math.max(0.5, start.zoom * now.gap / start.gap)) / start.zoom;
    set(start.zoom * k, now.x - (start.x - start.vx) * k, now.y - (start.y - start.vy) * k);
  }, { passive: false });
  for (const end of ['touchend', 'touchcancel']) stage.addEventListener(end, e => { if (!e.touches.length) pinching = false; if (e.touches.length < 2) start = null; });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    const r = stage.getBoundingClientRect(), px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
    if (!e.ctrlKey && !e.metaKey) return set(zoom, x - e.deltaX, y - e.deltaY);
    const k = Math.min(8, Math.max(0.5, zoom * Math.exp(-e.deltaY / 200))) / zoom;
    set(zoom * k, px - (px - x) * k, py - (py - y) * k);
  }, { passive: false });
}
