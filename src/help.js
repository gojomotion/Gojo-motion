// The controls guide: shown on first launch, and any time from Projects or File.
const SEEN = 'gojo-motion-seen-controls';
const SECTIONS = [
  ['Get started', ['+ Add: video, photo, music, text, shape, null object or effects layer', 'Tap a clip to open its tools. Tap blank timeline to let go of it', 'Export is top right']],
  ['Timeline', ['Drag the pink playhead or the time ruler to scrub', 'Drag a clip to move it, its ends to trim, up or down to restack', 'Hold or right-click a clip: duplicate, copy, paste, presets', '✂ Split cuts at the playhead. ⚑ drops a marker. Clips snap to markers']],
  ['Keyframes', ['◆ keys position, size, rotation and opacity at the playhead', 'Move the playhead, then drag the picture or change a value', 'Diamonds on the clip: drag to retime, hold to delete. Inside a tool you see only its keyframes, outside you see them all']],
  ['Groups', ['☰ Layers: hold a layer, tap more, then Group', 'Parent a layer to a null object to move several together']],
  ['Keyboard', ['Space play, ← → one frame, Home / End start and end, , . markers', 'S split, K keyframe, M marker, Delete remove', 'Ctrl+C / Ctrl+V copy and paste a layer (also across projects)', 'Ctrl+Z undo, Ctrl+Y redo, Ctrl+S save a project file']],
];
export function showControls() {
  const box = document.getElementById('modal'), el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  const done = Object.assign(el('button', 'Got it'), { className: 'primary', onclick: () => box.close() });
  const body = SECTIONS.filter(([title]) => title !== 'Keyboard' || matchMedia('(pointer:fine)').matches).flatMap(([title, lines]) => { const list = document.createElement('ul'); list.append(...lines.map(l => el('li', l))); return [el('h3', title), list]; });
  const actions = document.createElement('div'); actions.className = 'actions'; actions.append(done);
  box.replaceChildren(el('h2', 'Controls'), ...body, actions);
  box.showModal(); box.scrollTop = 0;
}
export function firstLaunch() {
  try { if (localStorage.getItem(SEEN)) return; localStorage.setItem(SEEN, '1'); } catch { return; }
  showControls();
}
