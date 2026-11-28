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

/** Item ids the server accepts (8–64 URL-safe characters). Unique within a page, not secret. */
export const newItemId = () => `it_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export const BOOK_FONT_STACKS = {
  Fraunces: 'serif',
  Lora: 'serif',
  Inter: 'sans-serif',
  'Work Sans': 'sans-serif',
  Caveat: 'cursive',
  Kalam: 'cursive',
};
export const fontStack = (font) => `"${font}", ${BOOK_FONT_STACKS[font] || 'serif'}`;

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
  link.href = 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,700;1,400;1,700'
    + '&family=Work+Sans:ital,wght@0,400;0,700;1,400;1,700&family=Caveat:wght@400;700&family=Kalam:wght@400;700&display=swap';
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
