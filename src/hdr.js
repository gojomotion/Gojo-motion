// "TikTok HDR": re-writes a video as 10-bit HLG with its white at the screen's HDR peak, without clipping colours.
import { Input, BlobSource, ALL_FORMATS, CanvasSink, Output, Mp4OutputFormat, BufferTarget, EncodedVideoPacketSource, EncodedPacket,
  EncodedPacketSink, EncodedAudioPacketSource } from 'mediabunny';
import { createBrightConverter, HLG_COLOR } from './hlg.js';
import { hdrCodec } from './export.js';

/** `glow` 0..1: 0 keeps the picture's own contrast and is just brighter; 1 lifts shadows and mid-tones hard. */
export async function hdrBoost(file, { glow = 0.4, signal, onProgress = () => {} } = {}) {
  if (typeof VideoEncoder === 'undefined') throw new Error('This device cannot encode video here.');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error('This video cannot be decoded here. Try an H.264 MP4.');
  const audioTrack = await input.getPrimaryAudioTrack();
  const width = track.displayWidth & ~1, height = track.displayHeight & ~1; // same size as the source
  const rate = (await track.computePacketStats(120)).averagePacketRate, first = await track.getFirstTimestamp();
  const duration = (await track.computeDuration()) - first;
  const codec = await hdrCodec(width, height, Math.round(rate));
  if (!codec) throw new Error('HDR needs a 10-bit video encoder, which this device does not offer. Try the PC app.');
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new EncodedVideoPacketSource(codec.codec);
  output.addVideoTrack(video);
  let audio = null;
  if (audioTrack && output.format.getSupportedAudioCodecs().includes(audioTrack.codec)) { audio = new EncodedAudioPacketSource(audioTrack.codec); output.addAudioTrack(audio); }
  let failed = null, pending = Promise.resolve();
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta?.decoderConfig) meta = { ...meta, decoderConfig: { ...meta.decoderConfig, colorSpace: HLG_COLOR } };
      const packet = EncodedPacket.fromEncodedChunk(chunk);
      pending = pending.then(() => video.add(packet, meta)).catch(e => { failed = e; });
    },
    error: e => { failed = e; },
  });
  encoder.configure({ codec: codec.str, width, height, framerate: Math.round(rate), bitrate: Math.round(Math.min(100e6, width * height * rate * 0.3)) });
  const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
  const convert = createBrightConverter(width, height, glow);
  await output.start();
  try {
    let n = 0, key = -10;
    for await (const frame of new CanvasSink(track, { poolSize: 2 }).canvases()) {
      if (signal?.aborted) throw new Error('Cancelled.');
      if (failed) throw failed;
      ctx.drawImage(frame.canvas, 0, 0);
      const t = Math.max(0, frame.timestamp - first), length = frame.duration || 1 / rate;
      const out = new VideoFrame(convert(ctx.getImageData(0, 0, width, height).data), { format: 'I420P10', codedWidth: width, codedHeight: height,
        timestamp: Math.round(t * 1e6), duration: Math.round(length * 1e6), colorSpace: HLG_COLOR });
      const keyFrame = t - key >= 2;
      if (keyFrame) key = t;
      encoder.encode(out, { keyFrame }); out.close(); n++;
      while (encoder.encodeQueueSize > 4 && !failed) await new Promise(r => setTimeout(r, 4));
      onProgress(Math.min(1, (t + length) / duration)); await new Promise(r => setTimeout(r, 0));
    }
    await encoder.flush(); await pending; if (failed) throw failed;
    if (audio) {
      let meta = { decoderConfig: await audioTrack.getDecoderConfig() };
      for await (const packet of new EncodedPacketSink(audioTrack).packets()) {
        if (packet.timestamp < first) continue;
        await audio.add(packet.clone({ timestamp: packet.timestamp - first }), meta); meta = undefined;
      }
    }
    await output.finalize();
    return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }), width, height, fps: rate, frames: n, codecLabel: codec.label };
  } catch (e) { await output.cancel().catch(() => {}); throw e; }
  finally { if (encoder.state !== 'closed') encoder.close(); input.dispose?.(); }
}
