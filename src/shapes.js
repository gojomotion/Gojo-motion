// Shape layers: drawn once to a canvas, then treated like any other picture.
export const SHAPES = {
  rectangle: (g, w, h) => g.rect(0, 0, w, h),
  rounded: (g, w, h) => g.roundRect(0, 0, w, h, Math.min(w, h) / 5),
  circle: (g, w, h) => g.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, 7),
  triangle: (g, w, h) => polygon(g, [[0.5, 0], [1, 1], [0, 1]], w, h),
  star: (g, w, h) => polygon(g, Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.2 : 0.5, a = (i * Math.PI) / 5 - Math.PI / 2; return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]; }), w, h),
  heart: (g, w, h) => { g.moveTo(w / 2, h); g.bezierCurveTo(-w * 0.35, h * 0.45, w * 0.1, -h * 0.25, w / 2, h * 0.25); g.bezierCurveTo(w * 0.9, -h * 0.25, w * 1.35, h * 0.45, w / 2, h); },
  diamond: (g, w, h) => polygon(g, [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], w, h),
};
function polygon(g, points, w, h) { points.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * w, y * h)); g.closePath(); }

/** No fill, a solid colour, or a two-colour linear / radial / sweep gradient, smooth or cut into even bands. */
function paint(g, { fill = 'solid', color, color2 = '#ff3d9a', angle = 90, steps = 0, w, h }) {
  if (fill === 'none') return 'transparent';
  if (fill === 'solid') return color;
  const a = (angle * Math.PI) / 180, x = Math.cos(a), y = Math.sin(a), half = (Math.abs(w * x) + Math.abs(h * y)) / 2;
  const gradient = fill === 'sweep' ? g.createConicGradient(a, w / 2, h / 2) : fill === 'radial' ? g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2)
    : g.createLinearGradient(w / 2 - x * half, h / 2 - y * half, w / 2 + x * half, h / 2 + y * half);
  const mix = k => '#' + [1, 3, 5].map(i => Math.round(parseInt(color.slice(i, i + 2), 16) * (1 - k) + parseInt(color2.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
  if (steps < 2) { gradient.addColorStop(0, color); gradient.addColorStop(1, color2); }
  else for (let i = 0; i < steps; i++) { const c = mix(i / (steps - 1)); gradient.addColorStop(i / steps, c); gradient.addColorStop((i + 1) / steps, c); }
  return gradient;
}

const cache = new Map();
export function shapeSource(layer) {
  const key = [layer.shape, layer.color, layer.w, layer.h, layer.outline, layer.fill, layer.color2, layer.angle, layer.steps].join('|');
  let hit = cache.get(layer.id);
  if (hit?.key === key) return hit.src;
  const c = document.createElement('canvas'), pad = Math.ceil(layer.outline / 2) + 2;
  c.width = layer.w + pad * 2; c.height = layer.h + pad * 2;
  const g = c.getContext('2d'); g.translate(pad, pad); g.beginPath(); SHAPES[layer.shape](g, layer.w, layer.h);
  const style = layer.outline && layer.fill === 'none' ? layer.color : paint(g, layer);
  if (layer.outline) { g.strokeStyle = style; g.lineWidth = layer.outline; g.lineJoin = 'round'; g.stroke(); } else { g.fillStyle = style; g.fill(); }
  const src = { image: c, width: c.width, height: c.height };
  cache.set(layer.id, { key, src });
  return src;
}
