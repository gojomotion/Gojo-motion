// Dragging locks onto the middle of the canvas, with a guide line while it holds.
const $ = id => document.getElementById(id);
/** Snaps a position to the canvas centre (0, 0) when within a few screen pixels of it. k = project pixels per screen pixel. */
export function snapCentre(x, y, k) {
  const near = 10 * k, sx = Math.abs(x) < near ? 0 : x, sy = Math.abs(y) < near ? 0 : y;
  const c = $('view').getBoundingClientRect(), s = $('stage').getBoundingClientRect();
  Object.assign($('guideX').style, { left: `${c.left - s.left + c.width / 2}px`, top: `${c.top - s.top}px`, height: `${c.height}px` });
  Object.assign($('guideY').style, { top: `${c.top - s.top + c.height / 2}px`, left: `${c.left - s.left}px`, width: `${c.width}px` });
  $('guideX').hidden = sx !== 0; $('guideY').hidden = sy !== 0;
  return [sx, sy];
}
export const hideGuides = () => ($('guideX').hidden = $('guideY').hidden = true);
