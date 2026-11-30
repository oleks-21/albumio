/*
 * Picking drawn strokes: which stroke is under the pointer, which fall in a
 * dragged box, and moving them. Strokes are flat [x, y, …] page fractions;
 * these work in px on a W×H page. Eraser strokes can't be picked.
 */

const round = (v) => Math.round(v * 10000) / 10000;
const clamp = (v) => Math.min(1.5, Math.max(-0.5, v));

/** A stroke's box in px, padded by half its line width. */
export function strokeBox(stroke, W, H) {
  const { points } = stroke;
  let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 2) {
    x1 = Math.min(x1, points[i] * W);
    x2 = Math.max(x2, points[i] * W);
    y1 = Math.min(y1, points[i + 1] * H);
    y2 = Math.max(y2, points[i + 1] * H);
  }
  const pad = (stroke.size * W) / 2000;
  return { x: x1 - pad, y: y1 - pad, width: x2 - x1 + pad * 2, height: y2 - y1 + pad * 2 };
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function inside(px, py, pts) {
  let hit = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [pts[i], pts[i + 1], pts[j], pts[j + 1]];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Whether (x, y) px is on the stroke's line (within `slop` px), or inside it when filled. */
export function hitStroke(stroke, x, y, W, H, slop = 6) {
  if (stroke.type === 'eraser') return false;
  const px = stroke.points.map((v, i) => v * (i % 2 ? H : W));
  if (stroke.fill && inside(x, y, px)) return true;
  const reach = (stroke.size * W) / 2000 + slop;
  if (px.length === 2) return Math.hypot(x - px[0], y - px[1]) <= reach;
  for (let i = 2; i < px.length; i += 2) {
    if (segmentDistance(x, y, px[i - 2], px[i - 1], px[i], px[i + 1]) <= reach) return true;
  }
  return false;
}

/** The topmost stroke at (x, y) px, or -1. */
export const strokeAt = (strokes, x, y, W, H) => {
  for (let i = strokes.length - 1; i >= 0; i -= 1) if (hitStroke(strokes[i], x, y, W, H)) return i;
  return -1;
};

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Indexes of the strokes whose box meets `box` (px). */
export const strokesIn = (strokes, box, W, H) => strokes
  .map((s, i) => (s.type !== 'eraser' && overlaps(strokeBox(s, W, H), box) ? i : -1))
  .filter((i) => i >= 0);

/** One box around the given strokes, in px, or null. */
export function unionBox(strokes, indexes, W, H) {
  const boxes = indexes.filter((i) => strokes[i]).map((i) => strokeBox(strokes[i], W, H));
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
}

/** The stroke moved by (dx, dy) page fractions, kept in the range the server accepts. */
export const moveStroke = (stroke, dx, dy) => ({
  ...stroke,
  points: stroke.points.map((v, i) => round(clamp(v + (i % 2 ? dy : dx)))),
});
