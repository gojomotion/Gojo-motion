// Dragging locks onto the middle of the canvas and onto "just off screen", with a guide line while it holds.
import { project } from './model.js';
const $ = id => document.getElementById(id);
/**
 * Snaps a dragged position (canvas centre is 0, 0) when within a few screen pixels of (no centre lock) the middle or, if the layer's
 * reach is given, of the spot on each edge where the layer is exactly off screen. Never clamps: drag on and it lets go.
 * k = project pixels per screen pixel; box = { left, right, top, bottom } relative to the position.
 */
export function snapPosition(x, y, k, box) {
  const near = 10 * k;
  // each target: [position, where to draw the guide as a fraction of the canvas]
  const lock = (v, size, lo, hi) => (box ? [[-size / 2 - hi, 0], [size / 2 - lo, 1]] : []).find(([to]) => Math.abs(v - to) < near);
  const hx = lock(x, project.width, box?.left, box?.right), hy = lock(y, project.height, box?.top, box?.bottom);
  const c = $('view').getBoundingClientRect(), s = $('stage').getBoundingClientRect();
  Object.assign($('guideX').style, { left: `${c.left - s.left + c.width * (hx?.[1] ?? 0.5)}px`, top: `${c.top - s.top}px`, height: `${c.height}px` });
  Object.assign($('guideY').style, { top: `${c.top - s.top + c.height * (hy?.[1] ?? 0.5)}px`, left: `${c.left - s.left}px`, width: `${c.width}px` });
  $('guideX').hidden = !hx; $('guideY').hidden = !hy;
  return [hx ? Math.round(hx[0] * 100) / 100 : x, hy ? Math.round(hy[0] * 100) / 100 : y];
}
export const hideGuides = () => ($('guideX').hidden = $('guideY').hidden = true);
