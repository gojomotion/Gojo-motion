// AI video tools: RIFE frame interpolation and Real-ESRGAN upscaling, run on this device with onnxruntime-web.
// Built as its own script (ai/engine.js) and loaded only when a tool is opened; the models sit beside it.
import * as ort from 'onnxruntime-web/webgpu';
import { Input, BlobSource, ALL_FORMATS, CanvasSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource, EncodedPacketSink,
  EncodedAudioPacketSource, canEncodeVideo } from 'mediabunny';

const bytes = async name => {
  const packed = Uint8Array.from(atob(window.GOJO_AI[name]), c => c.charCodeAt(0));
  delete window.GOJO_AI[name];
  return new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
};
const script = src => new Promise((res, rej) => document.head.append(Object.assign(document.createElement('script'), { src, onload: res, onerror: () => rej(new Error(`Missing ${src}. Install with the Setup file to get the AI tools.`)) })));

/** The graphics card WebGPU would use ('' if none). A software stand-in does not count. */
export async function gpuName() {
  try {
    const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!a || a.isFallbackAdapter || a.info?.isFallbackAdapter) return '';
    return [a.info?.vendor, a.info?.architecture].filter(Boolean).join(' ') || 'graphics card';
  } catch { return ''; }
}
export const hasGpu = async () => !!(await gpuName());

const sessions = {};
let runtime;
async function session(name, gpu) {
  runtime ??= (async () => { await script('ai/runtime.js'); ort.env.wasm.wasmBinary = await bytes('runtime'); ort.env.wasm.numThreads = 1; ort.env.webgpu.powerPreference = 'high-performance'; })();
  await runtime;
  return (sessions[name + gpu] ??= (async () => {
    await script(`ai/${name}.js`);
    return ort.InferenceSession.create(await bytes(name), { executionProviders: [gpu ? 'webgpu' : 'wasm'], graphOptimizationLevel: 'all' });
  })().catch(e => { delete sessions[name + gpu]; throw e; }));
}

const context = (width, height) => Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });

/** Canvas pixels as a planar 0..1 RGB tensor, padded by repeating the edge. */
function toTensor(rgba, width, height, pw, ph) {
  const data = new Float32Array(3 * pw * ph), plane = pw * ph;
  for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
    const s = (Math.min(y, height - 1) * width + Math.min(x, width - 1)) * 4, d = y * pw + x;
    data[d] = rgba[s] / 255; data[plane + d] = rgba[s + 1] / 255; data[2 * plane + d] = rgba[s + 2] / 255;
  }
  return new ort.Tensor('float32', data, [1, 3, ph, pw]);
}
/** Copies the (x0, y0, w, h) part of a planar tensor into an ImageData. */
function toImage(data, pw, ph, x0, y0, w, h) {
  const image = new ImageData(w, h), out = image.data, plane = pw * ph;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y + y0) * pw + x + x0, d = (y * w + x) * 4;
    out[d] = data[s] * 255; out[d + 1] = data[plane + s] * 255; out[d + 2] = data[2 * plane + s] * 255; out[d + 3] = 255; // clamped by the array
  }
  return image;
}

async function open(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error('This video cannot be decoded here. Try an H.264 MP4.');
  return { input, track, audio: await input.getPrimaryAudioTrack() };
}
export async function probe(file) {
  const { input, track } = await open(file);
  const duration = await input.computeDuration(), stats = await track.computePacketStats(120);
  const out = { width: track.displayWidth, height: track.displayHeight, duration, fps: stats.averagePacketRate };
  input.dispose?.();
  return out;
}

/** An MP4 writer that carries the source's sound over untouched. */
async function writer(src, canvas, fps) {
  const { width, height } = canvas, output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  // as rich as a video export, and never under half as much again as what came in
  const came = (await src.track.computePacketStats(120)).averageBitrate || 0;
  const opts = { codec: 'avc', bitrate: Math.round(Math.min(200e6, Math.max(width * height * 60 * 0.6 * Math.sqrt(Math.max(30, fps) / 60), 1.5 * came))), keyFrameInterval: 2 };
  if (width * height * fps > 1920 * 1080 * 30) opts.fullCodecString = width * height * fps > 4096 * 2304 * 60 ? 'avc1.64003c' : 'avc1.640034';
  for (let k = 0; k < 2 && !(await canEncodeVideo('avc', opts)); k++) opts.bitrate = Math.round(opts.bitrate / 2); // a weaker encoder gets a smaller ask
  if (!(await canEncodeVideo('avc', opts))) throw new Error(`This device cannot encode ${width}x${height} at ${Math.round(fps)} fps. Pick a smaller size or a lower frame rate.`);
  const video = new CanvasSource(canvas, opts);
  output.addVideoTrack(video);
  let audio = null;
  if (src.audio && output.format.getSupportedAudioCodecs().includes(src.audio.codec)) { audio = new EncodedAudioPacketSource(src.audio.codec); output.addAudioTrack(audio); }
  await output.start();
  return {
    video,
    async finish(from, to) {
      if (audio) {
        let meta = { decoderConfig: await src.audio.getDecoderConfig() };
        for await (const packet of new EncodedPacketSink(src.audio).packets()) {
          const t = packet.timestamp - from;
          if (t < 0) continue;
          if (t > to) break;
          await audio.add(packet.clone({ timestamp: t }), meta); meta = undefined;
        }
      }
      await output.finalize();
      return new Blob([output.target.buffer], { type: 'video/mp4' });
    },
    cancel: () => output.cancel().catch(() => {}),
  };
}

