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

const cache = new Map();
export function shapeSource(layer) {
  const key = [layer.shape, layer.color, layer.w, layer.h, layer.outline].join('|');
  let hit = cache.get(layer.id);
  if (hit?.key === key) return hit.src;
  const c = document.createElement('canvas'), pad = Math.ceil(layer.outline / 2) + 2;
  c.width = layer.w + pad * 2; c.height = layer.h + pad * 2;
  const g = c.getContext('2d'); g.translate(pad, pad); g.beginPath(); SHAPES[layer.shape](g, layer.w, layer.h);
  if (layer.outline) { g.strokeStyle = layer.color; g.lineWidth = layer.outline; g.lineJoin = 'round'; g.stroke(); } else { g.fillStyle = layer.color; g.fill(); }
  const src = { image: c, width: c.width, height: c.height };
  cache.set(layer.id, { key, src });
  return src;
}
