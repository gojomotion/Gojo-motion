// Frame-exact render to MP4: every output frame is composited on its own, at any frame rate.
import { voiced } from './audiofx.js';
import { Input, BlobSource, ALL_FORMATS, CanvasSink, Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource, AudioBufferSource,
  EncodedVideoPacketSource, EncodedPacket, canEncodeAudio, canEncodeVideo, QUALITY_HIGH } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { project, assets, activeAt, isHidden, projectEnd, valueAt, isKeyed, speedOf } from './model.js';
import { textSource, backdropReady } from './media.js';
import { shapeSource } from './shapes.js';
import { createRenderer } from './renderer.js';
import { createHlgConverter, HLG_COLOR } from './hlg.js';
import { createSdrConverter, sdrCodec, SDR_COLOR, MAX_QP } from './sdr.js';

const HDR_CODECS = [['hevc', 'hvc1.2.4.L153.B0', 'HEVC 10-bit'], ['vp9', 'vp09.02.51.10.01.09.18.09.00', 'VP9 10-bit']];
const PQ_CODECS = [['hevc', 'hvc1.2.4.L153.B0', 'HEVC 10-bit'], ['vp9', 'vp09.02.51.10.01.09.16.09.00', 'VP9 10-bit']];
const BITRATES = { standard: 0.12, high: 0.25, max: 0.6 }; // bits per pixel at 60 fps

/** The short side of the sharpest clip or photo in the project (0 with none), no higher than 4K. */
export const sourceRes = () => Math.min(2160, Math.max(0, ...project.layers.map(l => (l.type === 'video' || l.type === 'image') && !isHidden(l) ? Math.min(assets.get(l.assetId)?.width ?? 0, assets.get(l.assetId)?.height ?? 0) : 0)));
/** Bits per second of the richest video clip in the project. */
const sourceRate = () => Math.max(0, ...project.layers.map(l => { const a = l.type === 'video' && !isHidden(l) && assets.get(l.assetId); return a?.file && a.duration > 0 ? (a.file.size * 8) / a.duration : 0; }));
export function outputSize(res) {
  // above the canvas size only when a clip really has those pixels (effects are in canvas units, so they look the same)
  const k = res / Math.min(project.width, project.height), s = Math.min(k, Math.max(1, sourceRes() / Math.min(project.width, project.height)));
  return { scale: s, width: Math.round((project.width * s) / 2) * 2, height: Math.round((project.height * s) / 2) * 2 };
}
export const pqCodec = (width, height, fps) => hdrCodec(width, height, fps, PQ_CODECS);
// Phones can report a 10-bit encoder and still refuse 10-bit frames (shipping iOS does), which failed every HDR render
// after it had started. Only phones are probed: the PC path is left exactly as it was.
function phoneLacks10Bit() {
  if (!/iPhone|iPad|iPod|Android/.test(navigator.userAgent)) return false;
  try { new VideoFrame(new Uint16Array(6), { format: 'I420P10', codedWidth: 2, codedHeight: 2, timestamp: 0 }).close(); return false; } catch { return true; }
}
export async function hdrCodec(width, height, fps, codecs = HDR_CODECS) {
  if (typeof VideoEncoder === 'undefined') return null;
  if (phoneLacks10Bit()) return null;
  for (const [codec, str, label] of codecs) {
    try { if ((await VideoEncoder.isConfigSupported({ codec: str, width, height, framerate: fps, bitrate: 2e7 })).supported) return { codec, str, label }; } catch { /* try the next one */ }
  }
  return null;
}

