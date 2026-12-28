import { exportGame } from './game.js';
import { showTouches } from './touches.js';
import { drawLayerBar, addSheet, wide } from './am.js';
import { bindPreview, pinching } from './pinch.js';
import { onRemoteChange, start as startSync } from './sync.js';
import { RELEASE } from './site.js';
import { project, assets, state, newLayer, uid, projectEnd, activeAt, valueAt, setValue, toggleKey, keyIndex, isKeyed, TRANSFORM, isHidden, speedOf } from './model.js';
import { packProject, openProject, autosave, useThumbnail, isSaved } from './store.js';
import { showHome, homeOpen, refreshHome } from './home.js';
import { freezeFrame } from './freeze.js';
import { toggleMarker, nextMarker, previousMarker, detectBeats, audioOf } from './markers.js';
import { shapeSource } from './shapes.js';
import { importFile, elementFor, textSource, audioCtx, onFontReady, voiceFor, hushVoices, packImage } from './media.js';
import { createRenderer } from './renderer.js';
import { exportVideo, imageSource, outputSize, sourceRes } from './export.js';
import { drawInspector, syncInspector, selected, h } from './inspector.js';
import { editingPivot } from './transform.js';
import { popup, layerMenu, copyEffects, pasteEffects, hasEffects, hasLayer, copyLayer, pasteLayer , presetMenu } from './menu.js';
import { snapPosition, hideGuides } from './guides.js';
import { showControls, firstLaunch } from './help.js';
import { LANGUAGES, storedLang, setLang, startTranslating, chooseLanguage } from './i18n.js';
import { parentSpace, toWorld, removeLayers, childrenOf } from './layers.js';
import { drawTimeline, drawPlayhead, bindScrub, selectedKeys } from './timeline.js';

const $ = id => document.getElementById(id);
const renderer = createRenderer($('view'));
let PREVIEW = 720; // short side of the live preview; lowered while playback cannot keep up
let slow = 0, before = 0;

// ---- preview ----
let dirty = true, clockStart = 0;
function source(l) {
  if (l.type === 'text') return textSource(l);
  if (l.type === 'shape') return shapeSource(l);
  if (l.type === 'image') return imageSource(l);
  const el = elementFor(l, () => (dirty = true));
  return el.readyState >= 2 ? { image: el, width: el.videoWidth, height: el.videoHeight } : null;
}
// Sound plays on its own clock. Seeking a playing element to chase the picture makes it stutter and drag,
// so while one is audible the timeline follows it, and the others are only moved if they are far off.
function syncMedia(now) {
  let master = null;
  hushVoices(new Set(project.layers.map(l => l.id)));
  for (const l of project.layers) {
    if (l.type !== 'video' && l.type !== 'audio') continue;
    const el = elementFor(l, () => (dirty = true)), voice = voiceFor(l), on = activeAt(l, state.time), rate = speedOf(l), want = l.inPoint + Math.max(0, state.time - l.start) * rate;
    const volume = Math.min(1, Math.max(0, valueAt(l.volume, Math.max(0, state.time - l.start))));
    // with a sound effect on, the picture element is silent and the processed copy does the talking
    for (const [m, silent] of voice ? [[el, true], [voice, false]] : [[el, false]]) {
      if (m.playbackRate !== rate) { m.preservesPitch = false; m.playbackRate = rate; } // pitch follows speed, as in the export
      m.volume = volume;
      m.muted = silent || isHidden(l) || volume === 0;
      if (state.playing && on) {
        const drift = m.currentTime - want;
        if (m.paused) { if (Math.abs(drift) > 0.05) m.currentTime = want; m.play().catch(() => {}); }
        else if (!m.seeking && m.readyState >= 3) {
          if (Math.abs(drift) > (m.muted ? 0.25 : 0.75)) m.currentTime = want;
          else if (!m.muted && (!master || l.type === 'audio')) master = { drift: drift / rate };
        }
      } else {
        if (!m.paused) m.pause();
        const soon = state.playing && l.start > state.time && l.start - state.time < 1; // cue the next clip so it starts on time
        const at = soon ? l.inPoint : want;
        if ((on || soon) && Math.abs(m.currentTime - at) > 0.02 && !m.seeking) m.currentTime = at;
      }
    }
  }
  if (master && now) clockStart -= master.drift * 100; // ease the picture a tenth of the way to the sound each frame
}

function tick(now) {
  if (state.playing) {
    slow = now - before > 28 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 12 && PREVIEW > 360) { PREVIEW -= 180; slow = 0; }
  }
  before = now;
  if (state.playing) {
    state.time = (now - clockStart) / 1000;
    if (state.time >= projectEnd()) { state.time = 0; clockStart = now; }
    dirty = true;
  }
  if (dirty && !exporting) {
    dirty = false;
    syncMedia(now);
    renderer.render(state.time, Math.min(1, PREVIEW / Math.min(project.width, project.height)), source);
    drawPlayhead();
    placeHandle();
    $('clock').textContent = `${state.time.toFixed(2)} / ${projectEnd().toFixed(2)}`;
    syncInspector();
  }
  requestAnimationFrame(tick);
}

