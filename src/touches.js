// Phones: a dot under every finger, so a screen recording shows what was tapped.
export function showTouches() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  addEventListener('touchstart', e => {
    for (const t of e.changedTouches) follow(t, e.target);
  }, { capture: true, passive: true });
}
function follow(first, target) {
  const dot = document.createElement('i');
  dot.className = 'touchdot'; dot.setAttribute('aria-hidden', 'true');
  (target.closest?.('dialog[open]') ?? document.body).append(dot); // an open dialog sits above everything else
  let off = null;
  const place = t => {
    dot.style.left = `${t.clientX - (off?.x ?? 0)}px`; dot.style.top = `${t.clientY - (off?.y ?? 0)}px`;
    if (off) return;
    const r = dot.getBoundingClientRect(); // a moved parent shifts "fixed": measure once and take it out
    off = { x: r.left + r.width / 2 - t.clientX, y: r.top + r.height / 2 - t.clientY }; place(t);
  };
  place(first);
  const mine = e => [...e.changedTouches].find(t => t.identifier === first.identifier);
  const move = e => { const t = mine(e); if (t) place(t); };
  const end = e => {
    if (e && !mine(e)) return;
    for (const [type, fn] of [['touchmove', move], ['touchend', end], ['touchcancel', end]]) target.removeEventListener(type, fn);
    clearTimeout(stuck); dot.classList.add('gone'); setTimeout(() => dot.remove(), 300);
  };
  // listen on the touched element itself: it keeps getting the events even when the timeline redraws under the finger
  for (const [type, fn] of [['touchmove', move], ['touchend', end], ['touchcancel', end]]) target.addEventListener(type, fn, { passive: true });
  const stuck = setTimeout(() => end(), 15000);
}
