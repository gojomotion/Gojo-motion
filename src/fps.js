// "FPS method" (the Make_Quality_120fps.bat ritual): every frame kept, timestamps doubled, compressed at a chosen CRF.
// Sound is copied as it is. The picture is never resized, filtered or put through RGB.
import { Input, BlobSource, ALL_FORMATS, VideoSampleSink, Output, Mp4OutputFormat, MovOutputFormat, MkvOutputFormat, WebMOutputFormat, BufferTarget,
  EncodedVideoPacketSource, EncodedPacket, EncodedPacketSink, EncodedAudioPacketSource } from 'mediabunny';

/** Best first: 10-bit HEVC, 8-bit HEVC, H.264 (VP9 for WebM). */
const CODECS = {
  mp4: [['hevc', 'hvc1.2.4.L153.B0', true, 'HEVC 10-bit'], ['hevc', 'hvc1.1.6.L153.B0', false, 'HEVC'], ['avc', 'avc1.640034', false, 'H.264'], ['vp9', 'vp09.00.51.08', false, 'VP9']],
  webm: [['vp9', 'vp09.02.51.10', true, 'VP9 10-bit'], ['vp9', 'vp09.00.51.08', false, 'VP9']],
};
async function pickCodec(container, width, height, framerate) {
  const list = CODECS[container === 'webm' ? 'webm' : 'mp4'];
  // H.264 or HEVC first (everything plays them), constant quality (the nearest thing to CRF) before fixed bitrate; VP9 last in MP4
  const main = list.filter(c => c[0] !== 'vp9'), rest = list.filter(c => c[0] === 'vp9');
  for (const group of [main, rest]) for (const mode of ['quantizer', 'variable']) for (const [codec, str, deep, label] of group) {
    const config = { codec: str, width, height, framerate, bitrateMode: mode, ...(mode === 'variable' && { bitrate: 2e7 }) };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return { codec, str, deep, label, mode }; } catch { /* next */ }
  }
  throw new Error('This device cannot encode video at this size.');
}

/** An 8-bit 4:2:0 frame as 10-bit: the same values, two more bits of room. Other layouts pass through. */
async function deepen(frame) {
  if (frame.format !== 'I420' && frame.format !== 'NV12') return null;
  const rect = frame.visibleRect, w = rect.width, h = rect.height, cw = Math.ceil(w / 2), ch = Math.ceil(h / 2);
  const bytes = new Uint8Array(frame.allocationSize()), layout = await frame.copyTo(bytes);
  const out = new Uint16Array(w * h + 2 * cw * ch);
  const plane = (index, offset, pw, ph, step = 1, shift = 0) => {
    const { offset: from, stride } = layout[index];
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) out[offset + y * pw + x] = bytes[from + y * stride + x * step + shift] << 2;
  };
  plane(0, 0, w, h);
  if (frame.format === 'I420') { plane(1, w * h, cw, ch); plane(2, w * h + cw * ch, cw, ch); }
  else { plane(1, w * h, cw, ch, 2, 0); plane(1, w * h + cw * ch, cw, ch, 2, 1); }
  return out;
}

export async function fpsMethod(file, { crf = 15, signal, onProgress = () => {} } = {}) {
  if (typeof VideoEncoder === 'undefined') throw new Error('This device cannot encode video here.');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new Error('This video cannot be decoded here. Try an H.264 MP4.');
  const audioTrack = await input.getPrimaryAudioTrack();
  const ext = /\.(mov|mkv|webm)$/i.exec(file.name)?.[1].toLowerCase() ?? 'mp4';
  const format = ext === 'mov' ? new MovOutputFormat({ fastStart: 'in-memory' }) : ext === 'mkv' ? new MkvOutputFormat() : ext === 'webm' ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' });
  const width = track.codedWidth, height = track.codedHeight;
  const rate = (await track.computePacketStats(240)).averagePacketRate, first = await track.getFirstTimestamp();
  const duration = (await track.computeDuration()) - first;
  const codec = await pickCodec(ext, width, height, Math.max(1, Math.round(rate / 2)));
  const output = new Output({ format, target: new BufferTarget() });
  const video = new EncodedVideoPacketSource(codec.codec);
  output.addVideoTrack(video, { rotation: track.rotation });
  let audio = null;
  if (audioTrack && format.getSupportedAudioCodecs().includes(audioTrack.codec)) { audio = new EncodedAudioPacketSource(audioTrack.codec); output.addAudioTrack(audio); }
  let failed = null, pending = Promise.resolve(), deep = false, encoder;
  const q = codec.codec === 'vp9' ? Math.round((crf * 63) / 51) : crf;
  const start = () => {
    encoder = new VideoEncoder({
      output: (chunk, meta) => { const packet = EncodedPacket.fromEncodedChunk(chunk); pending = pending.then(() => video.add(packet, meta)).catch(e => { failed = e; }); },
      error: e => { failed = e; },
    });
    encoder.configure({ codec: codec.str, width, height, framerate: Math.max(1, Math.round(rate / 2)), latencyMode: 'quality', bitrateMode: codec.mode,
      ...(codec.mode === 'variable' && { bitrate: Math.round(Math.min(120e6, width * height * (rate / 2) * 0.2 * 2 ** ((15 - crf) / 6))) }) });
  };
  start();
  await output.start();
  try {
    let n = 0, key = -10;
    for await (const sample of new VideoSampleSink(track).samples()) {
      if (signal?.aborted) { sample.close(); throw new Error('Cancelled.'); }
      if (failed) { sample.close(); throw failed; }
      const source = sample.toVideoFrame(), t = Math.max(0, sample.timestamp - first), length = sample.duration || 1 / rate;
      sample.close();
      const timing = { timestamp: Math.round(t * 2e6), duration: Math.round(length * 2e6) };
      const planes = codec.deep ? await deepen(source) : null;
      const frame = planes
        ? new VideoFrame(planes, { format: 'I420P10', codedWidth: source.visibleRect.width, codedHeight: source.visibleRect.height, colorSpace: source.colorSpace.toJSON(), ...timing })
        : new VideoFrame(source, timing);
      deep ||= !!planes || /P1[02]/.test(source.format ?? '');
      source.close();
      const keyFrame = t - key >= 1;
      if (keyFrame) key = t;
      encoder.encode(frame, { keyFrame, ...(codec.mode === 'quantizer' && { [codec.codec]: { quantizer: q } }) }); frame.close(); n++;
      while (encoder.encodeQueueSize > 4 && !failed) await new Promise(r => setTimeout(r, 4));
      onProgress(Math.min(1, (t + length) / duration)); if (n % 4 === 0) await new Promise(r => setTimeout(r, 0));
    }
    await encoder.flush(); await pending; if (failed) throw failed;
    if (audio) {
      let meta = { decoderConfig: await audioTrack.getDecoderConfig() };
      for await (const packet of new EncodedPacketSink(audioTrack).packets()) { await audio.add(packet.clone({ timestamp: Math.max(0, packet.timestamp - first) }), meta); meta = undefined; }
    }
    await output.finalize();
    const label = codec.codec === 'hevc' && !deep ? 'HEVC' : codec.label;
    return { blob: new Blob([output.target.buffer], { type: format.mimeType }), ext, width, height, fps: rate / 2, frames: n, codecLabel: label, constantQuality: codec.mode === 'quantizer' };
  } catch (e) { await output.cancel().catch(() => {}); throw e; }
  finally { if (encoder.state !== 'closed') encoder.close(); input.dispose?.(); }
}