// ---- editing ----
const history = [], future = []; // undo and redo, as saved copies of the project
const app = {
  redraw: () => (dirty = true),
  /** A clip's length changed under the playhead: redraw the timeline, leave the panel (and the slider being dragged) alone. */
  retime() { drawTimeline(app); clockStart = performance.now() - state.time * 1000; dirty = true; },
  compose(l, fit) {
    app.pause(); app.snapshot(); l.fit = fit;
    for (const d of TRANSFORM) if (['x', 'y', 'scale', 'wide', 'tall', 'pivotX', 'pivotY'].includes(d.key) && !isKeyed(l.props[d.key])) l.props[d.key] = d.def;
    app.refresh();
  },
  presets: (l, x, y) => presetMenu(l, app, x, y),
  /** The whole clip slides over: its start to a playhead before it, its end to a playhead after it. */
  moveHere(l) {
    app.pause(); app.snapshot();
    const by = Math.max(0, state.time < l.start ? state.time : state.time - l.dur) - l.start;
    for (const x of [l, ...(l.group ? childrenOf(l) : [])]) x.start = Math.max(0, x.start + by);
    app.refresh();
  },
  extent: l => (l.type === 'null' || l.type === 'adjust' ? null : renderer.extent(l, state.time, source(l))),
  refresh() { drawTimeline(app); drawInspector($('inspector'), app); drawLayerBar(app); $('empty').hidden = project.layers.length > 0; $('undo').disabled = !history.length; $('redo').disabled = !future.length; const l = selected(); $('keyAll').hidden = !l; $('extract').hidden = !(l?.type === 'video' && assets.get(l.assetId)?.audioBuffer); dirty = true; },
  snapshot() { history.push(JSON.stringify(project)); if (history.length > 60) history.shift(); future.length = 0; $('undo').disabled = false; $('redo').disabled = true; },
  undo() { const s = history.pop(); if (s) { future.push(JSON.stringify(project)); Object.assign(project, JSON.parse(s)); app.refresh(); } },
  redo() { const s = future.pop(); if (s) { history.push(JSON.stringify(project)); Object.assign(project, JSON.parse(s)); app.refresh(); } },
  seek(t) { state.time = Math.min(t, projectEnd()); clockStart = performance.now() - state.time * 1000; dirty = true; },
  play() {
    if (!projectEnd()) return;
    audioCtx().resume();
    if (state.time >= projectEnd() - 0.02) state.time = 0;
    state.playing = true; clockStart = performance.now() - state.time * 1000; $('play').textContent = '⏸';
    syncMedia(); // inside the tap, so phones allow sound
  },
  pause() { if (state.playing) { PREVIEW = 720; slow = 0; } state.playing = false; $('play').textContent = '▶'; dirty = true; },
  toast: text => toast(text),
  move(l, d) { const i = project.layers.indexOf(l), j = i + d; if (j < 0 || j >= project.layers.length) return; app.snapshot(); project.layers.splice(i, 1); project.layers.splice(j, 0, l); app.refresh(); },
};
function addLayer(layer) { app.snapshot(); project.layers.push(layer); state.selected = layer.id; app.refresh(); }

async function addFiles(files) {
  for (const file of files) {
    if (/\.gojo$/i.test(file.name)) { await openFile(file); continue; }
    try {
      const a = await importFile(file);
      const end = Math.max(0, ...project.layers.filter(l => l.type === 'video').map(l => l.start + l.dur));
      const layer = newLayer(a.kind, { assetId: a.id, name: a.name, dur: a.kind === 'image' ? Math.max(3, projectEnd()) : a.duration, start: a.kind === 'video' ? end : 0 });
      if (a.kind === 'audio' && a.audioBuffer) layer.beats = detectBeats(a.audioBuffer); // music gets its beats marked right away
      // the first video in an untouched square project decides the canvas shape, so it is not shrunk into bars
      if (a.kind === 'video' && !project.layers.length && project.width === 1080 && project.height === 1080 && a.width && a.height && Math.abs(a.width - a.height) > 2) {
        const k = 1080 / Math.min(a.width, a.height);
        project.width = Math.round((a.width * k) / 2) * 2; project.height = Math.round((a.height * k) / 2) * 2;
        toast(`Canvas set to ${project.width}x${project.height} to match your clip.`);
        layer.fit = 'contain'; // fills the canvas it just shaped
      }
      addLayer(layer);
    } catch (e) { alert(`Could not import ${file.name}: ${e.message}`); }
  }
}