/** Decoded frames for one video layer, one per output frame it is visible in. */
async function videoFrames(layer, fps, total) {
  const a = assets.get(layer.assetId);
  const input = new Input({ source: new BlobSource(a.file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  const times = [];
  for (let i = 0; i < total; i++) if (activeAt(layer, i / fps)) times.push(layer.inPoint + (i / fps - layer.start) * speedOf(layer));
  if (track && (await track.canDecode())) {
    const first = await track.getFirstTimestamp(), sink = new CanvasSink(track, { poolSize: 2 });
    const it = sink.canvasesAtTimestamps(times.map(t => first + t));
    let last = null;
    return { input, next: async () => { const { value } = await it.next(); if (value) last = value.canvas; return last && { image: last, width: last.width, height: last.height }; } };
  }
  // Fallback for codecs WebCodecs cannot decode here: seek a video element.
  const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.src = a.url;
  await new Promise((res, rej) => { el.onloadeddata = res; el.onerror = () => rej(new Error(`Cannot decode ${a.name}`)); el.load(); });
  let n = 0;
  return { input, next: async () => {
    const t = Math.min(times[n++], el.duration - 0.001);
    if (Math.abs(el.currentTime - t) > 1e-4) await new Promise(res => { el.onseeked = res; el.currentTime = t; });
    return { image: el, width: el.videoWidth, height: el.videoHeight };
  } };
}

async function mixAudio(duration) {
  const layers = project.layers.filter(l => !isHidden(l) && (isKeyed(l.volume) || l.volume > 0) && assets.get(l.assetId)?.audioBuffer && l.start < duration);
  if (!layers.length) return null;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * 48000), 48000);
  for (const l of layers) {
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = voiced(assets.get(l.assetId), l); for (let t = 0; t < l.dur; t += 1 / 60) gain.gain.setValueAtTime(Math.min(1, Math.max(0, valueAt(l.volume, t))), l.start + t);
    src.connect(gain).connect(ctx.destination); src.playbackRate.value = speedOf(l); src.start(l.start, l.inPoint, l.dur * speedOf(l));
  }
  return ctx.startRendering();
}

export async function exportVideo({ fps = 60, res = 1080, quality = 'max', hdr = false, white = 0.9, onProgress = () => {}, signal, busy = () => false } = {}) {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot encode video. Update it, or use Chrome or Edge on the PC.');
  const duration = projectEnd();
  if (!duration) throw new Error('Add a clip first.');
  const total = Math.max(1, Math.round(duration * fps));
  const { scale, width, height } = outputSize(res);
  // never below what came in: half as much again as the richest clip, to make up for encoding it a second time
  const bitrate = Math.round(Math.min(200e6, Math.max(width * height * 60 * BITRATES[quality] * Math.sqrt(fps / 60), 1.5 * sourceRate())));
  const canvas = document.createElement('canvas'), renderer = createRenderer(canvas);
  await backdropReady(project);
  renderer.render(0, scale, () => null);
  // MP4 cannot hold transparency, so a transparent background goes out as WebM (VP9 with alpha).
  const clear = project.background === 'transparent' && !hdr, cutout = clear && createCutout(width, height);

  const output = new Output({ format: clear ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  let video, encoder, convert, pixels, codecLabel = 'H.264', encodeError = null, pending = Promise.resolve(), every = {};
  // Frames we convert ourselves go straight to the encoder; its packets are labelled with the colours we used.
  const direct = (codec, color, config) => {
    video = new EncodedVideoPacketSource(codec);
    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig) meta = { ...meta, decoderConfig: { ...meta.decoderConfig, colorSpace: color } };
        const packet = EncodedPacket.fromEncodedChunk(chunk);
        pending = pending.then(() => video.add(packet, meta)).catch(e => { encodeError = e; });
      },
      error: e => { encodeError = e; },
    });
    encoder.configure(config);
    pixels = new Uint8Array(width * height * 4);
  };
  if (hdr) {
    const c = await hdrCodec(width, height, fps);
    if (!c) throw new Error('HDR export needs a 10-bit encoder, which this browser does not have. Try Chrome or Edge on the PC.');
    codecLabel = `HDR HLG, ${c.label}`;
    direct(c.codec, HLG_COLOR, { codec: c.str, width, height, bitrate, framerate: fps });
    convert = createHlgConverter(width, height, white);
  } else if (clear) {
    if (!(await canEncodeVideo('vp9', { width, height, bitrate }))) throw new Error('This device cannot export transparency. Pick a background colour under Project.');
    codecLabel = 'VP9, transparent';
    video = new CanvasSource(cutout.canvas, { codec: 'vp9', bitrate, keyFrameInterval: 2, alpha: 'keep' });
  } else {
    const config = await sdrCodec(width, height, fps, bitrate, quality === 'max');
    if (!config) throw new Error('This device cannot encode H.264 at this size and frame rate. Try a lower resolution or 60 fps.');
    if (config.bitrateMode === 'quantizer') every = { avc: { quantizer: MAX_QP } };
    direct('avc', SDR_COLOR, config);
    convert = createSdrConverter(width, height);
  }
  output.addVideoTrack(video, { frameRate: fps });

  const audio = await mixAudio(total / fps);
  let audioSource = null;
  if (audio) {
    if (!clear && !(await canEncodeAudio('aac'))) registerAacEncoder();
    audioSource = new AudioBufferSource({ codec: clear ? 'opus' : 'aac', bitrate: QUALITY_HIGH });
    output.addAudioTrack(audioSource);
  }

  const feeds = new Map();
  for (const l of project.layers) if (l.type === 'video' && !isHidden(l)) feeds.set(l.id, await videoFrames(l, fps, total));
  await output.start();
  try {
    if (audioSource) { await audioSource.add(audio); audioSource.close(); }
    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new Error('Export cancelled.');
      if (encodeError) throw encodeError;
      const T = i / fps, frames = new Map();
      for (const l of project.layers) if (feeds.has(l.id) && activeAt(l, T)) frames.set(l.id, await feeds.get(l.id).next());
      const source = l => l.type === 'video' ? frames.get(l.id) : l.type === 'text' ? textSource(l) : l.type === 'shape' ? shapeSource(l) : imageSource(l);
      if (clear) cutout.draw(renderer, () => renderer.render(T, scale, source, project, '#000000'), () => renderer.render(T, scale, source, project, '#ffffff'));
      else renderer.render(T, scale, source);
      if (encoder) {
        renderer.readPixels(pixels);
        const frame = new VideoFrame(convert(pixels), { format: hdr ? 'I420P10' : 'I420', codedWidth: width, codedHeight: height,
          timestamp: Math.round(T * 1e6), duration: Math.round(1e6 / fps), colorSpace: hdr ? HLG_COLOR : SDR_COLOR });
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0, ...every }); frame.close();
        while (encoder.encodeQueueSize > 4 && !encodeError) await new Promise(r => setTimeout(r, 4));
      } else await video.add(T, 1 / fps);
      if (i % 6 === 0) { onProgress(i / total); await new Promise(r => setTimeout(r, 0)); }
      else if (busy()) await breathe(); // lets a tap through to the export-screen game, at next to no cost
    }
    if (encoder) { await encoder.flush(); await pending; encoder.close(); if (encodeError) throw encodeError; }
    await output.finalize();
  } catch (e) { await output.cancel().catch(() => {}); throw e; }
  finally { for (const f of feeds.values()) f.input.dispose?.(); }
  onProgress(1);
  return { blob: new Blob([output.target.buffer], { type: clear ? 'video/webm' : 'video/mp4' }), width, height, fps, frames: total, codecLabel };
}

