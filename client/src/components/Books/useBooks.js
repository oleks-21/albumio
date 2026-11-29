import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api';
import { bookApi } from './bookApi';

const TRY_AGAIN = 'This book was changed in another tab, so we loaded the latest version. Try again.';

// A book fetched while the shelf's opening animation plays, picked up by useBook.
const prefetched = new Map(); // id → { at, request }
const PREFETCH_MS = 10000;

/** Starts loading a book the host is about to open. */
export function prefetchBook(id) {
  const request = bookApi.get(id);
  request.catch(() => {}); // useBook reports the failure (or retries) when it takes the request
  prefetched.set(id, { at: Date.now(), request });
}

function takePrefetched(id) {
  const entry = prefetched.get(id);
  prefetched.delete(id);
  return entry && Date.now() - entry.at < PREFETCH_MS ? entry.request : null;
}

/** The shelf: the signed-in host's books in shelf order. */
export function useBooks(enabled) {
  const [books, setBooks] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      setBooks(await bookApi.list());
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [enabled]);

  useEffect(() => { load(); }, [load]);

  const create = useCallback(async (fields) => {
    const book = await bookApi.create(fields);
    setBooks((prev) => [...(prev || []), book]);
    return book;
  }, []);

  /** Rearranges the shelf right away; if the server says no, the shelf goes back and the error is thrown. */
  const reorder = useCallback(async (ids) => {
    const before = books;
    const byId = new Map(books.map((b) => [b.id, b]));
    setBooks(ids.map((id) => byId.get(id)));
    try {
      setBooks(await bookApi.reorder(ids));
    } catch (err) {
      setBooks(before);
      if (err.code === 'shelf_changed') load();
      throw err;
    }
  }, [books, load]);

  return { books, error, load, create, reorder };
}

/**
 * One open book. Each change sends the version last seen and replaces the
 * book with the server's answer, so the next change carries the new version.
 * Changes throw (with the server's message) so callers keep their UI state.
 * When another tab changed the book first, the latest version is loaded
 * before the error is thrown, so simply trying again works.
 */
export function useBook(bookId, enabled) {
  const [book, setBook] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      setBook(await (takePrefetched(bookId) || bookApi.get(bookId)));
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [bookId, enabled]);

  useEffect(() => { load(); }, [load]);

  const apply = useCallback(async (change, retryMessage) => {
    try {
      const next = await change(book.version);
      setBook(next);
      return next;
    } catch (err) {
      if (err.code !== 'version_conflict') throw err;
      try {
        setBook(await bookApi.get(bookId));
      } catch {
        throw err;
      }
      throw new ApiError(retryMessage, 409, 'version_conflict');
    }
  }, [book, bookId]);

  return {
    book,
    error,
    load,
    update: (changes) => apply((version) => bookApi.update(bookId, { ...changes, version }), TRY_AGAIN),
    addPage: (after) => apply((version) => bookApi.addPage(bookId, { version, after }), TRY_AGAIN),
    savePage: (pageId, content) => apply(
      (version) => bookApi.savePage(bookId, pageId, { ...content, version }),
      'This book was changed in another tab. Save again to keep your version of this page.',
    ),
    deletePage: (pageId) => apply((version) => bookApi.deletePage(bookId, pageId, { version }), TRY_AGAIN),
    remove: () => bookApi.remove(bookId),
  };
}
