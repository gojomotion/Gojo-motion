// Frame-exact render to MP4: every output frame is composited on its own, at any frame rate.
import { Input, BlobSource, ALL_FORMATS, CanvasSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource,
  EncodedVideoPacketSource, EncodedPacket, canEncodeAudio, canEncodeVideo, QUALITY_HIGH } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { project, assets, activeAt, projectEnd, valueAt, isKeyed } from './model.js';
import { textSource } from './media.js';
import { shapeSource } from './shapes.js';
import { createRenderer } from './renderer.js';
import { createHlgConverter, HLG_COLOR } from './hlg.js';

const HDR_CODECS = [['hevc', 'hvc1.2.4.L153.B0', 'HEVC 10-bit'], ['vp9', 'vp09.02.51.10.01.09.18.09.00', 'VP9 10-bit']];
const BITRATES = { standard: 0.09, high: 0.16, max: 0.3 }; // bits per pixel at 60 fps

export function outputSize(res) {
  const k = res / Math.min(project.width, project.height), s = Math.min(1, k);
  return { scale: s, width: Math.round((project.width * s) / 2) * 2, height: Math.round((project.height * s) / 2) * 2 };
}
export async function hdrCodec(width, height, fps) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const [codec, str, label] of HDR_CODECS) {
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
  for (let i = 0; i < total; i++) if (activeAt(layer, i / fps)) times.push(layer.inPoint + i / fps - layer.start);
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
  const layers = project.layers.filter(l => !l.hidden && (isKeyed(l.volume) || l.volume > 0) && assets.get(l.assetId)?.audioBuffer && l.start < duration);
  if (!layers.length) return null;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * 48000), 48000);
  for (const l of layers) {
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = assets.get(l.assetId).audioBuffer; for (let t = 0; t < l.dur; t += 1 / 60) gain.gain.setValueAtTime(Math.min(1, Math.max(0, valueAt(l.volume, t))), l.start + t);
    src.connect(gain).connect(ctx.destination); src.start(l.start, l.inPoint, l.dur);
  }
  return ctx.startRendering();
}

export async function exportVideo({ fps = 60, res = 1080, quality = 'high', hdr = false, white = 0.9, onProgress = () => {}, signal } = {}) {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot encode video. Update it, or use Chrome or Edge on the PC.');
  const duration = projectEnd();
  if (!duration) throw new Error('Add a clip first.');
  const total = Math.max(1, Math.round(duration * fps));
  const { scale, width, height } = outputSize(res);
  const bitrate = Math.round(Math.min(80e6, width * height * 60 * BITRATES[quality] * Math.sqrt(fps / 60)));
  const canvas = document.createElement('canvas'), renderer = createRenderer(canvas);
  renderer.render(0, scale, () => null);

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  let video, encoder, convert, pixels, codecLabel = 'H.264', encodeError = null, pending = Promise.resolve();
  if (hdr) {
    const c = await hdrCodec(width, height, fps);
    if (!c) throw new Error('HDR export needs a 10-bit encoder, which this browser does not have. Try Chrome or Edge on the PC.');
    codecLabel = `HDR HLG, ${c.label}`;
    video = new EncodedVideoPacketSource(c.codec);
    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig) meta = { ...meta, decoderConfig: { ...meta.decoderConfig, colorSpace: HLG_COLOR } };
        const packet = EncodedPacket.fromEncodedChunk(chunk);
        pending = pending.then(() => video.add(packet, meta)).catch(e => { encodeError = e; });
      },
      error: e => { encodeError = e; },
    });
    encoder.configure({ codec: c.str, width, height, bitrate, framerate: fps });
    convert = createHlgConverter(width, height, white); pixels = new Uint8Array(width * height * 4);
  } else {
    const opts = { codec: 'avc', bitrate, keyFrameInterval: 2 };
    if (fps > 60 && width * height > 1280 * 720) opts.fullCodecString = 'avc1.640034';
    if (!(await canEncodeVideo('avc', { width, height, bitrate }))) throw new Error('This device cannot encode H.264 at this size. Try 720p.');
    video = new CanvasSource(canvas, opts);
  }
  output.addVideoTrack(video, { frameRate: fps });

  const audio = await mixAudio(total / fps);
  let audioSource = null;
  if (audio) {
    if (!(await canEncodeAudio('aac'))) registerAacEncoder();
    audioSource = new AudioBufferSource({ codec: 'aac', bitrate: QUALITY_HIGH });
    output.addAudioTrack(audioSource);
  }

  const feeds = new Map();
  for (const l of project.layers) if (l.type === 'video' && !l.hidden) feeds.set(l.id, await videoFrames(l, fps, total));
  await output.start();
  try {
    if (audioSource) { await audioSource.add(audio); audioSource.close(); }
    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new Error('Export cancelled.');
      if (encodeError) throw encodeError;
      const T = i / fps, frames = new Map();
      for (const l of project.layers) if (feeds.has(l.id) && activeAt(l, T)) frames.set(l.id, await feeds.get(l.id).next());
      renderer.render(T, scale, l => l.type === 'video' ? frames.get(l.id) : l.type === 'text' ? textSource(l) : l.type === 'shape' ? shapeSource(l) : imageSource(l));
      if (hdr) {
        renderer.readPixels(pixels);
        const frame = new VideoFrame(convert(pixels), { format: 'I420P10', codedWidth: width, codedHeight: height,
          timestamp: Math.round(T * 1e6), duration: Math.round(1e6 / fps), colorSpace: HLG_COLOR });
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 }); frame.close();
        while (encoder.encodeQueueSize > 4 && !encodeError) await new Promise(r => setTimeout(r, 4));
      } else await video.add(T, 1 / fps);
      if (i % 6 === 0) { onProgress(i / total); await new Promise(r => setTimeout(r, 0)); }
    }
    if (hdr) { await encoder.flush(); await pending; encoder.close(); if (encodeError) throw encodeError; }
    await output.finalize();
  } catch (e) { await output.cancel().catch(() => {}); throw e; }
  finally { for (const f of feeds.values()) f.input.dispose?.(); }
  onProgress(1);
  return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }), width, height, fps, frames: total, codecLabel };
}

export function imageSource(l) {
  const a = assets.get(l.assetId);
  return a && { image: a.image, width: a.width, height: a.height };
}
