import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import TextField from '@mui/material/TextField';
import InputAdornment from '@mui/material/InputAdornment';
import IconButton from '@mui/material/IconButton';
import Select from '@mui/material/Select';
import MenuItem from '@mui/material/MenuItem';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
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
import { SHELF_SORTS, bookDates, moveTo, shelfView } from './shelfOrder';
import { SHELF_STYLES } from './shelfLayout';
import './Books.css';

// three.js loads only for browsers that can draw the 3D shelf.
const ShelfScene = lazy(() => import('./ShelfScene'));

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const SORT_KEY = 'albumio.shelfSort';
const STYLE_KEY = 'albumio.shelfStyle';

/** Arrow buttons that move a book one place along the shelf: the keyboard way to rearrange. */
function MoveButtons({ book, ids, onMove }) {
  const at = ids.indexOf(book.id);
  const title = book.title.text;
  return (
    <span className="shelf-move">
      <IconButton size="small" aria-label={`Move “${title}” earlier`} disabled={at === 0} onClick={() => onMove(moveTo(ids, book.id, at - 1))}>
        <ChevronLeftIcon fontSize="small" />
      </IconButton>
      <IconButton size="small" aria-label={`Move “${title}” later`} disabled={at === ids.length - 1} onClick={() => onMove(moveTo(ids, book.id, at + 1))}>
        <ChevronRightIcon fontSize="small" />
      </IconButton>
    </span>
  );
}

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
  const { books, error, load, create, reorder } = useBooks(true);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(() => {
    const saved = localStorage.getItem(SORT_KEY);
    return SHELF_SORTS.some((o) => o.value === saved) ? saved : 'shelf';
  });
  const [moveError, setMoveError] = useState(null);
  const [dragId, setDragId] = useState(null); // the 2D grid's book being dragged
  const visible = useMemo(() => (books ? shelfView(books, { query, sort }) : null), [books, query, sort]);
  const ids = useMemo(() => books?.map((b) => b.id) || [], [books]);
  // Rearranging works on the whole shelf in its own order, so not while sorted or searching.
  const canReorder = sort === 'shelf' && !query.trim() && ids.length > 1;
  const rearrange = useCallback(async (next) => {
    setMoveError(null);
    try {
      await reorder(next);
    } catch (err) {
      setMoveError(err);
    }
  }, [reorder]);
  const chooseSort = (value) => {
    setSort(value);
    localStorage.setItem(SORT_KEY, value);
  };
  const [finish, setFinish] = useState(() => localStorage.getItem(STYLE_KEY) || 'walnut');
  const chooseFinish = (value) => {
    setFinish(value);
    localStorage.setItem(STYLE_KEY, value);
  };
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
  } else if (visible.length === 0) {
    body = <div className="book-state"><Typography>No books match “{query.trim()}”.</Typography><Button onClick={() => setQuery('')}>Show all books</Button></div>;
  } else if (webgl) {
    body = (
      <>
        <SceneBoundary onFail={fallBack}>
          <Suspense fallback={<div className="shelf-scene is-placeholder" aria-hidden="true" />}>
            <ShelfScene books={visible} onOpen={openBook} onPick={prefetchBook} onReorder={canReorder ? rearrange : undefined} reducedMotion={prefersReducedMotion()} dark={resolved === 'dark'} finish={finish} onFail={fallBack} />
          </Suspense>
        </SceneBoundary>
        {/* The scene is visual only; these links are the same books for keyboard and screen readers. */}
        <nav aria-labelledby="shelf-list-label" className="shelf-list">
          <Typography id="shelf-list-label" variant="subtitle2" component="h2">On your shelf</Typography>
          <ul aria-label="Your books">
            {visible.map((book) => (
              <li key={book.id}>
                <RouterLink to={`/shelf/${book.id}`} state={{ book }} aria-label={`${book.title.text}, ${plural(book.pageCount, 'page')}`} aria-describedby={`dates-${book.id}`}>
                  <span className="shelf-list__dot" style={{ backgroundColor: book.coverColor }} aria-hidden="true" />
                  <span className="shelf-list__text">
                    {book.title.text}
                    <span className="shelf-list__dates" id={`dates-${book.id}`}>{bookDates(book)}</span>
                  </span>
                </RouterLink>
                {canReorder && <MoveButtons book={book} ids={ids} onMove={rearrange} />}
              </li>
            ))}
          </ul>
        </nav>
      </>
    );
  } else {
    body = (
      <ul className="book-shelf" aria-label="Your books">
        {visible.map((book) => (
          <li
            key={book.id}
            className={`book-shelf__item${dragId === book.id ? ' is-dragging' : ''}`}
            draggable={canReorder}
            onDragStart={(e) => { e.dataTransfer.setData('text/plain', book.id); setDragId(book.id); }}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => { if (dragId) e.preventDefault(); }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId && dragId !== book.id) rearrange(moveTo(ids, dragId, ids.indexOf(book.id)));
              setDragId(null);
            }}
          >
            <RouterLink to={`/shelf/${book.id}`} state={{ book }} className="book-shelf__link" aria-label={`${book.title.text}, ${plural(book.pageCount, 'page')}`} aria-describedby={`dates-${book.id}`} draggable={false}>
              <BookCover book={book} />
              <span className="book-shelf__meta">{plural(book.pageCount, 'page')}</span>
            </RouterLink>
            <span className="book-shelf__meta" id={`dates-${book.id}`}>{bookDates(book)}</span>
            {canReorder && <MoveButtons book={book} ids={ids} onMove={rearrange} />}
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
      {moveError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setMoveError(null)}>{moveError.message}</Alert>}
      {books?.length > 0 && (
        <div className="shelf-tools">
          <TextField
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search books…"
            size="small"
            sx={{ flex: '1 1 220px', maxWidth: { sm: 360 }, '& .MuiOutlinedInput-root': { height: 40 } }}
            slotProps={{
              htmlInput: { 'aria-label': 'Search books by title', type: 'search' },
              input: {
                startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
                endAdornment: query ? (
                  <InputAdornment position="end">
                    <IconButton size="small" aria-label="Clear search" onClick={() => setQuery('')} edge="end"><ClearIcon fontSize="small" /></IconButton>
                  </InputAdornment>
                ) : null,
              },
            }}
          />
          <Select size="small" value={sort} onChange={(e) => chooseSort(e.target.value)} inputProps={{ 'aria-label': 'Sort books' }} sx={{ height: 40, minWidth: 170 }}>
            {SHELF_SORTS.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
          </Select>
          {/* Only the 3D shelf has a bookcase to restyle. */}
          {webgl && (
            <Select size="small" value={SHELF_STYLES.some((o) => o.value === finish) ? finish : 'walnut'} onChange={(e) => chooseFinish(e.target.value)} inputProps={{ 'aria-label': 'Shelf style' }} sx={{ height: 40, minWidth: 150 }}>
              {SHELF_STYLES.map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  <span className="shelf-finish" style={{ backgroundColor: o.color }} aria-hidden="true" />
                  {o.label}
                </MenuItem>
              ))}
            </Select>
          )}
          <Typography variant="body2" color="text.secondary" className="shelf-tools__hint">
            {canReorder && (webgl ? 'Drag a book to move it (on touch screens, hold it first).' : 'Drag a book to move it.')}
            {!canReorder && ids.length > 1 && (query.trim() ? 'Clear the search to rearrange books.' : 'Choose “Your order” to rearrange books.')}
          </Typography>
        </div>
      )}
      {body}
      <BookDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSave={async (fields) => navigate(`/shelf/${(await create(fields)).id}`)}
      />
    </div>
  );
}