document.querySelectorAll('input[type=file]').forEach(i => (i.onchange = () => { addFiles([...i.files]); i.value = ''; }));
for (const ev of ['dragover', 'drop']) window.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop') addFiles([...e.dataTransfer.files]); });
$('play').onclick = () => (state.playing ? app.pause() : app.play());
// With a clip selected these go to its start / last frame; pressed again (or with nothing selected), the project's.
$('toStart').onclick = () => { const l = selected(); jump(l && state.time > l.start + 0.01 ? l.start : 0); };
$('toEnd').onclick = () => { const l = selected(), end = l && l.start + l.dur - 1 / 60; jump(l && state.time < end - 0.01 ? end : lastFrame()); };
// With a keyframed clip selected these step through its keyframes, otherwise through the markers.
const stepBack = () => { const k = selectedKeys(); return k.length ? k.filter(t => t < state.time - 1 / 240).pop() ?? previousMarker(state.time) : previousMarker(state.time); };
const stepOn = () => { const k = selectedKeys(); return k.length ? k.find(t => t > state.time + 1 / 240) ?? nextMarker(state.time, lastFrame()) : nextMarker(state.time, lastFrame()); };
$('prevMark').onclick = () => jump(stepBack());
$('nextMark').onclick = () => jump(stepOn());
$('prevFrame').onclick = () => jump(Math.max(0, (Math.round(state.time * 60) - 1) / 60));
$('nextFrame').onclick = () => jump((Math.round(state.time * 60) + 1) / 60);
const lastFrame = () => Math.max(0, projectEnd() - 1 / 60); // the very end itself is past the last picture
function jump(t) { app.pause(); app.seek(t); }
app.toggleMarker = () => { app.snapshot(); const added = toggleMarker(state.time); app.refresh(); toast(added ? 'Marker added.' : 'Marker removed.'); };
$('mark').onclick = () => app.toggleMarker();
function findBeats(layer) {
  const buffer = audioOf(layer);
  if (!buffer) return toast('Select a clip that has sound.');
  app.snapshot(); layer.beats = detectBeats(buffer); app.refresh();
  toast(layer.beats.length ? `Marked ${layer.beats.length} beats.` : 'No clear beats found. Add markers by hand with ⚑.');
}
app.findBeats = findBeats;
app.extractAudio = l => {
  const volume = l.volume;
  app.snapshot(); l.volume = 0;
  const audio = newLayer('audio', { assetId: l.assetId, name: `Audio from ${l.name}`, start: l.start, dur: l.dur, inPoint: l.inPoint, speed: speedOf(l), volume: structuredClone(volume), voice: l.voice, voiceAmount: l.voiceAmount });
  project.layers.splice(project.layers.indexOf(l), 0, audio); state.selected = audio.id; app.refresh();
};
$('extract').onclick = () => {
  const sounding = l => l?.type === 'video' && audioOf(l) && l.volume !== 0;
  const l = sounding(selected()) ? selected() : project.layers.find(sounding);
  if (!l) return toast(project.layers.some(x => x.type === 'video') ? 'That video has no sound to extract.' : 'Import a video first.');
  app.pause(); app.extractAudio(l); toast('Sound is now on its own track. The video is muted.');
};
app.importFont = (l, file) => {
  if (file.size > 5e6) return toast('That font file is over 5 MB.');
  const name = file.name.replace(/\.[^.]+$/, '').replace(/[^\w -]/g, ' ').trim() || 'My font', reader = new FileReader();
  reader.onload = async () => {
    try { await new FontFace(name, `url(${reader.result})`).load(); } catch { return toast('That file is not a font this app can read.'); }
    app.snapshot(); project.fonts = { ...project.fonts, [name]: reader.result }; l.font = name; app.refresh(); toast(`Font added: ${name}`);
  };
  reader.readAsDataURL(file);
};
onFontReady(() => (dirty = true));
app.hasEffects = hasEffects; app.copyEffects = l => copyEffects(app, l); app.pasteEffects = l => pasteEffects(app, l);
const press = id => () => $(id).click();
const under$ = b => { const r = b.getBoundingClientRect(); return [r.left, r.bottom + 4]; };
$('tl').oncontextmenu = e => { if (!hasLayer() || e.target.closest('.clip, .lane, .key, .eye')) return; e.preventDefault(); popup([['Paste copied layer', () => pasteLayer(app)]], e.clientX, e.clientY); };
$('addMenu').onclick = () => popup([hasLayer() && ['Paste copied layer', () => pasteLayer(app)], ['Video, photo or music', press('import')], ['Text', press('addText')], ['Shape', press('addShape')], ['Effects layer', press('addAdjust')], ['Null object', press('addNull')]], ...under$($('addMenu')));
$('moreMenu').onclick = () => {
  const l = selected();
  popup([['Find beats', press('beats')], ['Freeze frame', press('freeze')], l && ['Delete clip', press('del')],
    l && ['Layer menu…', () => layerMenu(l, app, ...under$($('moreMenu')))]], ...under$($('moreMenu')));
};
$('beats').onclick = () => findBeats(audioOf(selected()) ? selected() : project.layers.find(l => l.type === 'audio') ?? selected());
$('undo').onclick = () => app.undo();
$('redo').onclick = () => app.redo();
$('zoom').oninput = e => { state.zoom = +e.target.value; drawTimeline(app); drawPlayhead(); };
for (const [id, by] of [['zoomOut', 0.8], ['zoomIn', 1.25]]) $(id).onclick = () => { state.zoom = Math.min(300, Math.max(20, Math.round(state.zoom * by))); $('zoom').value = state.zoom; drawTimeline(app); drawPlayhead(); };
$('addText').onclick = () => addLayer(newLayer('text', { name: 'Text', text: 'GOJO', color: '#ffffff', size: Math.round(Math.min(160, project.width * 0.22)), start: state.time, dur: Math.max(2, projectEnd() - state.time) }));
$('addShape').onclick = () => addLayer(newLayer('shape', { name: 'Shape', shape: 'circle', color: '#8b5cf6', w: 500, h: 500, outline: 0, start: state.time, dur: Math.max(2, projectEnd() - state.time) }));
$('addNull').onclick = () => addLayer(newLayer('null', { name: `Null ${1 + Math.max(0, ...project.layers.map(l => +(/^Null (\d+)/.exec(l.name)?.[1] ?? 0)))}`, start: state.time, dur: Math.max(2, projectEnd() - state.time) }));
$('layersBtn').onclick = () => { state.selected = null; app.refresh(); $('inspector').scrollTop = 0; };
$('addAdjust').onclick = () => addLayer(newLayer('adjust', { name: 'FX layer', start: state.time, dur: Math.max(1, projectEnd() - state.time || 3) }));
$('del').onclick = () => { const l = selected(); if (!l) return; app.pause(); app.snapshot(); removeLayers([l]); state.selected = null; app.refresh(); };
$('dup').onclick = () => { const l = selected(); if (l) addLayer({ ...structuredClone(l), id: uid() }); };
const under = l => l && state.time - l.start > 0.01 && l.start + l.dur - state.time > 0.01;
// keyframe times are relative to the clip's start, so they move when the start does
const shiftKeys = (l, by) => [l.volume, ...Object.values(l.props), ...l.effects.flatMap(f => Object.values(f.params))].filter(isKeyed).forEach(p => p.keys.forEach(k => (k.t -= by)));
/** side 'start' removes what is before the playhead, 'end' what is after it. */
app.trim = side => {
  const l = selected();
  if (!l) return;
  const at = state.time - l.start, asset = assets.get(l.assetId), timed = asset && asset.kind !== 'image';
  // Inside the clip this cuts. Past an end it stretches the clip out to the playhead, as far as the footage goes.
  if (!under(l) && !(side === 'end' ? at > l.dur : at < 0)) return toast('Move the playhead off this edge first.');
  app.pause(); app.snapshot();
  if (timed && (side === 'end' ? l.dur >= (asset.duration - l.inPoint) / speedOf(l) - 1e-3 && at > l.dur : at < 0 && l.inPoint < 1e-3)) toast('No more footage on that side. Use Move here, or Speed.');
  if (side === 'end') l.dur = timed ? Math.min(at, (asset.duration - l.inPoint) / speedOf(l)) : at;
  else { const by = timed ? Math.max(at, -l.inPoint / speedOf(l)) : at; shiftKeys(l, by); l.start += by; if (timed) l.inPoint += by * speedOf(l); l.dur -= by; }
  app.refresh();
};
$('split').onclick = () => {
  // the selected clip if the playhead is on it, otherwise the front-most clip there
  const l = under(selected()) ? selected() : [...project.layers].reverse().find(under);
  if (!l) return toast('Put the playhead over a clip, then tap Cut.');
  const at = state.time - l.start;
  app.pause(); app.snapshot();
  const b = { ...structuredClone(l), id: uid(), start: state.time, dur: l.dur - at, inPoint: l.inPoint + at * speedOf(l) };
  shiftKeys(b, at);
  l.dur = at;
  project.layers.splice(project.layers.indexOf(l) + 1, 0, b); state.selected = b.id; app.refresh();
};
window.addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]),textarea,select') || $('modal').open || $('library').open || homeOpen()) return;
  if (e.code === 'Space') { e.preventDefault(); document.activeElement?.blur(); $('play').click(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') $('del').click();
  else if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveProject(); }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'c') { const l = selected(); if (l) copyLayer(app, l); }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'v') pasteLayer(app);
  else if (e.key === 's' || (e.key === 'c' && !e.ctrlKey && !e.metaKey)) $('split').click();
  else if (e.key === 'k') $('keyAll').click();
  else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Z')) app.redo();
  else if ((e.ctrlKey || e.metaKey) && e.key === 'z') app.undo();
  else if (e.key === 'ArrowLeft') $('prevFrame').click();
  else if (e.key === 'ArrowRight') $('nextFrame').click();
  else if (e.key === 'Home') $('toStart').click();
  else if (e.key === 'End') $('toEnd').click();
  else if (e.key === ',') $('prevMark').click();
  else if (e.key === '.') $('nextMark').click();
  else if (e.key === 'm') $('mark').click();
});
window.addEventListener('beforeunload', e => { if (!isSaved()) e.preventDefault(); });