/** Yields to waiting input without the 4 ms a timer would cost. */
const breathe = () => new Promise(resolve => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); resolve(); }; c.port2.postMessage(0); });

/** Recovers transparency: render over black and over white; where they differ, the frame is see-through. */
function createCutout(width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height }), g = canvas.getContext('2d');
  const black = new Uint8Array(width * height * 4), white = new Uint8Array(width * height * 4), image = g.createImageData(width, height), out = image.data;
  return {
    canvas,
    draw(renderer, onBlack, onWhite) {
      onBlack(); renderer.readPixels(black); onWhite(); renderer.readPixels(white);
      for (let y = 0; y < height; y++) for (let x = 0, i = (height - 1 - y) * width * 4, o = y * width * 4; x < width; x++, i += 4, o += 4) { // GL rows run bottom-up
        const a = 255 - Math.max(0, white[i + 1] - black[i + 1]), k = a ? 255 / a : 0;
        out[o] = black[i] * k; out[o + 1] = black[i + 1] * k; out[o + 2] = black[i + 2] * k; out[o + 3] = a;
      }
      g.putImageData(image, 0, 0);
    },
  };
}

export function imageSource(l) {
  const a = assets.get(l.assetId);
  return a && { image: a.image, width: a.width, height: a.height };
}
