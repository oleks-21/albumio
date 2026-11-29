/* Searching, sorting and rearranging the books on the shelf. */

export const SHELF_SORTS = [
  { value: 'shelf', label: 'Your order' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'edited', label: 'Recently edited' },
];

// Case- and accent-blind, so "cafe" finds "Café".
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** The books whose title contains `query`, in the chosen order (`books` comes in shelf order). */
export function shelfView(books, { query = '', sort = 'shelf' } = {}) {
  const q = fold(query.trim());
  const found = q ? books.filter((b) => fold(b.title.text).includes(q)) : [...books];
  if (sort === 'title') found.sort((a, b) => a.title.text.localeCompare(b.title.text, undefined, { sensitivity: 'base', numeric: true }));
  if (sort === 'newest') found.sort((a, b) => b.createdAt - a.createdAt);
  if (sort === 'oldest') found.sort((a, b) => a.createdAt - b.createdAt);
  if (sort === 'edited') found.sort((a, b) => b.updatedAt - a.updatedAt);
  return found;
}

/** `ids` with `id` moved to position `to`. */
export function moveTo(ids, id, to) {
  const rest = ids.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, id);
  return rest;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
export const formatBookDate = (ms) => dateFormat.format(new Date(ms));

/** "Made 3 Nov 2026 · edited 28 Nov 2026" (no edit date until it differs from the day it was made). */
export function bookDates(book) {
  const made = formatBookDate(book.createdAt);
  const edited = formatBookDate(book.updatedAt);
  return edited === made ? `Made ${made}` : `Made ${made} · edited ${edited}`;
}