const check = signal => { if (signal?.aborted) throw new Error('Cancelled.'); };
const breathe = () => new Promise(r => setTimeout(r, 0));

/** True when two frames are so different that there is nothing to move between them (a hard cut). */
function isCut(a, b) {
  let sum = 0, n = 0;
  for (let i = 0; i < a.length; i += 4 * 97, n++) sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  return sum / n / 3 > 55;
}

/** New frames at `fps`, the same length and speed as the source. Hard cuts stay hard. */
export async function interpolate(file, { fps = 120, maxSide = 1920, gpu = true, signal, onProgress = () => {} } = {}) {
  const src = await open(file), model = gpu || window.GOJO_FORCE_WASM ? await session('rife', gpu) : null; // no GPU: light mode, blends neighbours
  const k = Math.min(1, maxSide / Math.max(src.track.displayWidth, src.track.displayHeight));
  const width = Math.round((src.track.displayWidth * k) / 2) * 2, height = Math.round((src.track.displayHeight * k) / 2) * 2;
  const pw = Math.ceil(width / 64) * 64, ph = Math.ceil(height / 64) * 64;
  const first = await src.track.getFirstTimestamp(), duration = (await src.track.computeDuration()) - first;
  const total = Math.max(1, Math.round(duration * fps));
  const out = context(width, height), read = context(width, height), mix = context(width, height), sink = new CanvasSink(src.track, { width, height, fit: 'fill', poolSize: 3 });
  const file_ = await writer(src, out.canvas, fps);
  const frames = sink.canvases()[Symbol.asyncIterator]();
  const load = async () => {
    const { value } = await frames.next();
    if (!value) return null;
    read.drawImage(value.canvas, 0, 0, width, height);
    const rgba = read.getImageData(0, 0, width, height).data;
    return { t: value.timestamp - first, rgba, tensor: null };
  };
  let a = await load(), b = await load(), i = 0, made = 0, cuts = 0, cutFor = null;
  try {
    for (; i < total; i++) {
      check(signal);
      const t = i / fps;
      while (b && t >= b.t - 1e-6) { a = b; b = await load(); }
      const alpha = b ? (t - a.t) / (b.t - a.t) : 0;
      let image = null;
      if (alpha > 0.01 && alpha < 0.99) {
        if (isCut(a.rgba, b.rgba)) { if (cutFor !== a) { cuts++; cutFor = a; } }
        else if (!model) {
          out.putImageData(new ImageData(a.rgba, width, height), 0, 0);
          mix.putImageData(new ImageData(b.rgba, width, height), 0, 0);
          out.globalAlpha = alpha; out.drawImage(mix.canvas, 0, 0); out.globalAlpha = 1;
          image = out.getImageData(0, 0, width, height); made++;
        } else {
          a.tensor ??= toTensor(a.rgba, width, height, pw, ph); b.tensor ??= toTensor(b.rgba, width, height, pw, ph);
          const result = await model.run({ img0: a.tensor, img1: b.tensor, timestep: new ort.Tensor('float32', new Float32Array([alpha]), [1]) });
          image = toImage(await result.output.getData(), pw, ph, 0, 0, width, height); made++;
        }
      }
      image ??= new ImageData(b && alpha >= 0.99 ? b.rgba : a.rgba, width, height);
      out.putImageData(image, 0, 0);
      await file_.video.add(t, 1 / fps);
      onProgress((i + 1) / total); await breathe();
    }
    return { blob: await file_.finish(first, duration), width, height, fps, frames: total, made, cuts };
  } catch (e) { await file_.cancel(); throw e; }
  finally { await frames.return?.(); src.input.dispose?.(); }
}