// Drag on the preview, or its centre handle, to position the selected layer. Keyframed positions get a key at the playhead.
wide.onchange = () => app.refresh();
// Pinch: the size of the selected clip, keyframed like any other change of it.
bindPreview($('stage'), $('view'), () => (dirty = true), () => {
  const l = movable();
  if (!l || !activeAt(l, state.time)) return null;
  app.pause();
  const t = state.time - l.start, from = valueAt(l.props.scale, t);
  let changed = false;
  return {
    to(k) {
      if (!changed) { if (Math.abs(k - 1) < 0.03) return; changed = true; app.snapshot(); }
      setValue(l.props, 'scale', t, Math.round(Math.min(2000, Math.max(1, from * k)) * 100) / 100); dirty = true;
    },
    done() { if (changed) app.refresh(); },
  };
});
$('fab').onclick = () => addSheet(app, hasLayer(), () => pasteLayer(app));
$('clipMenu').onclick = () => { const l = selected(); popup([l && ['Copy layer', () => copyLayer(app, l)], hasLayer() && ['Paste layer at playhead', () => pasteLayer(app, l)], !l && !hasLayer() && ['Select a layer to copy it']], ...under$($('clipMenu'))); };
$('markBtn').onclick = () => app.toggleMarker();
const movable = () => { const l = selected(); return l && l.type !== 'audio' && l.type !== 'adjust' && !isHidden(l) ? l : null; };
function placeHandle() {
  const l = movable(), handle = $('handle');
  handle.hidden = !l || state.playing || !activeAt(l, state.time);
  drawSelection(handle.hidden ? null : l);
  $('pivot').hidden = handle.hidden || !editingPivot();
  if (handle.hidden) return;
  const c = $('view'), r = c.getBoundingClientRect(), s = $('stage').getBoundingClientRect(), t = state.time - l.start;
  const [wx, wy] = toWorld(parentSpace(l, state.time), valueAt(l.props.x, t), valueAt(l.props.y, t));
  handle.style.left = `${r.left - s.left + r.width * (0.5 + wx / project.width)}px`;
  handle.style.top = `${r.top - s.top + r.height * (0.5 + wy / project.height)}px`;
  $('pivot').style.left = `${parseFloat(handle.style.left) + (r.width * valueAt(l.props.pivotX, t)) / project.width}px`;
  $('pivot').style.top = `${parseFloat(handle.style.top) + (r.height * valueAt(l.props.pivotY, t)) / project.height}px`;
}
/** The outline with eight dots around the selected layer. */
function drawSelection(l) {
  const box = $('selbox'), b = l && app.extent(l);
  box.hidden = !b;
  if (!b) return;
  const r = $('view').getBoundingClientRect(), s = $('stage').getBoundingClientRect(), t = state.time - l.start, k = r.width / project.width;
  const [cx, cy] = toWorld(parentSpace(l, state.time), valueAt(l.props.x, t), valueAt(l.props.y, t));
  Object.assign(box.style, { left: `${r.left - s.left + r.width / 2 + (cx + b.left) * k}px`, top: `${r.top - s.top + r.height / 2 + (cy + b.top) * k}px`, width: `${(b.right - b.left) * k}px`, height: `${(b.bottom - b.top) * k}px` });
}
function startMove(e) {
  const l = movable(); if (!l || !activeAt(l, state.time)) return;
  e.preventDefault();
  const el = e.currentTarget, t = state.time - l.start, k = project.width / $('view').getBoundingClientRect().width;
  const from = { x: e.clientX, y: e.clientY, px: valueAt(l.props.x, t), py: valueAt(l.props.y, t) };
  let moved = false;
  el.setPointerCapture(e.pointerId);
  el.onpointermove = ev => {
    if (pinching) return; // two fingers are zooming the preview
    if (!moved) { if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 3) return; moved = true; app.snapshot(); }
    const space = parentSpace(l, state.time), dx = (ev.clientX - from.x) * k / (space.scale || 1), dy = (ev.clientY - from.y) * k / (space.scale || 1), cos = Math.cos(space.rot), sin = Math.sin(space.rot);
    let x = Math.round(from.px + cos * dx + sin * dy), y = Math.round(from.py - sin * dx + cos * dy);
    if (!l.parent) [x, y] = snapPosition(x, y, k, app.extent(l));
    setValue(l.props, 'x', t, x); setValue(l.props, 'y', t, y); dirty = true;
  };
  el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; hideGuides(); if (moved) app.refresh(); };
}
// As in Alight Motion: drag anywhere on the preview to move the selected layer. With none selected, the one under the finger is picked.
$('stage').onpointerdown = e => {
  if (e.button !== 0 || e.target.closest('#empty')) return;
  if (!movable() || !activeAt(movable(), state.time)) {
    const r = $('view').getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - 0.5) * project.width, y = ((e.clientY - r.top) / r.height - 0.5) * project.height;
    const hit = [...project.layers].reverse().find(l => { if (l.type === 'audio' || !activeAt(l, state.time)) return false; const b = app.extent(l), t = state.time - l.start; if (!b) return false; const [cx, cy] = toWorld(parentSpace(l, state.time), valueAt(l.props.x, t), valueAt(l.props.y, t)); return x >= cx + b.left && x <= cx + b.right && y >= cy + b.top && y <= cy + b.bottom; });
    if (!hit) return;
    // a tap picks it (two fingers zoom instead)
    const from = [e.clientX, e.clientY];
    addEventListener('pointerup', up => { if (!pinching && Math.hypot(up.clientX - from[0], up.clientY - from[1]) < 8) { state.selected = hit.id; app.refresh(); } }, { once: true });
    return;
  }
  startMove(e);
};
window.addEventListener('resize', () => (dirty = true));

