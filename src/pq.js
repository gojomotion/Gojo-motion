// SDR pixels (top-down RGBA) -> HDR10: BT.2020 PQ, 10-bit 4:2:0 (I420P10, limited range), SDR white at 1000 nits.
// Same result as the ffmpeg/zimg recipe `zscale=t=linear:npl=1000, p=bt2020, t=smpte2084`: a 2.4 gamma screen, no tone or colour changes.
export const PQ_COLOR = { primaries: 'bt2020', transfer: 'pq', matrix: 'bt2020-ncl', fullRange: false };
export const WHITE_NITS = 1000;
const M1 = 2610 / 16384, M2 = (2523 / 4096) * 128, C1 = 3424 / 4096, C2 = (2413 / 4096) * 32, C3 = (2392 / 4096) * 32;
const pq = y => { const p = y ** M1; return ((C1 + C2 * p) / (1 + C3 * p)) ** M2; };

export function createPqConverter(width, height) {
  const lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.4);
  // indexed by the fourth root of linear light: PQ is very steep near black
  const N = 16384, curve = Float32Array.from({ length: N + 1 }, (_, i) => pq(((i / N) ** 4 * WHITE_NITS) / 10000));
  const code = v => curve[(Math.sqrt(Math.sqrt(v)) * N + 0.5) | 0] ?? curve[N];
  const Y = width * height, cw = width / 2, ch = height / 2;
  const out = new Uint16Array(Y + 2 * cw * ch), cbAcc = new Float32Array(cw), crAcc = new Float32Array(cw);
  return rgba => {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4, r = lin[rgba[i]], g = lin[rgba[i + 1]], b = lin[rgba[i + 2]];
        const R = code(0.6274 * r + 0.3293 * g + 0.0433 * b), G = code(0.0691 * r + 0.9195 * g + 0.0114 * b), B = code(0.0164 * r + 0.088 * g + 0.8956 * b);
        const l = 0.2627 * R + 0.678 * G + 0.0593 * B;
        out[y * width + x] = (64 + 876 * l + 0.5) | 0;
        cbAcc[x >> 1] += (B - l) / 1.8814; crAcc[x >> 1] += (R - l) / 1.4746;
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
