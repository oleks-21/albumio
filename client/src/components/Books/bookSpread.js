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

/** The two pages in view for page `current`: [left, right], either may be null. */
export function spreadFor(current, pageCount) {
  const left = current % 2 === 1 ? current : current - 1;
  return [left >= 0 ? left : null, left + 1 < pageCount ? left + 1 : null];
}

/** Page indices worth a full texture: the open spread and `reach` leaves either side. */
export function pagesNear(leaves, turned, reach = 2) {
  const near = new Set();
  for (let k = Math.max(0, turned - 1 - reach); k <= Math.min(leaves.length - 1, turned + reach); k += 1) {
    for (const side of [leaves[k].front, leaves[k].back]) if (Number.isInteger(side)) near.add(side);
  }
  return near;
}
