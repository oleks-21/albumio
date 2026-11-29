import { bookDates, moveTo, shelfView } from './shelfOrder';

const book = (id, text, createdAt, updatedAt = createdAt) => ({ id, title: { text }, createdAt, updatedAt });
const books = [book('a', 'Winter', 3, 9), book('b', 'café days', 1, 5), book('c', 'Autumn 10', 2, 2), book('d', 'Autumn 9', 4, 4)];
const ids = (list) => list.map((b) => b.id);

test('searches titles ignoring case and accents, keeping shelf order', () => {
  expect(ids(shelfView(books, { query: ' CAFE ' }))).toEqual(['b']);
  expect(ids(shelfView(books, { query: 'autumn' }))).toEqual(['c', 'd']);
  expect(shelfView(books, { query: 'nothing' })).toEqual([]);
  expect(ids(shelfView(books))).toEqual(['a', 'b', 'c', 'd']);
});

test('sorts by title (numbers in order), creation and edit dates', () => {
  expect(ids(shelfView(books, { sort: 'title' }))).toEqual(['d', 'c', 'b', 'a']);
  expect(ids(shelfView(books, { sort: 'newest' }))).toEqual(['d', 'a', 'c', 'b']);
  expect(ids(shelfView(books, { sort: 'oldest' }))).toEqual(['b', 'c', 'a', 'd']);
  expect(ids(shelfView(books, { sort: 'edited' }))).toEqual(['a', 'b', 'd', 'c']);
  expect(ids(books)).toEqual(['a', 'b', 'c', 'd']); // the shelf itself is untouched
});

test('moves a book to a new position', () => {
  expect(moveTo(['a', 'b', 'c', 'd'], 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
  expect(moveTo(['a', 'b', 'c', 'd'], 'd', 0)).toEqual(['d', 'a', 'b', 'c']);
  expect(moveTo(['a', 'b', 'c'], 'b', 99)).toEqual(['a', 'c', 'b']);
});

test('shows the edit date only when it is another day', () => {
  const day = Date.UTC(2026, 10, 3, 12);
  expect(bookDates(book('a', 'A', day, day + 60_000))).toMatch(/^Made [^·]+$/);
  expect(bookDates(book('a', 'A', day, day + 25 * 3600_000))).toMatch(/^Made .+ · edited .+$/);
});
