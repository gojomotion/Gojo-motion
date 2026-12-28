// Effect registry. To add an effect, add one entry here; the UI, keyframes and renderer pick it up.
// motion(p, t, s, ctx): moves the layer. Must be a pure function of time (motion blur samples it between frames).
// look(p, t, s, ctx): changes pixels (uniforms of the layer shader).
import { project, valueAt, isKeyed } from './model.js';
import { allMarkers } from './markers.js';
import { FILTERS } from './filters.js';

const P = (key, name, min, max, step, def) => ({ key, name, min, max, step, def });
/** A setting that starts out animated: from -> to over `secs`, so a transition moves as soon as it is added. */
const A = (key, name, min, max, from, to, secs = 0.5) => ({ key, name, min, max, step: 1, def: to, anim: [from, to, secs] });
/** A colour setting (not keyframed). */
const C = (key, name, def) => ({ key, name, def, color: true });
/** A pick-one setting; the value is the option's number. */
const O = (key, name, options) => ({ key, name, options, def: 0 });
const LUM = [0.2126, 0.7152, 0.0722], RED = [1, 0, 0], GREEN = [0, 1, 0], BLUE = [0, 0, 1];
const CHANNEL_RGBL = [RED, GREEN, BLUE, LUM], CHANNEL_LRGB = [LUM, RED, GREEN, BLUE];
function mapSettings(s, p, channels, first, second) {
  s.mapA = channels[Math.round(first)]; s.mapB = channels[Math.round(second)];
  s.mapEdges = Math.round(p.edges ?? 1); s.mapCenter = p.fromCenter ?? 0; s.mapInvert = p.invert ?? 0;
}
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const rad = d => (d * Math.PI) / 180;
/** How many swings have gone by at time t. A keyframed frequency adds up over time, so ramps speed up and slow down smoothly. */
export function cycles(f, t) {
  if (!isKeyed(f)) return f * t;
  if (t <= 0) return valueAt(f, 0) * t;
  const stops = [0, ...f.keys.map(k => k.t).filter(x => x > 0 && x < t), t];
  let sum = 0;
  for (let i = 1; i < stops.length; i++) {
    const n = 32, h = (stops[i] - stops[i - 1]) / n;
    for (let j = 0; j < n; j++) sum += valueAt(f, stops[i - 1] + (j + 0.5) * h) * h;
  }
  return sum;
}
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Smooth value noise in -1..1. */
const noise = (x, seed) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(i + seed * 57) * (1 - u) + hash(i + 1 + seed * 57) * u) * 2 - 1; };
/** Seconds since the last beat (every `every` beats) and that beat's number. */
export function beat(T, every = 1) {
  const marks = allMarkers();
  if (marks.length > 1) {
    let i = marks.length - 1;
    while (i >= 0 && marks[i] > T + 1e-6) i--;
    if (i < 0) return { since: 1e9, n: 0, len: 1 };
    const at = i - (i % every), len = (marks[at + every] ?? marks[at] + (60 / project.bpm) * every) - marks[at];
    return { since: Math.max(0, T - marks[at]), n: at / every, len };
  }
  const len = (60 / project.bpm) * every, x = T - project.beatOffset;
  if (x < 0) return { since: 1e9, n: 0, len };
  const n = Math.floor(x / len + 1e-6);
  return { since: Math.max(0, x - n * len), n, len };
}

