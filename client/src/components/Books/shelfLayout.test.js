import { PLANK, ROW_HEIGHT, bookThickness, dropIndex, shelfLayout, wrapLines } from './shelfLayout';

const books = (counts) => counts.map((pageCount, i) => ({ id: `b${i}`, pageCount }));

test('bookThickness grows with pages and stops at a sensible maximum', () => {
  expect(bookThickness(1)).toBeLessThan(bookThickness(20));
  expect(bookThickness(500)).toBe(0.12);
});

test('shelfLayout places books left to right without overlapping and wraps full rows', () => {
  const { rows, slots } = shelfLayout(books([1, 60, 10, 30, 60, 60, 5]), 0.3);
  expect(rows).toBeGreaterThan(2);
  for (let i = 1; i < slots.length; i += 1) {
    const [a, b] = [slots[i - 1], slots[i]];
    if (a.row === b.row) expect(b.x).toBeGreaterThanOrEqual(a.x + a.thickness);
    else expect(b.row).toBe(a.row + 1);
  }
  slots.forEach((s) => expect(s.x + s.thickness).toBeLessThanOrEqual(0.3));
});

test('shelfLayout keeps at least two rows and still places a book wider than the shelf', () => {
  expect(shelfLayout([], 2).rows).toBe(2);
  const { slots } = shelfLayout(books([60]), 0.05);
  expect(slots[0].row).toBe(0);
});

test('wrapLines wraps on words, keeps line breaks and splits words that cannot fit', () => {
  const ctx = { measureText: (s) => ({ width: s.length * 10 }) };
  expect(wrapLines(ctx, 'Summer by the lake', 100)).toEqual(['Summer by', 'the lake']);
  expect(wrapLines(ctx, 'One\nTwo', 100)).toEqual(['One', 'Two']);
  expect(wrapLines(ctx, 'Supercalifragilistic', 80)).toEqual(['Supercal', 'ifragili', 'stic']);
});

test('dropIndex finds where a held book lands: row by height, place by the books\u2019 middles', () => {
  // On a 0.1-wide shelf, one-page books stand two to a row: [b0 b1] above [b2 b3].
  const rest = books([1, 1, 1, 1]);
  const top = PLANK + ROW_HEIGHT * 1.5;
  const bottom = PLANK + ROW_HEIGHT * 0.5;
  const at = (left, y) => dropIndex(rest, { x: left - 0.05, y }, 0.1); // x measured from the shelf's left side
  expect(at(0, top)).toBe(0);
  expect(at(0.045, top)).toBe(1); // between b0 and b1
  expect(at(0.1, top)).toBe(2); // after b1, the end of the top row
  expect(at(0, bottom)).toBe(2);
  expect(at(0.1, bottom)).toBe(4);
  expect(at(0.1, -5)).toBe(4); // below the shelf counts as the bottom row
  expect(at(0, 9)).toBe(0); // above it, the top row
  // An empty bottom row takes the book to the end.
  expect(dropIndex(books([1, 1]), { x: 0, y: bottom }, 0.1)).toBe(2);
});
