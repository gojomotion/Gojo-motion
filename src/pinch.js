// Two fingers on the preview resize the selected clip, and nothing else. On a PC, Ctrl + wheel still zooms the preview
// (the video itself is untouched by that).
import { h } from './inspector.js';

export let pinching = false;
export function bindPreview(stage, view, redraw, resize) {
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
  const gap = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  stage.addEventListener('touchstart', e => { if (e.touches.length === 2) { pinching = true; start = { gap: gap(e) || 1, clip: resize() }; } }, { passive: true });
  stage.addEventListener('touchmove', e => {
    if (e.touches.length !== 2) return;
    e.preventDefault(); // never the page or the preview
    start?.clip?.to(gap(e) / start.gap);
  }, { passive: false });
  for (const end of ['touchend', 'touchcancel']) stage.addEventListener(end, e => {
    if (!e.touches.length) pinching = false;
    if (e.touches.length < 2 && start) { start.clip?.done(); start = null; }
  });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    const r = stage.getBoundingClientRect(), px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
    if (!e.ctrlKey && !e.metaKey) return set(zoom, x - e.deltaX, y - e.deltaY);
    const k = Math.min(8, Math.max(0.5, zoom * Math.exp(-e.deltaY / 200))) / zoom;
    set(zoom * k, px - (px - x) * k, py - (py - y) * k);
  }, { passive: false });
}
