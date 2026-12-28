// SDR canvas pixels -> BT.2020 HLG, 10-bit 4:2:0 (I420P10, limited range).
export const HLG_COLOR = { primaries: 'bt2020', transfer: 'hlg', matrix: 'bt2020-ncl', fullRange: false };
const A = 0.17883277, B = 0.28466892, C = 0.55991073;
const oetf = e => (e <= 1 / 12 ? Math.sqrt(3 * e) : A * Math.log(12 * e - B) + C);
const inverse = s => (s <= 0.5 ? (s * s) / 3 : (Math.exp((s - C) / A) + B) / 12);

/** white: HLG signal level that SDR white maps to. 0.75 is standard brightness, 1.0 is the display's maximum. */
export function createHlgConverter(width, height, white) {
  const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const N = 16384, peak = inverse(white);
  const curve = Float32Array.from({ length: N + 1 }, (_, i) => oetf((i / N) * peak));
  const Y = width * height, cw = width / 2, ch = height / 2;
  const out = new Uint16Array(Y + 2 * cw * ch), cbAcc = new Float32Array(cw), crAcc = new Float32Array(cw);
  return rgba => {
    for (let y = 0; y < height; y++) {
      const row = (height - 1 - y) * width * 4; // readPixels is bottom-up
      for (let x = 0; x < width; x++) {
        const i = row + x * 4, r = lin[rgba[i]], g = lin[rgba[i + 1]], b = lin[rgba[i + 2]];
        const R = curve[((0.6274 * r + 0.3293 * g + 0.0433 * b) * N + 0.5) | 0];
        const G = curve[((0.0691 * r + 0.9195 * g + 0.0114 * b) * N + 0.5) | 0];
        const Bl = curve[((0.0164 * r + 0.088 * g + 0.8956 * b) * N + 0.5) | 0];
        const l = 0.2627 * R + 0.678 * G + 0.0593 * Bl;
        out[y * width + x] = (64 + 876 * l + 0.5) | 0;
        cbAcc[x >> 1] += (Bl - l) / 1.8814; crAcc[x >> 1] += (R - l) / 1.4746;
      }
      if (y & 1) {
        const o = (y >> 1) * cw;
        for (let x = 0; x < cw; x++) { out[Y + o + x] = (512 + 224 * cbAcc[x] + 0.5) | 0; out[Y + cw * ch + o + x] = (512 + 224 * crAcc[x] + 0.5) | 0; }
        cbAcc.fill(0); crAcc.fill(0);
      }
    }
    return out;
  };
}
