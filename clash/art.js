// Original chibi painters. Origin is between the feet; fighter faces +x.
const INK = '#1b1530';
function blob(c, fill, path) { c.beginPath(); path(); c.fillStyle = fill; c.fill(); c.lineWidth = 3.5; c.strokeStyle = INK; c.stroke(); }
const oval = (c, f, x, y, rx, ry, rot = 0) => blob(c, f, () => c.ellipse(x, y, rx, ry, rot, 0, 7));
const poly = (c, f, pts) => blob(c, f, () => { pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); });
function limb(c, color, x1, y1, x2, y2, w = 9) {
  c.lineCap = 'round';
  for (const [s, lw] of [[INK, w + 6], [color, w]]) { c.strokeStyle = s; c.lineWidth = lw; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
}

export const PAINT = {
  tavi(c, { step, swing }) {
    limb(c, '#3a3560', -9, -28, -11 - step, -5); limb(c, '#3a3560', 9, -28, 11 + step, -5);
    // scarf tail
    poly(c, '#e8604c', [[-8, -60], [-48, -68 + step], [-40, -54 + step], [-55, -46 + step], [-8, -50]]);
    limb(c, '#f2b134', -14, -52, -24, -34);
    poly(c, '#f2b134', [[-17, -62], [17, -62], [25, -24], [-25, -24]]);
    poly(c, '#fff1d0', [[-5, -60], [5, -60], [3, -26], [-3, -26]]);
    oval(c, '#e8604c', 0, -61, 19, 7);
    oval(c, '#c98a62', 2, -90, 30, 28);
    // teal hair with a tied tuft
    oval(c, '#168c8c', -24, -126, 11, 13, -0.6);
    poly(c, '#168c8c', [[-30, -82], [-36, -108], [-18, -122], [6, -125], [28, -113], [35, -94], [20, -103], [12, -95], [2, -106], [-12, -97], [-20, -100], [-22, -76]]);
    limb(c, '#6b4a2e', -28, -100, 30, -100, 4);
    for (const x of [1, 24]) { oval(c, '#ffd66b', x, -90, 10, 10); oval(c, INK, x + 2, -89, 3, 4); }
    c.strokeStyle = INK; c.lineWidth = 2.5; c.beginPath(); c.arc(14, -76, 6, 0.3, 2.8); c.stroke();
    const hx = swing ? 46 : 25, hy = swing ? -52 : -36;
    limb(c, '#f2b134', 13, -52, hx, hy); oval(c, '#c98a62', hx, hy, 8, 8);
  },
  morrow(c, { step, swing }) {
    limb(c, '#22332f', -10, -28, -13 - step, -5, 11); limb(c, '#22332f', 10, -28, 13 + step, -5, 11);
    // four arms: back pair first
    const skin = '#7fd0a4';
    limb(c, skin, -13, -56, -37, -72); oval(c, skin, -39, -74, 7, 7);
    limb(c, skin, -13, -44, -35, -28); oval(c, skin, -37, -27, 7, 7);
    poly(c, '#4b2e46', [[-20, -64], [20, -64], [33, -16], [18, -22], [8, -12], [-4, -22], [-18, -12], [-33, -18]]);
    poly(c, '#d9c58a', [[-16, -44], [16, -44], [18, -35], [-18, -35]]);
    oval(c, skin, 1, -92, 30, 28);
    // antennae
    for (const s of [-1, 1]) {
      limb(c, '#d9c58a', s * 10, -116, s * 28, -145, 3);
      oval(c, '#d9c58a', s * 31, -148, 6, 11, s * 0.8);
    }
    // bone moth mask
    poly(c, '#f4ecd8', [[-28, -118], [2, -108], [32, -118], [30, -92], [14, -84], [3, -95], [-8, -84], [-27, -92]]);
    for (const x of [-12, 17]) { oval(c, INK, x, -100, 7, 5, x < 0 ? 0.4 : -0.4); oval(c, '#ffb03a', x + 1, -100, 3, 2.5); }
    poly(c, '#ffffff', [[0, -76], [5, -68], [9, -76]]);
    c.strokeStyle = INK; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-6, -77); c.lineTo(17, -76); c.stroke();
    const a = swing ? [52, -66] : [34, -62], b = swing ? [50, -38] : [32, -30];
    limb(c, skin, 14, -56, ...a); oval(c, skin, ...a, 8, 8);
    limb(c, skin, 14, -42, ...b); oval(c, skin, ...b, 8, 8);
  },
};

export function drawShot(c, s, floor, time) {
  c.save();
  if (s.kind === 'disc') {
    c.translate(s.x, s.y); c.rotate(time * 14);
    const pts = []; for (let i = 0; i < 16; i++) { const r = i % 2 ? 17 : 31, a = i * Math.PI / 8; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
    poly(c, '#ffd66b', pts); oval(c, '#e8604c', 0, 0, 9, 9);
  } else {
    c.translate(s.x, floor);
    if (s.t < 0.7) {
      c.globalAlpha = 0.45 + 0.35 * Math.sin(time * 25);
      oval(c, '#b64fd8', 0, 0, 70, 12);
    } else {
      const h = 130 * Math.min(1, (s.t - 0.7) * 9);
      for (const [x, k] of [[-46, .6], [-18, .85], [12, 1], [42, .7]]) poly(c, '#6fae5a', [[x - 14, 4], [x + 6, -h * k], [x + 14, 4]]);
    }
  }
  c.restore();
}
