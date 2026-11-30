/*
 * Page geometry shared by the page view, the editor and (later) the 3D page
 * textures. Positions and sizes are fractions of the page; x/y is the item's
 * top-left corner, and the item rotates about that corner (Konva's default
 * pivot, matched by `transform-origin: top left` in CSS).
 */

/** Page height ÷ width (A-series paper). */
export const PAGE_RATIO = 1.414;
export const MAX_ITEMS = 30;
export const MAX_STROKES = 300;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round = (v) => Math.round(v * 10000) / 10000;

/** Rotation in -180…180, the range the server accepts. */
export const normalizeRotation = (deg) => {
  const r = ((((deg + 180) % 360) + 360) % 360) - 180;
  return round(r === -180 ? 180 : r);
};

/** Keep an item inside the ranges the server validates, whatever a drag produced. */
export function clampItem(item) {
  const out = {
    ...item,
    x: round(clamp(item.x, -0.5, 1.5)),
    y: round(clamp(item.y, -0.5, 1.5)),
    w: round(clamp(item.w, 0.01, 2)),
    rotation: normalizeRotation(item.rotation || 0),
  };
  if (item.type === 'photo') out.h = round(clamp(item.h, 0.01, 2));
  return out;
}

/** A centered photo half the page wide, keeping the photo's own shape. */
export function placePhoto(naturalWidth, naturalHeight) {
  const aspect = naturalWidth > 0 && naturalHeight > 0 ? naturalHeight / naturalWidth : 0.75;
  let w = 0.5;
  let h = (w * aspect) / PAGE_RATIO;
  if (h > 0.6) {
    w *= 0.6 / h;
    h = 0.6;
  }
  return { x: round((1 - w) / 2), y: round((1 - h) / 2), w: round(w), h: round(h), rotation: 0 };
}

/** The part of an image that fills a box without stretching, like CSS `object-fit: cover`. */
export function coverCrop(imageWidth, imageHeight, boxWidth, boxHeight) {
  const scale = Math.max(boxWidth / imageWidth, boxHeight / imageHeight);
  const width = boxWidth / scale;
  const height = boxHeight / scale;
  return { x: (imageWidth - width) / 2, y: (imageHeight - height) / 2, width, height };
}