$('keyAll').onclick = () => {
  const l = selected();
  if (!l || l.type === 'audio') return toast('Tap a clip first.');
  const t = state.time - l.start;
  if (t < -0.001 || t > l.dur + 0.001) return toast('Move the playhead over the selected clip first.');
  app.pause(); app.snapshot();
  const core = TRANSFORM.filter(d => ['x', 'y', 'scale', 'rotation', 'opacity'].includes(d.key));
  const all = core.every(d => keyIndex(l.props[d.key], t) >= 0), first = !core.some(d => isKeyed(l.props[d.key]));
  for (const d of core) if (all || keyIndex(l.props[d.key], t) < 0) toggleKey(l.props, d.key, t);
  app.refresh();
  toast(all ? 'Keyframe removed.' : first ? 'Keyframe added. Move the playhead, then drag the picture or change a value.' : 'Keyframe added.');
};
$('freeze').onclick = async () => {
  app.pause();
  const l = selected();
  if (l?.type !== 'video' || !activeAt(l, state.time)) return toast('Select a video clip and put the playhead on it first.');
  try { await freezeFrame(l, app); } catch (e) { toast(`Could not freeze: ${e.message}`); }
};

let toastTimer;
function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 4000); }

// ---- project files ----
let fileHandle = null;
const PROJECT_TYPES = [{ description: 'Gojo Motion project', accept: { 'application/octet-stream': ['.gojo'] } }];
async function saveProject() {
  if (!project.layers.length) return toast('Nothing to save yet.');
  try {
    if (window.showSaveFilePicker) {
      fileHandle ??= await showSaveFilePicker({ suggestedName: 'my-edit.gojo', types: PROJECT_TYPES });
      const out = await fileHandle.createWritable(); await out.write(packProject()); await out.close();
    } else {
      const url = URL.createObjectURL(packProject()); h('a', { href: url, download: 'my-edit.gojo' }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    toast('Project saved.');
  } catch (e) { if (e.name !== 'AbortError') { fileHandle = null; toast(`Save failed: ${e.message}`); } }
}
function entered() { history.length = 0; future.length = 0; fileHandle = null; dirty = true; app.refresh(); $('scroller').scrollLeft = 0; }
async function openFile(file) {
  app.pause();
  try { await openProject(file); entered(); toast('Project opened.'); } catch (e) { toast(e.message); }
}
function goHome() { app.pause(); keep().then(() => showHome({ onOpen: entered, onError: toast })); }
$('homeBtn').onclick = goHome;
$('fileBtn').onclick = () => {
  app.pause();
  modal.replaceChildren(h('h2', {}, 'File'), h('p', {}, 'Your work saves automatically to Projects. Save a .gojo file for a copy you can keep or move.'),
    h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: () => { modal.close(); saveProject(); } }, 'Save project file'),
      h('button', { onclick: () => { modal.close(); goHome(); } }, 'All projects'),
      h('button', { onclick: () => { modal.close(); showControls(); } }, 'Controls')),
    h('div', { class: 'actions' }, h('button', { onclick: () => modal.close() }, 'Close')));
  modal.showModal();
};

