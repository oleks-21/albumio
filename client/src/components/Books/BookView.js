import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { useBook } from './useBooks';
import BookDialog from './BookDialog';
import { BookCover, PageView } from './BookArt';
import ConfirmDialog from '../common/ConfirmDialog';
import HostSignInPrompt from '../Events/HostSignInPrompt';
import useLibraryImages from '../Album/useLibraryImages';
import { hasWebGL, prefersReducedMotion } from './webgl';
import SceneBoundary from './SceneBoundary';
import { useResolvedScheme } from '../common/ColorModeToggle';

const isEmpty = (page) => page.items.length === 0 && !page.strokes?.length;

// The canvas editor (and Konva) loads only when a page is edited.
const PageEditor = lazy(() => import('./PageEditor'));
// The 3D book (three.js) loads only where WebGL works; elsewhere the 2D page shows.
const BookScene = lazy(() => import('./BookScene'));

/** One open book: page through it, add and delete pages, edit the cover or delete the book. */
export default function BookView({ bookId, onOpenAuth }) {
  const navigate = useNavigate();
  const email = useSelector((state) => state.user.email);
  const { images } = useLibraryImages(email);
  const photos = useMemo(() => new Map(images.map((img) => [img.name, img.url])), [images]);
  const { book, error, load, update, addPage, savePage, deletePage, remove } = useBook(bookId, true);
  const [index, setIndex] = useState(0);
  const [actionError, setActionError] = useState(null);
  const [dialog, setDialog] = useState(null); // 'cover' | 'deletePage' | 'deleteBook' | 'editPage'
  // The page being edited, fixed when the editor opens: a reload after a conflict may shift `current`.
  const [editing, setEditing] = useState(null); // { page, number }
  const [pending, setPending] = useState(false);
  const [webgl, setWebgl] = useState(hasWebGL);
  const { resolved } = useResolvedScheme();

  const count = book?.pages.length || 0;
  const current = Math.min(index, Math.max(count - 1, 0));
  const go = (i) => setIndex(Math.max(0, Math.min(count - 1, i)));

  useEffect(() => {
    const onKey = (e) => {
      if (dialog || e.target.closest?.('input, textarea, [contenteditable="true"]')) return;
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(count - 1, i + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, dialog]);

  const run = async (action) => {
    setPending(true);
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(err);
    } finally {
      setPending(false);
    }
  };

  if (error?.status === 401) return <div className="book-page-wrap"><HostSignInPrompt onOpenAuth={onOpenAuth} feature="photo books" /></div>;
  if (error && !book) {
    return (
      <div className="book-page-wrap">
        <div className="book-state">
          <Alert severity="error" variant="outlined">{error.message}</Alert>
          {error.status === 404
            ? <Button variant="contained" component={RouterLink} to="/shelf">Back to your books</Button>
            : <Button variant="contained" onClick={load}>Retry</Button>}
        </div>
      </div>
    );
  }
  if (!book) return <div className="book-page-wrap"><div className="book-reader is-placeholder" aria-busy="true" aria-label="Loading book" /></div>;

  const page = book.pages[current];

  return (
    <div className="book-page-wrap">
      <div className="book-bar">
        <Button component={RouterLink} to="/shelf" startIcon={<ArrowBackIcon />}>Your books</Button>
        <div className="book-bar__actions">
          <Button startIcon={<EditOutlinedIcon />} onClick={() => setDialog('cover')}>Edit book</Button>
          <Button color="error" startIcon={<DeleteOutlineIcon />} onClick={() => setDialog('deleteBook')}>Delete book</Button>
        </div>
      </div>

      <div className={`book-reader${webgl ? ' book-reader--3d' : ''}`}>
        {!webgl && <BookCover book={book} className="book-cover--side" />}
        <div className="book-reader__main">
          <Typography variant="h1" sx={{ fontSize: { xs: '1.75rem', md: '2.25rem' } }}>{book.title.text}</Typography>
          {actionError && (
            <Alert severity="error" sx={{ my: 2 }} onClose={() => setActionError(null)}>
              {actionError.message}
            </Alert>
          )}
          {webgl ? (
            <SceneBoundary onFail={() => setWebgl(false)}>
              <Suspense fallback={<div className="book-scene is-placeholder" aria-hidden="true" />}>
                <BookScene
                  book={book}
                  current={current}
                  photos={photos}
                  onStep={(step) => go(current + step)}
                  reducedMotion={prefersReducedMotion()}
                  dark={resolved === 'dark'}
                  onFail={() => setWebgl(false)}
                />
              </Suspense>
            </SceneBoundary>
          ) : (
            <div className="book-reader__page">
              <PageView
                page={page}
                photos={photos}
                numbering={book.numbering}
                index={current}
                label={`Page ${current + 1} of ${count}${isEmpty(page) ? ', empty' : ''}`}
              />
            </div>
          )}
          {isEmpty(page) && (
            <Typography variant="body2" color="text.secondary">This page is empty. Choose Edit page to add photos and notes.</Typography>
          )}
          <div className="book-reader__nav">
            <Tooltip title="Previous page">
              <span><IconButton aria-label="Previous page" onClick={() => go(current - 1)} disabled={current === 0}><ChevronLeftIcon /></IconButton></span>
            </Tooltip>
            <Typography aria-live="polite">Page {current + 1} of {count}</Typography>
            <Tooltip title="Next page">
              <span><IconButton aria-label="Next page" onClick={() => go(current + 1)} disabled={current >= count - 1}><ChevronRightIcon /></IconButton></span>
            </Tooltip>
          </div>
          <div className="book-reader__nav">
            <Button variant="contained" startIcon={<EditOutlinedIcon />} disabled={pending} onClick={() => { setEditing({ page, number: current + 1 }); setDialog('editPage'); }}>
              Edit page
            </Button>
            <Button
              startIcon={<AddIcon />}
              disabled={pending}
              onClick={() => run(async () => {
                await addPage(page.id);
                setIndex(current + 1);
              })}
            >
              Add page after
            </Button>
            <Button color="error" startIcon={<DeleteOutlineIcon />} disabled={pending || count === 1} onClick={() => setDialog('deletePage')}>
              Delete page
            </Button>
          </div>
        </div>
      </div>

      {dialog === 'editPage' && editing && (
        <Suspense fallback={<div className="book-loading" role="status" aria-label="Opening the page editor"><CircularProgress /></div>}>
          <PageEditor
            page={editing.page}
            pageNumber={editing.number}
            numbering={book.numbering}
            images={images}
            photos={photos}
            onSave={(content) => savePage(editing.page.id, content)}
            onClose={() => { setDialog(null); setEditing(null); }}
          />
        </Suspense>
      )}
      <BookDialog
        open={dialog === 'cover'}
        book={book}
        onClose={() => setDialog(null)}
        onSave={async (fields) => {
          await update(fields);
          setDialog(null);
        }}
      />
      <ConfirmDialog
        open={dialog === 'deletePage'}
        title={`Delete page ${current + 1}?`}
        confirmLabel="Delete page"
        onConfirm={() => deletePage(page.id)}
        onClose={() => setDialog(null)}
      >
        Its photos and notes are removed from this book. The photos stay in your library.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'deleteBook'}
        title={`Delete “${book.title.text}”?`}
        confirmLabel="Delete book"
        onConfirm={async () => {
          await remove();
          navigate('/shelf');
        }}
        onClose={() => setDialog(null)}
      >
        All {count} {count === 1 ? 'page' : 'pages'} are deleted for good. The photos stay in your library.
      </ConfirmDialog>
    </div>
  );
}
