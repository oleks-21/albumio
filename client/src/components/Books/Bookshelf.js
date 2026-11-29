import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import AddIcon from '@mui/icons-material/Add';
import { prefetchBook, useBooks } from './useBooks';
import BookDialog from './BookDialog';
import BookView from './BookView';
import { BookCover } from './BookArt';
import HostSignInPrompt from '../Events/HostSignInPrompt';
import { selectHostReady } from '../../store/store';
import { loadBookFonts } from './pageLayout';
import { hasWebGL, prefersReducedMotion } from './webgl';
import SceneBoundary from './SceneBoundary';
import { useResolvedScheme } from '../common/ColorModeToggle';
import './Books.css';

// three.js loads only for browsers that can draw the 3D shelf.
const ShelfScene = lazy(() => import('./ShelfScene'));

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * /shelf shows the host's photo books on a 3D bookshelf (or a 2D grid
 * without WebGL); /shelf/:bookId opens one.
 */
export default function Bookshelf({ onOpenAuth }) {
  const { bookId } = useParams();
  const hostReady = useSelector(selectHostReady);
  useEffect(() => { loadBookFonts(); }, []);

  if (!hostReady) {
    return <div className="book-page-wrap"><HostSignInPrompt onOpenAuth={onOpenAuth} feature="photo books" /></div>;
  }
  return bookId
    ? <BookView key={bookId} bookId={bookId} onOpenAuth={onOpenAuth} />
    : <Shelf onOpenAuth={onOpenAuth} />;
}

function Shelf({ onOpenAuth }) {
  const navigate = useNavigate();
  const { books, error, load, create } = useBooks(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [webgl, setWebgl] = useState(hasWebGL);
  const { resolved } = useResolvedScheme();
  const fallBack = useCallback(() => setWebgl(false), []);
  // The shelf's copy of the book lets the reader show its cover while the full book loads.
  const openBook = useCallback((id) => navigate(`/shelf/${id}`, { state: { book: books?.find((b) => b.id === id) } }), [navigate, books]);
  // The reader's 3D code downloads while the host browses the shelf.
  useEffect(() => { if (webgl) import('./BookScene').catch(() => {}); }, [webgl]);

  if (error?.status === 401) {
    return <div className="book-page-wrap"><HostSignInPrompt onOpenAuth={onOpenAuth} feature="photo books" /></div>;
  }

  let body;
  if (error?.code === 'feature_disabled') {
    body = <div className="book-state"><Typography>Photo books aren’t available yet.</Typography></div>;
  } else if (error && !books) {
    body = (
      <div className="book-state">
        <Alert severity="error" variant="outlined">{error.message}</Alert>
        <Button variant="contained" onClick={load}>Retry</Button>
      </div>
    );
  } else if (!books) {
    body = <ul className="book-shelf" aria-busy="true" aria-label="Loading books">{[0, 1, 2].map((i) => <li key={i} className="book-shelf__item is-placeholder" />)}</ul>;
  } else if (books.length === 0) {
    body = (
      <div className="book-state">
        <Typography variant="h2" component="h2" sx={{ fontSize: '1.75rem' }}>Make your first photo book</Typography>
        <Typography color="text.secondary" sx={{ maxWidth: 460 }}>
          Lay out photos from your library on pages, add notes, and keep each book on your shelf.
        </Typography>
        <Button variant="contained" size="large" startIcon={<AddIcon />} onClick={() => setCreateOpen(true)}>New book</Button>
      </div>
    );
  } else if (webgl) {
    body = (
      <>
        <SceneBoundary onFail={fallBack}>
          <Suspense fallback={<div className="shelf-scene is-placeholder" aria-hidden="true" />}>
            <ShelfScene books={books} onOpen={openBook} onPick={prefetchBook} reducedMotion={prefersReducedMotion()} dark={resolved === 'dark'} onFail={fallBack} />
          </Suspense>
        </SceneBoundary>
        {/* The scene is visual only; these links are the same books for keyboard and screen readers. */}
        <nav aria-labelledby="shelf-list-label" className="shelf-list">
          <Typography id="shelf-list-label" variant="subtitle2" component="h2">On your shelf</Typography>
          <ul aria-label="Your books">
            {books.map((book) => (
              <li key={book.id}>
                <RouterLink to={`/shelf/${book.id}`} state={{ book }} aria-label={`${book.title.text}, ${plural(book.pageCount, 'page')}`}>
                  <span className="shelf-list__dot" style={{ backgroundColor: book.coverColor }} aria-hidden="true" />
                  {book.title.text}
                </RouterLink>
              </li>
            ))}
          </ul>
        </nav>
      </>
    );
  } else {
    body = (
      <ul className="book-shelf" aria-label="Your books">
        {books.map((book) => (
          <li key={book.id} className="book-shelf__item">
            <RouterLink to={`/shelf/${book.id}`} state={{ book }} className="book-shelf__link" aria-label={`${book.title.text}, ${plural(book.pageCount, 'page')}`}>
              <BookCover book={book} />
              <span className="book-shelf__meta">{plural(book.pageCount, 'page')}</span>
            </RouterLink>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="book-page-wrap">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 2, mb: 3 }}>
        <div>
          <Typography variant="h1" sx={{ fontSize: { xs: '2rem', md: '2.5rem' } }}>Photo books</Typography>
          <Typography color="text.secondary">Books you lay out from your library photos.</Typography>
        </div>
        {books?.length > 0 && <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreateOpen(true)}>New book</Button>}
      </Box>
      {error && books && <Alert severity="warning" sx={{ mb: 2 }}>{error.message}</Alert>}
      {body}
      <BookDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSave={async (fields) => navigate(`/shelf/${(await create(fields)).id}`)}
      />
    </div>
  );
}
