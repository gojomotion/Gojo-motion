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

/**
 * SDR pixels (top-down RGBA) -> HLG at full brightness. White lands on the HDR peak. Each pixel's red, green and blue are
 * scaled by one shared factor, so hues and saturation stay put and nothing clips to white. The factor also undoes the
 * slight contrast boost (gamma 1.2) that an HLG screen adds. `glow` lifts darker parts without moving black or white.
 */
export function createBrightConverter(width, height, glow) {
  const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const N = 4096, k = 1 + 3 * glow;
  // indexed by sqrt(luminance), for fine steps in the shadows
  const gain = Float32Array.from({ length: N + 1 }, (_, i) => { const y = Math.max(1e-6, (i / N) ** 2), lifted = (y * k) / (1 + (k - 1) * y); return (lifted / y) * lifted ** (1 / 1.2 - 1); });
  const curve = Float32Array.from({ length: N * 4 + 1 }, (_, i) => oetf(i / (N * 4)));
  const Y = width * height, cw = width / 2, ch = height / 2;
  const out = new Uint16Array(Y + 2 * cw * ch), cbAcc = new Float32Array(cw), crAcc = new Float32Array(cw);
  return rgba => {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4, r = lin[rgba[i]], g = lin[rgba[i + 1]], b = lin[rgba[i + 2]];
        let R = 0.6274 * r + 0.3293 * g + 0.0433 * b, G = 0.0691 * r + 0.9195 * g + 0.0114 * b, B2 = 0.0164 * r + 0.088 * g + 0.8956 * b;
        let f = gain[(Math.sqrt(0.2627 * R + 0.678 * G + 0.0593 * B2) * N + 0.5) | 0];
        const top = Math.max(R, G, B2);
        if (top * f > 1) f = 1 / top; // a saturated colour stops at the peak with its hue intact
        R = curve[(R * f * N * 4 + 0.5) | 0]; G = curve[(G * f * N * 4 + 0.5) | 0]; B2 = curve[(B2 * f * N * 4 + 0.5) | 0];
        const l = 0.2627 * R + 0.678 * G + 0.0593 * B2;
        out[y * width + x] = (64 + 876 * l + 0.5) | 0;
        cbAcc[x >> 1] += (B2 - l) / 1.8814; crAcc[x >> 1] += (R - l) / 1.4746;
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