export const EFFECTS = {
  autoShake: { name: 'Auto-Shake', group: 'Shake',
    params: [P('magnitude', 'Magnitude', 0, 400, 1, 40), P('frequency', 'Frequency (Hz)', 0.1, 30, 0.1, 8), P('angle', 'Angle', 0, 360, 1, 0), P('spread', 'Side wobble %', 0, 100, 1, 40), P('tilt', 'Tilt', 0, 30, 0.5, 0), P('seed', 'Seed', 0, 99, 1, 1)],
    motion(p, t, s) {
      const a = noise(t * p.frequency, p.seed) * p.magnitude, b = noise(t * p.frequency, p.seed + 11) * p.magnitude * (p.spread / 100);
      const c = Math.cos(rad(p.angle)), sn = Math.sin(rad(p.angle));
      s.x += a * c - b * sn; s.y += a * sn + b * c; s.rot += rad(noise(t * p.frequency, p.seed + 23) * p.tilt);
    } },
  // Settings and behaviour follow Alight Motion's published effect guide. Depth and Orbit are not spelled out there.
  oscillate: { name: 'Oscillate', group: 'Shake',
    params: [O('direction', 'Direction', ['Angle', 'Depth', 'Orbit']), P('angle', 'Angle', -3600, 3600, 0.1, 45), P('frequency', 'Frequency (Hz)', 0, 16, 0.01, 2),
      P('magnitude', 'Magnitude', 0, 4000, 1, 25), O('wave', 'Wave', ['Sine', 'Triangle']), P('phase', 'Phase', 0, 1000, 0.01, 0)],
    motion(p, t, s, c) {
      const raw = c.raw ?? p, old = raw.direction === undefined; // projects from B1 and earlier: phase was in degrees
      const x = cycles(raw.frequency ?? p.frequency, t) + (old ? p.phase / 360 : p.phase);
      const wave = a => { const v = Math.sin(2 * Math.PI * a); return p.wave === 1 ? (2 / Math.PI) * Math.asin(v) : v; };
      const way = Math.round(p.direction ?? 0), along = way === 1 ? 0 : p.magnitude * wave(x);
      const deep = way === 0 ? 0 : p.magnitude * wave(way === 1 ? x : x + 0.25);
      s.x += Math.cos(rad(p.angle)) * along; s.y += Math.sin(rad(p.angle)) * along;
      s.scale *= 1800 / Math.max(200, 1800 - deep); // same camera as the Z position
      if (old && raw.zoom) s.scale *= 1 + (valueAt(raw.zoom, t) / 100) * wave(x);
    } },
  beatShake: { name: 'Beat Shake', group: 'Shake',
    params: [P('magnitude', 'Magnitude', 0, 400, 1, 90), P('angle', 'Angle', 0, 360, 1, 90), P('frequency', 'Wobble (Hz)', 1, 30, 0.5, 9), P('decay', 'Settle speed', 1, 20, 0.5, 8), P('zoom', 'Zoom punch %', 0, 60, 1, 12), P('tilt', 'Tilt', 0, 30, 0.5, 3), P('every', 'Every N beats', 1, 8, 1, 1)],
    motion(p, t, s, c) {
      const b = beat(c.T, p.every); if (b.since > b.len) return;
      const env = Math.exp(-p.decay * b.since), dir = b.n % 2 ? -1 : 1, w = Math.sin(2 * Math.PI * p.frequency * b.since) * env * dir;
      s.x += Math.cos(rad(p.angle)) * p.magnitude * w; s.y += Math.sin(rad(p.angle)) * p.magnitude * w;
      s.rot += rad(p.tilt * w); s.scale *= 1 + (p.zoom / 100) * env;
    } },
  zoomPulse: { name: 'Zoom Pulse', group: 'Motion',
    params: [P('amount', 'Amount %', -50, 100, 1, 25), P('speed', 'Snap back speed', 1, 20, 0.5, 6), P('every', 'Every N beats', 1, 8, 1, 2)],
    motion(p, t, s, c) { const b = beat(c.T, p.every); if (b.since <= b.len) s.scale *= 1 + (p.amount / 100) * Math.exp(-p.speed * b.since); } },
  spinIn: { name: 'Spin In', group: 'Motion',
    params: [P('duration', 'Duration (s)', 0.1, 2, 0.05, 0.45), P('turns', 'Turns', -2, 2, 0.25, 0.5), P('zoom', 'Start scale %', 10, 300, 1, 180)],
    motion(p, t, s) { const k = Math.min(1, Math.max(0, t / p.duration)), e = 1 - (1 - k) ** 3; s.rot += rad(360 * p.turns) * (1 - e); s.scale *= p.zoom / 100 + (1 - p.zoom / 100) * e; } },
  tiles: { name: 'Tiles', group: 'Distortion', params: [P('count', 'Tiles across', 0.2, 12, 0.1, 3), P('mirror', 'Mirror (0/1)', 0, 1, 1, 1)],
    look(p, t, s) { s.tiles = p.count; s.tileMirror = p.mirror; } },
  // Settings and behaviour follow Alight Motion's published effect guide: this layer is only the map. It turns invisible
  // and bends what is behind it; black moves nothing, white moves the full amount.
  displace: { name: 'Displacement Map', group: 'Distortion', params: [P('x', 'Offset X', -1000, 1000, 1, 60), P('y', 'Offset Y', -1000, 1000, 1, 60),
      O('channelX', 'X uses', ['Red', 'Green', 'Blue', 'Luminance']), { ...O('channelY', 'Y uses', ['Red', 'Green', 'Blue', 'Luminance']), def: 1 },
      { ...O('edges', 'Edges', ['Repeat', 'Mirror', 'Clear', 'Tile']), def: 1 }, O('fromCenter', 'From center', ['Off', 'On']), O('invert', 'Invert', ['Off', 'On'])],
    look(p, t, s) { s.map = 1; s.dispX = p.x; s.dispY = p.y; mapSettings(s, p, CHANNEL_RGBL, p.channelX ?? 0, p.channelY ?? 1); } },
  wipe: { name: 'Wipe', group: 'Transitions', params: [A('progress', 'Progress %', 0, 100, 0, 100), P('angle', 'Angle', 0, 360, 1, 0), P('feather', 'Feather', 0, 600, 1, 20)],
    look(p, t, s) { s.wipe = 1; s.progress = p.progress / 100; s.wipeAngle = rad(p.angle); s.wipeFeather = p.feather; } },
  radialWipe: { name: 'Radial Wipe', group: 'Transitions', params: [A('progress', 'Amount %', 0, 100, 0, 100), O('direction', 'Direction', ['Clockwise', 'Counterclockwise', 'Both ways']), P('count', 'Number of wipes', 1, 24, 1, 1), P('angle', 'Start angle', 0, 360, 1, 0), P('feather', 'Feather', 0, 90, 1, 2)],
    look(p, t, s) { s.wipe = 2; s.progress = p.progress / 100; s.wipeAngle = rad(p.angle - 90); s.wipeFeather = p.feather / 360; s.wipeDir = p.direction ?? 0; s.wipeCount = Math.max(1, Math.round(p.count ?? 1)); } },
  // The layer wraps around a turning cube, controls as Alight Motion has them. Spin 0/0 shows the layer untouched.
  cubeFlip: { name: '3D Cube', group: '3D', params: [P('spinY', 'Spin Y', -1080, 1080, 1, 35), P('spinX', 'Spin X', -1080, 1080, 1, 25), { ...P('lighting', 'Lighting', 0, 1, 0.01, 0.6), digits: 2 }],
    look(p, t, s) { s.spin = { x: rad(p.spinX), y: -rad(p.spinY), light: p.lighting }; } },
  cube: { name: 'Cube', group: '3D', params: [P('rotationX', 'Rotation X', -3600, 3600, 1, -20), P('rotationY', 'Rotation Y', -3600, 3600, 1, 35), P('rotationZ', 'Rotation Z', -3600, 3600, 1, 0),
      P('width', 'Width', 0.01, 10, 0.01, 1), P('height', 'Height', 0.01, 10, 0.01, 1), P('depth', 'Depth', 0.01, 10, 0.01, 1), P('size', 'Scale', 0.01, 10, 0.01, 0.5), O('shading', 'Shading', ['Lit', 'Flat'])],
    look(p, t, s) { s.box = { turn: [rad(p.rotationX), rad(p.rotationY), rad(p.rotationZ)], size: [p.width, p.height, p.depth], scale: p.size, shade: p.shading === 1 ? 0 : 1 }; } },
  pageCurl: { name: 'Page Curl', group: 'Transitions', params: [A('progress', 'Progress %', 0, 100, 0, 100, 0.8), P('angle', 'Angle', 0, 360, 1, 20), P('radius', 'Curl radius', 20, 500, 1, 140)],
    look(p, t, s) { if (p.progress > 0) { s.curl = p.progress / 100; s.curlAngle = rad(p.angle); s.curlRadius = p.radius; } } },
  longShadow: { name: 'Long Shadow', group: 'Color & Light', params: [P('angle', 'Angle', 0, 360, 1, 45), P('length', 'Length', 0, 1200, 1, 250), P('opacity', 'Opacity %', 0, 100, 1, 100), P('fade', 'Fade %', 0, 100, 1, 35), C('color', 'Color', '#000000')],
    look(p, t, s) { s.shadowX = Math.cos(rad(p.angle)) * p.length; s.shadowY = Math.sin(rad(p.angle)) * p.length; s.shadow = p.opacity / 100; s.shadowFade = p.fade / 100; s.shadowColor = rgb(p.color ?? '#000000'); } },
  polarDisplace: { name: 'Polar Displacement Map', group: 'Distortion', params: [P('angle', 'Angle', -3600, 3600, 0.1, 180), P('inset', 'Inset/Outset', -1000, 1000, 0.1, 0),
      O('channelA', '\u03c6 (turn) uses', ['Luminance', 'Red', 'Green', 'Blue']), O('channelR', '\u03c1 (in/out) uses', ['Luminance', 'Red', 'Green', 'Blue']),
      { ...O('edges', 'Edges', ['Repeat', 'Mirror', 'Clear', 'Tile']), def: 1 }, P('centerX', 'Center X', -5000, 5000, 1, 0), P('centerY', 'Center Y', -5000, 5000, 1, 0),
      O('fromCenter', 'From center', ['Off', 'On']), O('invert', 'Invert', ['Off', 'On'])],
    look(p, t, s) { s.map = 2; s.polarAngle = rad(p.angle); s.polarInset = p.inset; s.centerX = p.centerX ?? 0; s.centerY = p.centerY ?? 0; mapSettings(s, p, CHANNEL_LRGB, p.channelA ?? 0, p.channelR ?? 0); } },
  copyBackground: { name: 'Copy Background', group: 'Matte & Mask', params: [], look(p, t, s) { s.copyBg = 1; } },
  gradient: { name: 'Gradient', group: 'Color & Light', params: [C('from', 'Start color', '#000000'), C('to', 'End color', '#ffffff'), P('angle', 'Angle', 0, 360, 1, 90), P('radial', 'Radial (0/1)', 0, 1, 1, 0), P('amount', 'Amount %', 0, 100, 1, 100)],
    look(p, t, s) { s.gradient = p.amount / 100; s.gradA = rgb(p.from); s.gradB = rgb(p.to); s.gradAngle = rad(p.angle); s.gradRadial = p.radial; } },
  posterize: { name: 'Posterize', group: 'Color & Light', params: [P('level', 'Level', 2, 64, 1, 4)], look(p, t, s) { s.levels = Math.round(p.level); } },
  glass: { name: 'Glass', group: 'Distortion', params: [P('blur', 'Blur', 0, 60, 1, 18), P('frost', 'Frost', 0, 60, 1, 6), P('tint', 'White tint %', 0, 100, 1, 15)],
    look(p, t, s) { s.copyBg = 1; s.blur += p.blur; s.frost = p.frost; s.flash += p.tint / 250; } },
  dropShadow: { name: 'Drop Shadow', group: 'Color & Light', params: [P('angle', 'Angle', 0, 360, 1, 45), P('distance', 'Distance', 0, 600, 1, 40), P('softness', 'Softness', 0, 200, 1, 24), P('opacity', 'Opacity %', 0, 100, 1, 65), P('fade', 'Fade %', 0, 100, 1, 0), C('color', 'Color', '#000000')],
    look(p, t, s) { s.shadowX = Math.cos(rad(p.angle)) * p.distance; s.shadowY = Math.sin(rad(p.angle)) * p.distance; s.shadow = p.opacity / 100; s.shadowSoft = p.softness; s.shadowDrop = 1; s.shadowFade = (p.fade ?? 0) / 100; s.shadowColor = rgb(p.color ?? '#000000'); } },
  crop: { name: 'Crop', group: 'Matte & Mask', params: [O('ratio', 'Ratio', ['Free', '1:1', '4:5', '9:16', '16:9', '4:3', '3:4']), P('left', 'Left %', 0, 100, 1, 0), P('right', 'Right %', 0, 100, 1, 0), P('top', 'Top %', 0, 100, 1, 0), P('bottom', 'Bottom %', 0, 100, 1, 0)],
    look(p, t, s) { s.crop = [p.left / 100, p.top / 100, p.right / 100, p.bottom / 100]; s.ratio = [0, 1, 4 / 5, 9 / 16, 16 / 9, 4 / 3, 3 / 4][p.ratio]; } },
  simpleCrop: { name: 'Simple Crop', group: 'Transitions', params: [A('progress', 'Progress %', 0, 100, 0, 100), O('from', 'Open from', ['Middle', 'Left', 'Right', 'Top', 'Bottom'])],
    look(p, t, s) { const k = 1 - p.progress / 100; s.crop = [[k / 2, k / 2, k / 2, k / 2], [0, 0, k, 0], [k, 0, 0, 0], [0, 0, 0, k], [0, k, 0, 0]][p.from]; } },
  jitter: { name: 'Jitter', group: 'Shake', params: [P('amount', 'Amount', 0, 200, 1, 22), P('rate', 'Jumps per second', 1, 60, 1, 30), P('tilt', 'Tilt', 0, 20, 0.5, 1)],
    motion(p, t, s) { const n = Math.floor(t * p.rate); s.x += (hash(n) * 2 - 1) * p.amount; s.y += (hash(n + 31) * 2 - 1) * p.amount; s.rot += rad((hash(n + 77) * 2 - 1) * p.tilt); } },
  quake: { name: 'Earthquake', group: 'Shake', params: [P('magnitude', 'Magnitude', 0, 400, 1, 110), P('decay', 'Settle time (s)', 0.1, 5, 0.1, 0.8), P('zoom', 'Zoom kick %', 0, 60, 1, 12)],
    motion(p, t, s) { const k = Math.exp(-3 * t / p.decay); s.x += noise(t * 17, 3) * p.magnitude * k; s.y += noise(t * 19, 9) * p.magnitude * k; s.rot += rad(noise(t * 13, 5) * 6 * k); s.scale *= 1 + (p.zoom / 100) * k; } },
  beatPunch: { name: 'Beat Punch', group: 'Shake', params: [P('zoom', 'Punch %', 0, 100, 1, 22), P('tilt', 'Tilt', 0, 30, 0.5, 5), P('snap', 'Snap back', 2, 30, 0.5, 11), P('every', 'Every N beats', 1, 8, 1, 1)],
    motion(p, t, s, c) { const b = beat(c.T, p.every), k = Math.exp(-p.snap * b.since); s.scale *= 1 + (p.zoom / 100) * k; s.rot += rad(p.tilt * k * (b.n % 2 ? -1 : 1)); } },
  pendulum: { name: 'Pendulum', group: 'Motion', params: [P('angle', 'Swing angle', 0, 90, 1, 12), P('frequency', 'Swings per second', 0.1, 10, 0.1, 1), P('pivot', 'Hang point above', 0, 3000, 1, 960)],
    motion(p, t, s) { const a = rad(p.angle) * Math.sin(2 * Math.PI * p.frequency * t); s.x -= Math.sin(a) * p.pivot; s.y += (Math.cos(a) - 1) * p.pivot; s.rot += a; } },
  bounceMove: { name: 'Bounce', group: 'Motion', params: [P('height', 'Height', 0, 1500, 1, 180), P('frequency', 'Bounces per second', 0.1, 10, 0.1, 2), P('squash', 'Squash %', 0, 50, 1, 8)],
    motion(p, t, s) { const k = Math.abs(Math.sin(Math.PI * p.frequency * t)); s.y -= p.height * k; s.scale *= 1 + (p.squash / 100) * (1 - k); } },
  drift: { name: 'Slow Zoom', group: 'Motion', params: [P('speed', 'Zoom % per second', -50, 50, 0.5, 8), P('turn', 'Turn per second', -30, 30, 0.5, 0)],
    motion(p, t, s) { s.scale *= Math.max(0.05, 1 + (p.speed / 100) * t); s.rot += rad(p.turn * t); } },
  spinLoop: { name: 'Spin', group: 'Motion', params: [P('speed', 'Turns per second', -5, 5, 0.05, 0.5)], motion(p, t, s) { s.rot += 2 * Math.PI * p.speed * t; } },
  wideAngle: { name: 'Wide Angle', group: 'Distortion', params: [P('amount', 'Amount %', -60, 300, 1, 130)], look(p, t, s) { s.lens += p.amount / 100; } },
  ripple: { name: 'Circular Ripple', group: 'Distortion', params: [P('strength', 'Strength', 0, 150, 1, 30), P('wavelength', 'Ring spacing', 20, 600, 5, 180), P('speed', 'Speed (rings/s)', -10, 10, 0.1, 2), P('beatOnly', 'Only on beat (0/1)', 0, 1, 1, 0)],
    look(p, t, s, c) { s.ripple = p.strength * (p.beatOnly ? Math.exp(-5 * beat(c.T).since) : 1); s.rippleLength = p.wavelength; s.ripplePhase = 2 * Math.PI * p.speed * t; } },
  circleMask: { name: 'Circle Mask', group: 'Matte & Mask', params: [P('x', 'Center X', -1080, 1080, 1, 0), P('y', 'Center Y', -1920, 1920, 1, 0), P('size', 'Radius', 0, 2200, 1, 400), P('feather', 'Feather', 0, 400, 1, 20), P('invert', 'Invert (0/1)', 0, 1, 1, 0)],
    look(p, t, s) { s.mask = 1; s.maskX = p.x; s.maskY = p.y; s.maskW = p.size; s.maskH = p.size; s.feather = p.feather; s.maskInvert = p.invert; } },
  rectMask: { name: 'Rectangle Mask', group: 'Matte & Mask', params: [P('x', 'Center X', -1080, 1080, 1, 0), P('y', 'Center Y', -1920, 1920, 1, 0), P('width', 'Width', 0, 4000, 1, 700), P('height', 'Height', 0, 4000, 1, 900), P('feather', 'Feather', 0, 400, 1, 10), P('invert', 'Invert (0/1)', 0, 1, 1, 0)],
    look(p, t, s) { s.mask = 2; s.maskX = p.x; s.maskY = p.y; s.maskW = p.width / 2; s.maskH = p.height / 2; s.feather = p.feather; s.maskInvert = p.invert; } },
  splitMask: { name: 'Split Mask', group: 'Matte & Mask', params: [P('x', 'Center X', -1080, 1080, 1, 0), P('y', 'Center Y', -1920, 1920, 1, 0), P('angle', 'Angle', 0, 360, 1, 0), P('feather', 'Feather', 0, 400, 1, 20), P('invert', 'Invert (0/1)', 0, 1, 1, 0)],
    look(p, t, s) { s.mask = 3; s.maskX = p.x; s.maskY = p.y; s.maskW = Math.cos(rad(p.angle)); s.maskH = Math.sin(rad(p.angle)); s.feather = p.feather; s.maskInvert = p.invert; } },
  pixelate: { name: 'Pixelate', group: 'Distortion', params: [P('size', 'Block size', 1, 120, 1, 24)], look(p, t, s) { s.pixel = p.size; } },
  swirl: { name: 'Swirl', group: 'Distortion', params: [P('angle', 'Twist', -720, 720, 1, 180), P('radius', 'Radius', 50, 2000, 10, 700)], look(p, t, s) { s.swirl = rad(p.angle); s.swirlR = p.radius; } },
  pinch: { name: 'Pinch / Bulge', group: 'Distortion', params: [P('amount', 'Amount %', -90, 200, 1, 60), P('radius', 'Radius', 50, 2000, 10, 600)], look(p, t, s) { s.bulge = p.amount / 100; s.bulgeR = p.radius; } },
  wave: { name: 'Wave Warp', group: 'Distortion', params: [P('strength', 'Strength', 0, 200, 1, 30), P('length', 'Wave length', 40, 1200, 10, 300), P('speed', 'Speed', -10, 10, 0.1, 2)],
    look(p, t, s) { s.wave = p.strength; s.waveLength = p.length; s.wavePhase = 2 * Math.PI * p.speed * t; } },
  kaleidoscope: { name: 'Kaleidoscope', group: 'Distortion', params: [P('slices', 'Slices', 2, 24, 1, 6), P('spin', 'Spin (deg/s)', -360, 360, 1, 0)], look(p, t, s) { s.slices = Math.round(p.slices); s.sliceSpin = rad(p.spin) * t; } },
  mirror: { name: 'Mirror', group: 'Distortion', params: [P('side', 'Side (1-4)', 1, 4, 1, 1)], look(p, t, s) { s.mirrorSide = Math.round(p.side); } },
  flip3d: { name: '3D Flip', group: '3D', params: [P('turn', 'Turn (left/right)', -360, 360, 1, 35), P('tip', 'Tip (up/down)', -360, 360, 1, 0), P('depth', 'Perspective', 500, 5000, 50, 1800)],
    look(p, t, s) { s.turn += rad(p.turn); s.tip += rad(p.tip); s.depth = p.depth; } },
  swing3d: { name: '3D Swing', group: '3D', params: [P('angle', 'Angle', 0, 90, 1, 35), P('speed', 'Swings per second', 0.1, 10, 0.1, 1), P('vertical', 'Up/down (0/1)', 0, 1, 1, 0), P('depth', 'Perspective', 500, 5000, 50, 1800)],
    look(p, t, s) { const a = rad(p.angle) * Math.sin(2 * Math.PI * p.speed * t); if (p.vertical) s.tip += a; else s.turn += a; s.depth = p.depth; } },
  motionBlur: { name: 'Motion Blur', group: 'Blur',
    // Numbers as Alight Motion writes them: Tune 1.00 is one frame of movement, 2.00 is double.
    params: [{ ...P('tune', 'Tune', 0, 4, 0.01, 1), digits: 2 }],
    look(p, t, s) { s.shutter = Math.max(s.shutter, p.tune); } },
  blur: { name: 'Blur', group: 'Blur', params: [{ ...P('strength', 'Strength', 0, 2, 0.01, 0.15), digits: 2 }], look(p, t, s) { s.blur += p.strength * 40; } },
  glow: { name: 'Glow', group: 'Color & Light', params: [P('strength', 'Strength %', 0, 300, 1, 45), P('radius', 'Radius', 2, 80, 1, 24), P('threshold', 'Threshold %', 0, 100, 1, 72)],
    look(p, t, s) { s.glow = p.strength / 100; s.glowRadius = p.radius; s.threshold = p.threshold / 100; } },
  rgbSplit: { name: 'RGB Split', group: 'Color & Light', params: [P('amount', 'Amount', 0, 120, 1, 18), P('angle', 'Angle', 0, 360, 1, 0), P('beatOnly', 'Only on beat (0/1)', 0, 1, 1, 0)],
    look(p, t, s, c) { const k = p.beatOnly ? Math.exp(-8 * beat(c.T).since) : 1; s.rgbX += Math.cos(rad(p.angle)) * p.amount * k; s.rgbY += Math.sin(rad(p.angle)) * p.amount * k; } },
  flash: { name: 'Beat Flash', group: 'Color & Light', params: [P('strength', 'Strength %', 0, 100, 1, 70), P('speed', 'Fade speed', 1, 30, 0.5, 12), P('every', 'Every N beats', 1, 8, 1, 2)],
    look(p, t, s, c) { const b = beat(c.T, p.every); if (b.since <= b.len) s.flash += (p.strength / 100) * Math.exp(-p.speed * b.since); } },
  color: { name: 'Color', group: 'Color & Light', params: [P('brightness', 'Brightness %', 0, 250, 1, 110), P('contrast', 'Contrast %', 0, 250, 1, 115), P('saturation', 'Saturation %', 0, 300, 1, 125), P('hue', 'Hue', -180, 180, 1, 0)],
    look(p, t, s) { s.bright *= p.brightness / 100; s.contrast *= p.contrast / 100; s.sat *= p.saturation / 100; s.hue += rad(p.hue); } },
  sharpen: { name: 'Sharpen', group: 'Color & Light', params: [P('amount', 'Amount %', 0, 200, 1, 60)], look(p, t, s) { s.sharpen += p.amount / 100; } },
  vignette: { name: 'Vignette', group: 'Color & Light', params: [P('amount', 'Amount %', 0, 100, 1, 50)], look(p, t, s) { s.vignette = p.amount / 100; } },
  invert: { name: 'Invert', group: 'Color & Light', params: [P('amount', 'Amount %', 0, 100, 1, 100)], look(p, t, s) { s.invert = p.amount / 100; } },
  glitch: { name: 'Glitch', group: 'Color & Light', params: [P('amount', 'Amount', 0, 200, 1, 50), P('speed', 'Speed (Hz)', 1, 30, 1, 12)],
    look(p, t, s) { const n = Math.floor(t * p.speed); s.glitch = hash(n) > 0.45 ? p.amount : 0; s.glitchSeed = n % 97; } },
};

Object.assign(EFFECTS, FILTERS);

// Settings that changed units: effects saved before (projects, presets, share codes) are converted, keyframes included.
const UNITS = { motionBlur: ['shutter', 'tune', 100], blur: ['radius', 'strength', 40] };
export function upgradeEffect(fx) {
  if (fx.type === 'cubeFlip' && fx.params?.turn !== undefined) { // the old flip: a quarter turn per 100 %
    const { turn, vertical } = fx.params, key = vertical ? 'spinX' : 'spinY', deg = v => Math.round(v * 0.9);
    fx.params = { spinY: 0, spinX: 0, lighting: 0.6, [key]: turn?.keys ? { ...turn, keys: turn.keys.map(k => ({ ...k, v: deg(k.v) })) } : deg(turn) };
  }
  const [was, key, per] = UNITS[fx.type] ?? [];
  const old = fx.params?.[was];
  if (old === undefined) return fx;
  const scale = v => Math.round((v / per) * 1000) / 1000;
  fx.params[key] ??= old?.keys ? { ...old, keys: old.keys.map(k => ({ ...k, v: scale(k.v) })) } : scale(old);
  delete fx.params[was];
  return fx;
}
