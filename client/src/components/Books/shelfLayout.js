/*
 * Where books stand on the 3D shelf, in scene units (about 1 unit = 1 m).
 * Books stand left to right with their spines out and wrap to the plank
 * below when a row is full.
 */

export const BOOK_HEIGHT = 0.424;
export const BOOK_DEPTH = 0.3;
export const ROW_HEIGHT = 0.52;
export const PLANK = 0.03;
export const SIDE = 0.04;
export const SHELF_DEPTH = 0.4;
const GAP = 0.006;

/** Thicker books for more pages, within reason. */
export const bookThickness = (pageCount) => Math.min(0.12, 0.035 + 0.0015 * pageCount);

/**
 * Rows and positions for `books` (in shelf order) on a shelf `width` wide.
 * Returns `{ rows, slots }`; each slot has the book's `id`, `row` (0 = top),
 * `x` (its left edge from the shelf's left side) and `thickness`. Always at
 * least two rows, so a short shelf still looks like a bookcase.
 */
export function shelfLayout(books, width) {
  const slots = [];
  let row = 0;
  let x = GAP;
  for (const book of books) {
    const thickness = bookThickness(book.pageCount);
    if (x + thickness > width && x > GAP) {
      row += 1;
      x = GAP;
    }
    slots.push({ id: book.id, row, x, thickness });
    x += thickness + GAP;
  }
  return { rows: Math.max(2, row + 1), slots };
}

/**
 * Where a book held at shelf point `p` (scene units: x from the shelf's
 * center, y up from the floor) would drop, as an index into `rest` (the
 * other books, in shelf order) on a shelf `width` wide: before the first
 * book in that row whose middle is right of the point.
 */
export function dropIndex(rest, p, width) {
  const { rows, slots } = shelfLayout(rest, width);
  // Row 0 is the top one; the bottom row's plank is at y = 0.
  const row = Math.max(0, Math.min(rows - 1, rows - 1 - Math.floor((p.y - PLANK) / ROW_HEIGHT)));
  const x = p.x + width / 2;
  const inRow = slots.map((slot, i) => ({ ...slot, i })).filter((slot) => slot.row === row);
  if (!inRow.length) return row > (slots.at(-1)?.row ?? -1) ? rest.length : 0;
  const before = inRow.find((slot) => x < slot.x + slot.thickness / 2);
  return before ? before.i : inRow.at(-1).i + 1;
}

/**
 * Break `text` into lines no wider than `maxWidth` using `ctx.measureText`,
 * keeping the user's own line breaks and splitting words that can't fit.
 */
export function wrapLines(ctx, text, maxWidth) {
  const fits = (s) => ctx.measureText(s).width <= maxWidth;
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      // A single word wider than the line breaks by character.
      let rest = word;
      while (!fits(rest)) {
        let n = rest.length - 1;
        while (n > 1 && !fits(rest.slice(0, n))) n -= 1;
        lines.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

/**
 * Bookcase finishes: a base color, how strong the grain is, and how glossy.
 * The host's choice is kept on this device.
 */
export const SHELF_STYLES = [
  { value: 'walnut', label: 'Walnut', color: '#7a5134', grain: 1, roughness: 0.8 },
  { value: 'oak', label: 'Oak', color: '#b07a48', grain: 0.9, roughness: 0.8 },
  { value: 'birch', label: 'Birch', color: '#d8bf98', grain: 0.6, roughness: 0.75 },
  { value: 'ebony', label: 'Ebony', color: '#2e2420', grain: 0.7, roughness: 0.55 },
  { value: 'white', label: 'Painted white', color: '#ece6dc', grain: 0.15, roughness: 0.6 },
  { value: 'sage', label: 'Painted sage', color: '#8b9a7c', grain: 0.15, roughness: 0.6 },
];
export const shelfStyle = (value) => SHELF_STYLES.find((s) => s.value === value) || SHELF_STYLES[0];