const TILE = 384, PAD = 12; // bigger tiles spend less of each run on overlap
/** One picture through Real-ESRGAN (4x), tile by tile so any size fits in memory, drawn at `scale` into `out`. */
async function upscaleFrame(model, rgba, width, height, out, scale, signal, step) {
  const patch = context(1, 1), tiles = Math.ceil(width / TILE) * Math.ceil(height / TILE);
  let done = 0;
  for (let y = 0; y < height; y += TILE) for (let x = 0; x < width; x += TILE) {
    check(signal);
    const x0 = Math.max(0, x - PAD), y0 = Math.max(0, y - PAD), x1 = Math.min(width, x + TILE + PAD), y1 = Math.min(height, y + TILE + PAD);
    // every tile is the same size where the picture allows, so the GPU reuses its programs
    const tw = TILE + 2 * PAD, th = TILE + 2 * PAD;
    const part = new Uint8ClampedArray((x1 - x0) * (y1 - y0) * 4);
    for (let row = y0; row < y1; row++) part.set(rgba.subarray((row * width + x0) * 4, (row * width + x1) * 4), (row - y0) * (x1 - x0) * 4);
    const result = await model.run({ [model.inputNames[0]]: toTensor(part, x1 - x0, y1 - y0, tw, th) });
    const cw = Math.min(TILE, width - x), ch = Math.min(TILE, height - y);
    const image = toImage(await result[model.outputNames[0]].getData(), tw * 4, th * 4, (x - x0) * 4, (y - y0) * 4, cw * 4, ch * 4);
    patch.canvas.width = cw * 4; patch.canvas.height = ch * 4; patch.putImageData(image, 0, 0);
    out.drawImage(patch.canvas, x * scale, y * scale, cw * scale, ch * scale);
    step(++done / tiles); await breathe();
  }
}

const same = (a, b) => { for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) return false; return true; };

/** A gentle unsharp mask on brightness, so edges firm up without colour fringes. */
function sharpen(ctx, width, height, amount = 0.45) {
  const image = ctx.getImageData(0, 0, width, height), d = image.data, src = d.slice(), row = width * 4;
  for (let y = 1; y < height - 1; y++) for (let i = y * row + 4, end = (y + 1) * row - 4; i < end; i += 4) {
    let delta = 0;
    for (let c = 0; c < 3; c++) delta += src[i + c] - (src[i + c - 4] + src[i + c + 4] + src[i + c - row] + src[i + c + row]) / 4;
    delta = Math.max(-24, Math.min(24, (delta / 3) * amount * 2));
    d[i] += delta; d[i + 1] += delta; d[i + 2] += delta;
  }
  ctx.putImageData(image, 0, 0);
}

export function upscaleSize(width, height, scale) {
  const k = Math.min(scale, 4096 / Math.max(width, height));
  return { scale: k, width: Math.round((width * k) / 2) * 2, height: Math.round((height * k) / 2) * 2 };
}

export async function upscale(file, { scale = 2, sharp = true, footage = 'anime', gpu = true, signal, onProgress = () => {} } = {}) {
  const src = await open(file), model = !(gpu || window.GOJO_FORCE_WASM) ? null // no GPU: light mode, resample and sharpen
    : await session(footage === 'real' ? 'real' : 'esrgan', gpu).catch(e => { // a phone app that updated only its screens has no new model files
      throw footage === 'real' && /Missing/.test(e.message) ? new Error('Install the newest version to get the real-life model.') : e; });
  const w = src.track.displayWidth, h = src.track.displayHeight, size = upscaleSize(w, h, scale);
  if (size.scale <= 1) throw new Error('This video is already at the largest size Gojo can write (4096 wide).');
  const first = await src.track.getFirstTimestamp(), duration = (await src.track.computeDuration()) - first;
  const out = context(size.width, size.height), read = context(w, h), rate = (await src.track.computePacketStats(120)).averagePacketRate;
  out.imageSmoothingQuality = 'high';
  const file_ = await writer(src, out.canvas, rate);
  let count = 0, previous = null, reused = 0;
  try {
    for await (const frame of new CanvasSink(src.track, { poolSize: 2 }).canvases()) {
      read.drawImage(frame.canvas, 0, 0, w, h);
      const at = frame.timestamp - first, length = frame.duration || 1 / rate;
      const step = part => onProgress(Math.min(1, (at + length * part) / duration));
      if (model) {
        const rgba = read.getImageData(0, 0, w, h).data;
        // anime holds drawings for two or three frames: an identical frame is already upscaled on the canvas
        if (previous && same(previous, rgba)) { check(signal); reused++; }
        else {
          await upscaleFrame(model, rgba, w, h, out, size.width / w, signal, step);
          if (sharp) sharpen(out, size.width, size.height, 0.35); // the same amount on red, green and blue: colours stay put
        }
        previous = rgba;
      }
      else { check(signal); out.drawImage(read.canvas, 0, 0, size.width, size.height); sharpen(out, size.width, size.height); }
      await file_.video.add(Math.max(0, frame.timestamp - first), frame.duration || 1 / rate);
      count++; onProgress(Math.min(1, (frame.timestamp - first + (frame.duration || 1 / rate)) / duration)); await breathe();
    }
    return { blob: await file_.finish(first, duration), ...size, fps: rate, frames: count, reused };
  } catch (e) { await file_.cancel(); throw e; }
  finally { src.input.dispose?.(); }
}
