// Freeze frame: split the clip at the playhead and hold that exact frame for a moment between the halves.
import { Input, BlobSource, ALL_FORMATS, CanvasSink } from 'mediabunny';
import { project, assets, state, newLayer, uid, valueAt, isKeyed, speedOf } from './model.js';
import { importFile, elementFor } from './media.js';

const HOLD = 1;

async function frameAt(layer, t) {
  const a = assets.get(layer.assetId), input = new Input({ source: new BlobSource(a.file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (track && (await track.canDecode())) {
    const wrapped = await new CanvasSink(track).getCanvas((await track.getFirstTimestamp()) + t);
    if (wrapped) return wrapped.canvas;
  }
  const el = elementFor(layer, () => {}), c = document.createElement('canvas'); // the preview is already showing this frame
  c.width = el.videoWidth; c.height = el.videoHeight; c.getContext('2d').drawImage(el, 0, 0);
  return c;
}

export async function freezeFrame(layer, app) {
  const at = state.time - layer.start, canvas = await frameAt(layer, layer.inPoint + at * speedOf(layer));
  const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type: 'image/png' }) : await new Promise(r => canvas.toBlob(r, 'image/png'));
  const a = await importFile(new File([blob], 'Freeze frame.png', { type: 'image/png' }));
  app.snapshot();
  const time = state.time, split = at > 0.02;
  const rest = split ? { ...structuredClone(layer), id: uid(), start: time, dur: layer.dur - at, inPoint: layer.inPoint + at * speedOf(layer) } : null;
  if (rest) {
    for (const obj of [rest.props, ...rest.effects.map(f => f.params)]) for (const v of Object.values(obj)) if (isKeyed(v)) v.keys.forEach(k => (k.t -= at));
    layer.dur = at;
  }
  for (const l of project.layers) if (l.start >= time - 1e-6) l.start += HOLD; // make room (a clip frozen at its first frame moves too)
  if (rest) rest.start = time + HOLD;
  const still = newLayer('image', { assetId: a.id, name: 'Freeze frame', start: time, dur: HOLD, fit: layer.fit, edge: layer.edge });
  for (const [k, v] of Object.entries(layer.props)) still.props[k] = valueAt(v, at);
  project.layers.splice(project.layers.indexOf(layer) + 1, 0, still, ...(rest ? [rest] : []));
  state.selected = still.id;
  app.refresh();
}