/** Move an item one step up (+1) or down (-1) the stack; later items draw on top. */
export function restack(items, id, step) {
  const from = items.findIndex((i) => i.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/**
 * Where a cover title sits: its center (fractions of the cover, default
 * centered) and a box as wide as fits there, up to the usual 76%.
 */
export function titleBox(title) {
  const cx = title.x ?? 0.5;
  const cy = title.y ?? 0.5;
  return { cx, cy, w: clamp(2 * Math.min(cx, 1 - cx) - 0.08, 0.2, 0.76) };
}

/** Outline width and shadow offsets for a text effect, in the text's own pixel size. */
export const effectMetrics = (px) => ({ outline: px * 0.12, blur: px * 0.12, dx: px * 0.05, dy: px * 0.06 });

/** A copy of an item, a little down and right, with a new id. */
export const duplicateItem = (item) => clampItem({ ...item, id: newItemId(), x: item.x + 0.03, y: item.y + 0.03 });

/**
 * How far to move a dragged box so one of its edges or its center lines up
 * with a target line, if one is within `threshold`. Boxes and lines share
 * units (pixels in the editor). `lines` are the lines it snapped to.
 */
export function snapOffset(box, targets, threshold) {
  const axis = (start, size, lines) => {
    let best = null;
    for (const edge of [start, start + size / 2, start + size]) {
      for (const line of lines) {
        const d = line - edge;
        if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, line };
      }
    }
    return best;
  };
  const x = axis(box.x, box.width, targets.x);
  const y = axis(box.y, box.height, targets.y);
  return { dx: x ? x.d : 0, dy: y ? y.d : 0, lines: { x: x ? x.line : null, y: y ? y.line : null } };
}

export const SHAPES = ['line', 'arrow', 'rect', 'ellipse'];

/**
 * A drawn shape as a stroke's flat [x, y, …] point list in page fractions,
 * from drag start `a` to end `b`. Shapes are outlines drawn with the brush,
 * so they save, erase and render like any stroke. `head` is the arrowhead
 * length as a fraction of the page width.
 */
export function shapePoints(shape, [ax, ay], [bx, by], head = 0.04) {
  let pts;
  if (shape === 'rect') pts = [ax, ay, bx, ay, bx, by, ax, by, ax, ay];
  else if (shape === 'ellipse') {
    const [cx, cy, rx, ry] = [(ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2];
    pts = [];
    for (let i = 0; i <= 48; i += 1) {
      const t = (i / 48) * Math.PI * 2;
      pts.push(cx + rx * Math.cos(t), cy + ry * Math.sin(t));
    }
  } else if (shape === 'arrow') {
    // Work in page-width units so the head keeps its angle on the tall page.
    const dx = bx - ax;
    const dy = (by - ay) * PAGE_RATIO;
    const len = Math.hypot(dx, dy);
    const size = Math.min(head, len * 0.4);
    const back = Math.atan2(-dy, -dx);
    const wing = (turn) => [bx + Math.cos(back + turn) * size, by + (Math.sin(back + turn) * size) / PAGE_RATIO];
    pts = len ? [ax, ay, bx, by, ...wing(0.5), bx, by, ...wing(-0.5)] : [ax, ay, bx, by];
  } else if (shape === 'triangle') {
    pts = [(ax + bx) / 2, ay, bx, by, ax, by, (ax + bx) / 2, ay];
  } else if (shape === 'star') {
    // Five points, alternating outer and inner corners, filling the dragged box.
    const [cx, cy, rx, ry] = [(ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2];
    pts = [];
    for (let i = 0; i <= 10; i += 1) {
      const t = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 0.4 : 1;
      pts.push(cx + rx * r * Math.cos(t), cy + ry * r * Math.sin(t));
    }
  } else pts = [ax, ay, bx, by];
  return pts.map((v) => round(clamp(v, -0.5, 1.5)));
}

/** Shapes with an inside, which can be filled. */
export const CLOSED_SHAPES = ['rect', 'ellipse', 'triangle', 'star'];

/** Item ids the server accepts (8–64 URL-safe characters). Unique within a page, not secret. */
export const newItemId = () => `it_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** Fonts the server accepts, grouped for the font menu, each with its fallback. */
export const FONT_GROUPS = [
  { label: 'Serif', fallback: 'serif', fonts: ['Fraunces', 'Lora', 'Playfair Display', 'Merriweather', 'EB Garamond'] },
  { label: 'Sans serif', fallback: 'sans-serif', fonts: ['Inter', 'Work Sans', 'Montserrat', 'Nunito', 'Oswald'] },
  { label: 'Handwriting', fallback: 'cursive', fonts: ['Caveat', 'Kalam', 'Dancing Script', 'Pacifico', 'Shadows Into Light', 'Permanent Marker'] },
  { label: 'Display', fallback: 'serif', fonts: ['Abril Fatface'] },
  { label: 'Typewriter', fallback: 'monospace', fonts: ['Special Elite'] },
];
export const BOOK_FONT_STACKS = Object.fromEntries(FONT_GROUPS.flatMap((g) => g.fonts.map((f) => [f, g.fallback])));
export const BOOK_FONTS = Object.keys(BOOK_FONT_STACKS);
export const fontStack = (font) => `"${font}", ${BOOK_FONT_STACKS[font] || 'serif'}`;

const FULL_FAMILIES = ['Lora', 'Playfair Display', 'Merriweather', 'EB Garamond', 'Work Sans', 'Montserrat', 'Nunito'];
const BOLD_FAMILIES = ['Oswald', 'Caveat', 'Kalam', 'Dancing Script'];

let fontsReady;
/**
 * Load the book fonts the app doesn't already (Fraunces and Inter come with
 * the page). Canvas text only uses fonts that have finished loading, so the
 * editor waits for this before drawing.
 */
export function loadBookFonts() {
  if (fontsReady) return fontsReady;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  // Fonts without italics or bold ask for what exists; others would fail the whole request.
  const families = BOOK_FONTS.filter((f) => f !== 'Fraunces' && f !== 'Inter').map((f) => {
    const name = f.replace(/ /g, '+');
    if (FULL_FAMILIES.includes(f)) return `family=${name}:ital,wght@0,400;0,700;1,400;1,700`;
    if (BOLD_FAMILIES.includes(f)) return `family=${name}:wght@400;700`;
    return `family=${name}`;
  });
  link.href = `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
  document.head.appendChild(link);
  if (!document.fonts?.load) {
    fontsReady = Promise.resolve();
    return fontsReady;
  }
  const loaded = new Promise((resolve) => { link.onload = resolve; link.onerror = resolve; });
  fontsReady = loaded
    .then(() => Promise.all(Object.keys(BOOK_FONT_STACKS).flatMap((f) => [
      document.fonts.load(`400 16px "${f}"`),
      document.fonts.load(`700 16px "${f}"`),
    ])))
    // A missing font falls back rather than blocking the editor.
    .catch(() => {});
  return fontsReady;
}
