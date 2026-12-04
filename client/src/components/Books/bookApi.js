import { apiJson } from '../../api';

const hostJson = (path, options) => apiJson(path, { auth: 'host', ...options });
const base = (id) => `/api/books/${encodeURIComponent(id)}`;
const page = (id, pageId) => `${base(id)}/pages/${encodeURIComponent(pageId)}`;

/**
 * Photo books API. Every change to a book sends the version the client last
 * saw and resolves to the whole updated book; a stale version is a 409.
 */
export const bookApi = {
  list: () => hostJson('/api/books', { fallback: 'We couldn’t load your books.' }).then((b) => b.books),
  reorder: (ids) =>
    hostJson('/api/books/order', { method: 'PUT', json: { ids }, fallback: 'Could not rearrange your books.' }).then((b) => b.books),
  create: (fields) =>
    hostJson('/api/books', { method: 'POST', json: fields, fallback: 'Could not create the book.' }).then((b) => b.book),
  get: (id) => hostJson(base(id), { fallback: 'We couldn’t load this book.' }).then((b) => b.book),
  update: (id, changes) =>
    hostJson(base(id), { method: 'PATCH', json: changes, fallback: 'Could not save the book.' }).then((b) => b.book),
  remove: (id) => hostJson(base(id), { method: 'DELETE', fallback: 'Could not delete the book.' }),

  addPage: (id, { version, after }) =>
    hostJson(`${base(id)}/pages`, { method: 'POST', json: { version, after }, fallback: 'Could not add a page.' })
      .then((b) => b.book),
  savePage: (id, pageId, { version, background, pattern, items, strokes }) =>
    // The inside of the front cover saves like a page, at its own address.
    hostJson(pageId === 'inside' ? `${base(id)}/inside` : page(id, pageId), {
      method: 'PUT', json: { version, background, pattern, items, strokes }, fallback: 'Could not save the page.',
    })
      .then((b) => b.book),
  deletePage: (id, pageId, { version }) =>
    hostJson(page(id, pageId), { method: 'DELETE', json: { version }, fallback: 'Could not delete the page.' })
      .then((b) => b.book),

  // The book map: placed books (yours and everyone's public ones), opening one, and likes.
  mapList: () => hostJson('/api/map', { fallback: 'We couldn’t load the map.' }).then((b) => b.books),
  mapGet: (id) => hostJson(`/api/map/books/${encodeURIComponent(id)}`, { fallback: 'We couldn’t load this book.' }),
  like: (id, liked) =>
    hostJson(`/api/map/books/${encodeURIComponent(id)}/like`, { method: 'PUT', json: { liked }, fallback: 'Could not save your like.' }),
};

// Fonts the server accepts; the client loads them before drawing text.
export { BOOK_FONTS } from './pageLayout';
export const COVER_COLORS = [
  { value: '#8a4b2d', name: 'Sienna' },
  { value: '#a65a28', name: 'Rust' },
  { value: '#c98a2b', name: 'Amber' },
  { value: '#5d6b4a', name: 'Olive' },
  { value: '#2f4858', name: 'Slate' },
  { value: '#7a2e3a', name: 'Wine' },
  { value: '#3b2a20', name: 'Walnut' },
  { value: '#e9dcc4', name: 'Linen' },
];

/** Cream text on dark covers, dark text on light ones. */
export const titleColorFor = (cover) => {
  const n = parseInt(cover.slice(1), 16);
  const luminance = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return luminance > 150 ? '#3b2a20' : '#fbf6ee';
};
