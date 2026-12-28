// Where each effect is filed in the effects browser. A library (Alight Motion now, Blurrr and CapCut later) has the
// source app's own category names; an effect's `group` only decides its default category.
import { EFFECTS } from './effects.js';

const AM_ORDER = ['Shake', 'Blur', 'Color', 'Distort', 'Procedural', '3D', 'Move/Transform', 'Drawing', 'Mask & Key', 'Opacity', 'Repeat', 'Text', 'Other'];
const BY_GROUP = { Motion: 'Move/Transform', Distortion: 'Distort', 'Color & Light': 'Color', Blur: 'Blur', '3D': '3D', 'Drawing & Edge': 'Drawing', 'Matte & Mask': 'Mask & Key', Transitions: 'Mask & Key' };
// effects that sit somewhere else than their group says
const MOVED = {
  '3D': ['pageCurl'],
  'Move/Transform': ['offset', 'slideIn', 'whipPan', 'zoomIn', 'spinZoom', 'stretchIn'],
  Opacity: ['dissolve', 'noiseDissolve', 'pixelDissolve', 'fadeIn'],
  Color: ['fadeColor', 'flashIn', 'cartoon'],
  Distort: ['glitch', 'glitchIn', 'rippleIn'],
  Blur: ['blurIn', 'sharpen'],
  Drawing: ['glow'],
  'Mask & Key': ['vignette'],
  Other: ['copyBackground'],
};
MOVED.Shake = ['autoShake', 'oscillate']; // Alight Motion's own; our other shakes stay in the Shake folder
const place = Object.fromEntries(Object.entries(MOVED).flatMap(([category, keys]) => keys.map(k => [k, category])));
/** Effects that stay in their own top-level folder (and may also be listed in a library). */
export const OWN_FOLDERS = ['Shake'];

/** { 'Alight Motion': [[category, [effect keys]]] }, empty categories left out. */
export const LIBRARIES = {
  'Alight Motion': AM_ORDER.map(category => [category, Object.keys(EFFECTS).filter(k =>
    (place[k] ?? (OWN_FOLDERS.includes(EFFECTS[k].group) ? null : BY_GROUP[EFFECTS[k].group] ?? 'Other')) === category)]).filter(([, keys]) => keys.length),
};
