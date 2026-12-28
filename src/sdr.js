// Canvas pixels -> 8-bit 4:2:0 (I420, BT.709, limited range). We do this ourselves so the colours in the file are
// exactly the ones the labels say: left to the browser, the conversion differs between PCs and encoders.
export const SDR_COLOR = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };

export function createSdrConverter(width, height) {
  const Y = width * height, cw = width / 2, ch = height / 2, out = new Uint8Array(Y + 2 * cw * ch);
  const KR = 0.2126, KG = 0.7152, KB = 0.0722, ky = 219 / 255, ku = 224 / 255 / 1.8556 / 4, kv = 224 / 255 / 1.5748 / 4;
  return rgba => {
    for (let y = 0; y < ch; y++) {
      const top = (height - 1 - 2 * y) * width * 4, bottom = top - width * 4; // readPixels is bottom-up
      for (let x = 0; x < cw; x++) {
        let sr = 0, sg = 0, sb = 0;
        for (let j = 0; j < 4; j++) {
          const i = (j < 2 ? top : bottom) + (2 * x + (j & 1)) * 4, r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
          out[(2 * y + (j >> 1)) * width + 2 * x + (j & 1)] = 16.5 + ky * (KR * r + KG * g + KB * b);
          sr += r; sg += g; sb += b;
        }
        const l = KR * sr + KG * sg + KB * sb;
        out[Y + y * cw + x] = 128.5 + ku * (sb - l);
        out[Y + cw * ch + y * cw + x] = 128.5 + kv * (sr - l);
      }
    }
    return out;
  };
}

/** The best H.264 the device offers at this size and rate: High profile first. */
export async function sdrCodec(width, height, fps, bitrate) {
  const mbs = Math.ceil(width / 16) * Math.ceil(height / 16), perSecond = mbs * fps;
  const level = mbs <= 8704 && perSecond <= 522240 ? '2a' : perSecond <= 983040 ? '33' : '34';
  for (const profile of ['6400', '4d00', '42e0']) {
    const config = { codec: `avc1.${profile}${level}`, width, height, bitrate, framerate: fps, bitrateMode: 'variable', latencyMode: 'quality', avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch { /* try the next one */ }
  }
  return null;
}
