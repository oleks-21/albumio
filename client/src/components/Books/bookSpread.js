/*
 * The open 3D book as a stack of two-sided sheets ("leaves"): the cover,
 * then pages 1–2, 3–4 and so on, then the back cover. With `turned` leaves
 * flipped to the left, the reader sees the back of leaf `turned - 1` on the
 * left and the front of leaf `turned` on the right.
 */

/** Each leaf's two sides: 'cover', 'inside', 'back', 'blank' or a page index. */
export function leavesFor(pageCount) {
  const leaves = [{ front: 'cover', back: 'inside' }];
  for (let i = 0; i < pageCount; i += 2) {
    leaves.push({ front: i, back: i + 1 < pageCount ? i + 1 : 'blank' });
  }
  leaves.push({ front: 'blank', back: 'back' });
  return leaves;
}

/** Leaves turned so page `current` is in view: page 0 opposite the inside cover, then 1–2, 3–4… */
export const turnedFor = (current) => Math.floor((current + 1) / 2) + 1;

/** The two sides in view with `turned` leaves flipped: [left, right]; null where the book is closed. */
export function sidesFor(leaves, turned) {
  return [turned > 0 ? leaves[turned - 1].back : null, turned < leaves.length ? leaves[turned].front : null];
}

/** The last spread worth turning to: the one holding the last page. */
export const lastSpread = (pageCount) => turnedFor(pageCount - 1);

const sideName = (s) => (s === 'inside' ? 'inside cover' : Number.isInteger(s) ? `page ${s + 1}` : null);
/** What a spread shows, for the page counter: "Front cover", "Inside cover and page 1", "Pages 2 and 3"… */
export function spreadLabel([left, right]) {
  if (left === null) return 'Front cover';
  if (Number.isInteger(left) && Number.isInteger(right)) return `Pages ${left + 1} and ${right + 1}`;
  const text = [left, right].map(sideName).filter(Boolean).join(' and ') || 'Back cover';
  return text[0].toUpperCase() + text.slice(1);
}

/** The inside of the front cover; books from before it was editable get a plain one. */
export const insideOf = (book) => book.inside || { id: 'inside', background: '#efe4d3', pattern: 'none', items: [], strokes: [] };

/** Page indices worth a full texture: the open spread and `reach` leaves either side. */
export function pagesNear(leaves, turned, reach = 2) {
  const near = new Set();
  for (let k = Math.max(0, turned - 1 - reach); k <= Math.min(leaves.length - 1, turned + reach); k += 1) {
    for (const side of [leaves[k].front, leaves[k].back]) if (Number.isInteger(side)) near.add(side);
  }
  return near;
}