// ---- dialogs ----
const modal = $('modal');
const field = (label, control) => h('div', { class: 'field' }, h('span', {}, label), control);
const pick = (value, options) => h('select', {}, options.map(([v, t]) => h('option', { value: v, selected: v === value && '' }, t)));

$('settingsBtn').onclick = () => {
  const bpm = h('input', { type: 'number', min: 30, max: 300, step: 0.1, value: project.bpm });
  const off = h('input', { type: 'number', step: 0.01, value: project.beatOffset });
  const size = pick(`${project.width}x${project.height}`, [...new Set([`${project.width}x${project.height}`, '1080x1920', '1920x1080', '1080x1080', '1080x1350'])].map(s => [s, s]));
  const current = project.background ?? '#000000';
  const PRESET_BG = [['#000000', 'Black'], ['transparent', 'Transparent'], ['#00ff00', 'Green'], ['#0000ff', 'Blue'], ['#ff0000', 'Red']];
  let image = project.backgroundImage;
  const chooser = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Background image', onchange: async e => { const f = e.target.files[0]; if (f) try { image = await packImage(f); } catch { toast('That picture could not be opened.'); } } });
  const imageRow = field('Picture', chooser);
  const back = pick(current === 'image' || PRESET_BG.some(([v]) => v === current) ? current : 'custom', [...PRESET_BG, ['custom', 'Custom color…'], ['image', 'Picture…']]);
  const colour = h('input', { type: 'color', value: /^#/.test(current) ? current : '#808080', 'aria-label': 'Custom background color' });
  const colourRow = field('Custom color', colour), showColour = () => { colourRow.style.display = back.value === 'custom' ? '' : 'none'; imageRow.style.display = back.value === 'image' ? '' : 'none'; };
  back.onchange = showColour; showColour();
  let taps = [];
  const tap = h('button', { onclick: () => { const n = performance.now(); if (n - (taps.at(-1) ?? 0) > 2000) taps = []; taps.push(n); if (taps.length > 2) bpm.value = (60000 / ((n - taps[0]) / (taps.length - 1))).toFixed(1); } }, 'Tap the beat');
  modal.replaceChildren(h('h2', {}, 'Project'), h('p', {}, RELEASE), field('Language', h('select', { 'aria-label': 'Language', translate: 'no', onchange: async e => { const code = e.target.value; await keep(); setLang(code); } },
    Object.entries(LANGUAGES).map(([code, [name]]) => h('option', { value: code, selected: code === (storedLang() ?? 'en') && '' }, name)))), field('Canvas size', size), field('Background', back), colourRow, imageRow, field('Beat speed (BPM)', bpm), field('', tap),
    field('First beat at (s)', off), field('', h('button', { onclick: () => (off.value = state.time.toFixed(2)) }, 'Use playhead')),
    h('p', {}, 'Beat Shake, Zoom Pulse and Beat Flash follow these beats. Red ticks on the timeline mark them.'),
    h('div', { class: 'actions' }, h('button', { onclick: () => modal.close() }, 'Cancel'), h('button', { class: 'primary', onclick: () => {
      app.snapshot(); project.bpm = Math.min(300, Math.max(30, +bpm.value || 120)); project.beatOffset = +off.value || 0;
      [project.width, project.height] = size.value.split('x').map(Number); project.background = back.value === 'custom' ? colour.value : back.value === 'image' && !image ? current : back.value;
      if (project.background === 'image') project.backgroundImage = image; else delete project.backgroundImage;
      modal.close(); app.refresh();
    } }, 'Save')));
  modal.showModal();
};

let exporting = null;
$('exportBtn').onclick = () => {
  app.pause();
  // 4K at 120 fps is beyond most H.264 encoders, so a 4K clip starts at 60
  const fps = pick(sourceRes() > 1440 ? '60' : '120', [['30', '30 fps'], ['60', '60 fps'], ['120', '120 fps'], ['240', '240 fps (big file, slow export)'], ['custom', 'Custom…']]);
  // the clip's own resolution comes first and is the default: nothing gets scaled that does not have to be
  const own = sourceRes(), sizes = [...new Set([...(own > 720 ? [own] : []), 1080, 720])].sort((a, b) => b - a);
  const res = pick(String(own > 720 ? own : 1080), sizes.map(v => [String(v), v === own && v !== 1080 && v !== 720 ? `${v}p (your clip)` : `${v}p`]));
  const custom = h('input', { type: 'number', min: 0, max: 240, step: 10, value: 150, 'aria-label': 'Custom frame rate' });
  const customRow = field('Frames per second (1-240)', custom), rate = () => (fps.value === 'custom' ? Math.min(240, Math.max(1, Math.round(+custom.value) || 60)) : +fps.value);
  const note = h('p', {}, '');
  const start = h('button', { class: 'primary' }, 'Export');
  const update = () => {
    customRow.style.display = fps.value === 'custom' ? '' : 'none';
    const { width, height } = outputSize(+res.value);
    const small = Math.min(width, height) < +res.value ? ' (your project is smaller than this, so it keeps its own size)' : '';
    note.textContent = project.background === 'transparent' ? `${width}x${height} WebM with a transparent background${small}. MP4 cannot be transparent; editors open WebM, phone photo apps may not.`
      : `${width}x${height} MP4${small}. Quality matches your clip, automatically.`;
    start.disabled = !projectEnd();
  };
  fps.onchange = res.onchange = update;
  custom.onchange = () => { custom.value = rate(); update(); }; // never shows more than the 240 cap
  start.onclick = () => runExport({ fps: rate(), res: +res.value });
  modal.replaceChildren(h('h2', {}, 'Export'), field('Frame rate', fps), customRow, field('Resolution', res), note,
    h('div', { class: 'actions' }, h('button', { onclick: () => modal.close() }, 'Cancel'), start));
  update(); modal.showModal();
};

async function runExport(opts) {
  const bar = h('progress', { max: 1, value: 0 }), pct = h('p', {}, 'Starting…'), abort = new AbortController();
  const game = exportGame();
  modal.replaceChildren(...[h('h2', {}, 'Exporting'), bar, pct, game?.el, h('p', {}, 'Keep this tab open and the screen on.'),
    h('div', { class: 'actions' }, h('button', { onclick: () => abort.abort() }, 'Cancel'))].filter(Boolean));
  exporting = abort;
  try {
    const out = await exportVideo({ ...opts, signal: abort.signal, busy: game?.busy, onProgress: p => { bar.value = p; pct.textContent = `${Math.round(p * 100)}%`; } });
    showResult(out);
  } catch (e) {
    console.error(e);
    modal.replaceChildren(h('h2', {}, abort.signal.aborted ? 'Export cancelled' : 'Export failed'), h('p', {}, e.message), h('div', { class: 'actions' }, h('button', { onclick: () => modal.close() }, 'Close')));
  } finally { game?.stop(); exporting = null; dirty = true; }
}
let resultUrl;
function showResult(out) {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = URL.createObjectURL(out.blob);
  window.lastExport = out;
  const name = `gojo-motion-${out.fps}fps.${out.blob.type === 'video/webm' ? 'webm' : 'mp4'}`, file = new File([out.blob], name, { type: out.blob.type });
  modal.replaceChildren(h('h2', {}, 'Done'), h('video', { src: resultUrl, controls: '', playsinline: '' }),
    h('p', {}, `${out.width}x${out.height}, ${out.fps} fps, ${out.codecLabel}, ${(out.blob.size / 1e6).toFixed(1)} MB`),
    h('div', { class: 'actions' }, h('button', { onclick: () => modal.close() }, 'Close'),
      navigator.canShare?.({ files: [file] }) && h('button', { onclick: () => navigator.share({ files: [file] }).catch(() => {}) }, 'Share / Save to Photos'),
      h('a', { class: 'btn primary', href: resultUrl, download: name, id: 'download' }, 'Download')));
}
modal.addEventListener('cancel', e => { if (exporting) e.preventDefault(); });

app.refresh();
bindScrub(app);
requestAnimationFrame(tick);
// Autosave, then start on the projects screen.
let autosaveFailed = false;
const thumbnail = () => {
  const c = document.createElement('canvas'), k = 240 / Math.max(project.width, project.height);
  c.width = Math.round(project.width * k); c.height = Math.round(project.height * k);
  c.getContext('2d').drawImage($('view'), 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
};
useThumbnail(thumbnail);
function keep() { return autosave(thumbnail).catch(e => { if (!autosaveFailed) toast(`Autosave is not working (${e.message}). Use File > Save.`); autosaveFailed = true; }); }
setInterval(keep, 1500);
document.addEventListener('visibilitychange', keep);
showHome({ onOpen: entered, onError: toast });
startTranslating();
onRemoteChange(({ current }) => {
  refreshHome();
  if (!current || homeOpen()) return;
  if (project.layers.length) { history.length = 0; future.length = 0; dirty = true; app.refresh(); toast('Updated from your other device.'); }
  else { toast('This project was deleted on your other device.'); goHome(); }
});
startSync();
if (storedLang()) firstLaunch();
else chooseLanguage({ first: true }); // before anything else; the page reloads once chosen
window.gojo = { project, state, assets, app, exportVideo, packProject, openProject };
showTouches();
