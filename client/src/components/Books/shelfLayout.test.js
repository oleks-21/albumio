import { bookThickness, shelfLayout, wrapLines } from './shelfLayout';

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
