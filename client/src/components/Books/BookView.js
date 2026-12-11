import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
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
import BrushOutlinedIcon from '@mui/icons-material/BrushOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import CastIcon from '@mui/icons-material/Cast';
import CastConnectedIcon from '@mui/icons-material/CastConnected';
import { NOT_WATCHING, NO_SCREEN, castBook, castPhoto, pairedScreen } from '../Cast/cast';
import { useBook } from './useBooks';
import BookDialog from './BookDialog';
import { BookCover, PageView } from './BookArt';
import ConfirmDialog from '../common/ConfirmDialog';
import HostSignInPrompt from '../Events/HostSignInPrompt';
import Bookplate from '../common/Bookplate';
import useLibraryImages from '../Album/useLibraryImages';
import { hasWebGL, prefersReducedMotion } from './webgl';
import SceneBoundary from './SceneBoundary';
import { insideOf, lastSpread, leavesFor, sidesFor, spreadLabel, turnedFor } from './bookSpread';
import { useResolvedScheme } from '../common/ColorModeToggle';
import { bookDates } from './shelfOrder';

const isEmpty = (page) => page.items.length === 0 && !page.strokes?.length;
const MAX_ZOOM = 3;

// The canvas editor (and Konva) loads only when a page is edited.
const PageEditor = lazy(() => import('./PageEditor'));
// The 3D book (three.js) loads only where WebGL works; elsewhere the 2D page shows.
const BookScene = lazy(() => import('./BookScene'));

// Stands in for the 3D book while it loads: the cover where the closed book will appear.
const scenePlaceholder = (book) => (
  <div className="book-scene is-placeholder" aria-hidden="true">
    {book && <BookCover book={book} className="book-cover--loading" />}
  </div>
);

/**
 * One open book, shown a spread at a time from the front cover: turn the
 * pages, edit either side of the spread (the inside cover too), add and
 * delete pages, edit the cover or delete the book.
 */
export default function BookView({ bookId, onOpenAuth }) {
  const navigate = useNavigate();
  // The shelf passes its copy of the book, so the title and cover show while the rest loads.
  const shelfCopy = useLocation().state?.book;
  const preview = shelfCopy?.id === bookId ? shelfCopy : null;
  const email = useSelector((state) => state.user.email);
  const { images } = useLibraryImages(email);
  const photos = useMemo(() => new Map(images.map((img) => [img.name, img.url])), [images]);
  const { book, error, load, update, addPage, savePage, deletePage, remove } = useBook(bookId, true);
  const [spread, setSpread] = useState(0); // sheets turned; 0 is the closed front cover
  const [zoom, setZoom] = useState(1);
  const [actionError, setActionError] = useState(null);
  const [dialog, setDialog] = useState(null); // 'cover' | 'deletePage' | 'deleteBook' | 'editPage'
  // The page being edited, fixed when the editor opens: a reload after a conflict may shift pages.
  const [editing, setEditing] = useState(null); // { page, title, index (null when unnumbered) }
  const [deleting, setDeleting] = useState(null); // page index
  const [pending, setPending] = useState(false);
  const [webgl, setWebgl] = useState(hasWebGL);
  const { resolved } = useResolvedScheme();
  const sceneWrap = useRef(null);
  // Full screen uses the Fullscreen API where there is one, and fills the window either way.
  const [full, setFull] = useState(false);
  const toggleFull = () => {
    if (full) {
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      setFull(false);
    } else {
      setFull(true);
      sceneWrap.current?.requestFullscreen?.().catch(() => {});
    }
  };
  // Casting: the paired screen shows this book and follows the page turns.
  const [cast, setCast] = useState(null); // the screen's code while casting
  const [castNote, setCastNote] = useState('');
  // Only the URLs of photos in this book go to the screen.
  const castPhotos = useMemo(() => {
    if (!book) return {};
    const names = [...book.pages, insideOf(book)].flatMap((p) => p.items).filter((i) => i.type === 'photo').map((i) => i.photo);
    return Object.fromEntries(names.filter((n) => photos.has(n)).map((n) => [n, photos.get(n)]));
  }, [book, photos]);
  const castTurned = book ? Math.min(spread, lastSpread(book.pages.length)) : 0;
  useEffect(() => {
    if (!cast || !book) return;
    castBook(cast, { id: book.id, version: book.version, turned: castTurned, photos: castPhotos })
      .then((r) => setCastNote(r?.screenOnline === false ? NOT_WATCHING : ''), (err) => setCastNote(err.message));
    // book.id and version stand for the book; castPhotos follows its contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cast, book?.id, book?.version, castTurned, castPhotos]);
  // Clear the screen when casting stops or the book closes.
  useEffect(() => {
    if (!cast) return undefined;
    // Skip once the phone forgot this screen: a late clear would re-pair it after a disconnect.
    return () => { if (pairedScreen() === cast) castPhoto(cast, null).catch(() => {}); };
  }, [cast]);
  const toggleCast = () => {
    setCastNote('');
    if (cast) return setCast(null);
    // Read it now: the phone may have paired since the book opened.
    const code = pairedScreen();
    if (!code) return setCastNote(NO_SCREEN);
    return setCast(code);
  };

  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const count = book?.pages.length || 0;
  const last = count ? lastSpread(count) : 0;
  const turned = Math.min(spread, last);
  const go = (t) => setSpread(Math.max(0, Math.min(last, t)));
  const zoomTo = (z) => setZoom(Math.round(Math.max(1, Math.min(MAX_ZOOM, z)) * 100) / 100);

  useEffect(() => {
    const onKey = (e) => {
      if (dialog || e.target.closest?.('input, textarea, [contenteditable="true"]')) return;
      if (e.key === 'Escape') setFull(false);
      if (e.key === 'ArrowLeft') setSpread((t) => Math.max(0, Math.min(last, t) - 1));
      if (e.key === 'ArrowRight') setSpread((t) => Math.min(last, t + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last, dialog]);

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
        <Bookplate
          action={error.status === 404
            ? <Button variant="contained" component={RouterLink} to="/shelf">Back to your books</Button>
            : <Button variant="contained" onClick={load}>Retry</Button>}
        >
          <Alert severity="error" variant="outlined">{error.message}</Alert>
        </Bookplate>
      </div>
    );
  }
  if (!book) {
    return (
      <div className="book-page-wrap">
        <div className="book-bar">
          <Button component={RouterLink} to="/shelf" startIcon={<ArrowBackIcon />}>Your books</Button>
          {/* Holds the actions' space so the book doesn't jump down when they arrive */}
          <div className="book-bar__actions" style={{ visibility: 'hidden' }} aria-hidden="true">
            <Button tabIndex={-1} startIcon={<CastIcon />}>Play on screen</Button>
            <Button tabIndex={-1} startIcon={<EditOutlinedIcon />}>Edit book</Button>
            <Button tabIndex={-1} startIcon={<DeleteOutlineIcon />}>Delete book</Button>
          </div>
        </div>
        <div className="book-reader__main" aria-busy="true" aria-label="Loading book">
          {preview && <Typography variant="h1" sx={{ fontSize: { xs: '1.75rem', md: '2.25rem' } }}>{preview.title.text}</Typography>}
          {scenePlaceholder(preview)}
        </div>
      </div>
    );
  }

  const sides = sidesFor(leavesFor(count), turned);
  const inView = sides.filter(Number.isInteger);
  const label = `${spreadLabel(sides)}${inView.length ? ` of ${count}` : ''}`;
  const inside = insideOf(book);
  const pageLabel = (i) => `Page ${i + 1} of ${count}${isEmpty(book.pages[i]) ? ', empty' : ''}`;

  const addAfter = () => run(async () => {
    const after = inView.length ? inView[inView.length - 1] : null;
    await addPage(after === null ? null : book.pages[after].id);
    // Not go(): its page count is from before the new page.
    setSpread(turnedFor(after === null ? 0 : after + 1));
  });

  // The 2D view of one side of the spread.
  const flat = (s) => {
    if (s === 'cover') return <BookCover book={book} className="book-cover--flat" />;
    if (s === 'inside') return <PageView page={inside} photos={photos} label="Inside cover" />;
    if (Number.isInteger(s)) return <PageView page={book.pages[s]} photos={photos} numbering={book.numbering} index={s} label={pageLabel(s)} />;
    if (s === 'back') return <span className="book-flat book-flat--back" style={{ backgroundColor: book.coverColor }} />;
    return s === 'blank' ? <span className="book-flat" /> : null;
  };

  // Edit (and delete) buttons for what's in view.
  const sideActions = (s) => {
    if (s === 'cover') {
      return (
        <span key="cover" className="book-reader__side">
          <Button variant="contained" startIcon={<EditOutlinedIcon />} onClick={() => setDialog('cover')}>Edit cover</Button>
          <Button
            startIcon={<BrushOutlinedIcon />}
            disabled={pending}
            onClick={() => {
              // The cover's drawing edits like a page's, over the cover itself.
              setEditing({ cover: true, page: { id: 'cover', background: book.coverColor, pattern: 'none', items: [], strokes: book.coverStrokes || [] }, title: 'Draw on the cover', index: null });
              setDialog('editPage');
            }}
          >
            Draw on cover
          </Button>
        </span>
      );
    }
    if (s === 'inside') {
      return (
        <Button key="inside" variant="contained" startIcon={<EditOutlinedIcon />} disabled={pending} onClick={() => { setEditing({ page: inside, title: 'Edit inside cover', index: null }); setDialog('editPage'); }}>
          Edit inside cover
        </Button>
      );
    }
    if (!Number.isInteger(s)) return null;
    return (
      <span key={s} className="book-reader__side">
        <Button variant="contained" startIcon={<EditOutlinedIcon />} disabled={pending} onClick={() => { setEditing({ page: book.pages[s], title: `Edit page ${s + 1}`, index: s }); setDialog('editPage'); }}>
          Edit page {s + 1}
        </Button>
        <Tooltip title={count === 1 ? 'A book needs at least one page' : `Delete page ${s + 1}`}>
          <span>
            <IconButton aria-label={`Delete page ${s + 1}`} color="error" disabled={pending || count === 1} onClick={() => { setDeleting(s); setDialog('deletePage'); }}>
              <DeleteOutlineIcon />
            </IconButton>
          </span>
        </Tooltip>
      </span>
    );
  };

  return (
    <div className="book-page-wrap">
      <div className="book-bar">
        <Button component={RouterLink} to="/shelf" startIcon={<ArrowBackIcon />}>Your books</Button>
        <div className="book-bar__actions">
          <Button startIcon={cast ? <CastConnectedIcon /> : <CastIcon />} aria-pressed={Boolean(cast)} onClick={toggleCast}>
            {cast ? 'Stop playing on screen' : 'Play on screen'}
          </Button>
          <Button startIcon={<EditOutlinedIcon />} onClick={() => setDialog('cover')}>Edit book</Button>
          <Button color="error" startIcon={<DeleteOutlineIcon />} onClick={() => setDialog('deleteBook')}>Delete book</Button>
        </div>
      </div>

      <div className="book-reader">
        <div className="book-reader__main">
          <Typography variant="h1" sx={{ fontSize: { xs: '1.75rem', md: '2.25rem' } }}>{book.title.text}</Typography>
          <Typography variant="body2" color="text.secondary">{bookDates(book)}</Typography>
          {castNote && <Alert severity="info" sx={{ my: 1 }} onClose={() => setCastNote('')}>{castNote}</Alert>}
          {cast && !castNote && <Typography variant="body2" color="text.secondary" role="status">Playing on your screen. Turn the pages here.</Typography>}
          {actionError && (
            <Alert severity="error" sx={{ my: 2 }} onClose={() => setActionError(null)}>
              {actionError.message}
            </Alert>
          )}
          {webgl ? (
            <div className={`book-scene-wrap${full ? ' is-full' : ''}`} ref={sceneWrap}>
              <SceneBoundary onFail={() => setWebgl(false)}>
                <Suspense fallback={scenePlaceholder(book)}>
                  <BookScene
                    book={book}
                    turned={turned}
                    photos={photos}
                    onStep={(step) => go(turned + step)}
                    zoom={zoom}
                    onZoom={zoomTo}
                    reducedMotion={prefersReducedMotion()}
                    dark={resolved === 'dark'}
                    onFail={() => setWebgl(false)}
                  />
                </Suspense>
              </SceneBoundary>
              <div className="book-zoom" role="group" aria-label="Zoom">
                <Tooltip title="Zoom out"><span><IconButton aria-label="Zoom out" onClick={() => zoomTo(zoom / 1.5)} disabled={zoom <= 1}><ZoomOutIcon /></IconButton></span></Tooltip>
                <Tooltip title="Zoom in"><span><IconButton aria-label="Zoom in" onClick={() => zoomTo(zoom * 1.5)} disabled={zoom >= MAX_ZOOM}><ZoomInIcon /></IconButton></span></Tooltip>
                <Tooltip title={full ? 'Exit full screen' : 'Full screen'}>
                  <IconButton aria-label={full ? 'Exit full screen' : 'Full screen'} onClick={toggleFull}>{full ? <FullscreenExitIcon /> : <FullscreenIcon />}</IconButton>
                </Tooltip>
              </div>
              {full && (
                <div className="book-full-nav">
                  <IconButton aria-label="Previous pages" onClick={() => go(turned - 1)} disabled={turned === 0}><ChevronLeftIcon /></IconButton>
                  <Typography variant="body2" aria-hidden="true">{label}</Typography>
                  <IconButton aria-label="Next pages" onClick={() => go(turned + 1)} disabled={turned >= last}><ChevronRightIcon /></IconButton>
                </div>
              )}
            </div>
          ) : (
            <div className={`book-spread${turned === 0 ? ' is-closed' : ''}`}>
              {sides.map((s, k) => s !== null && <div key={k} className="book-spread__side">{flat(s)}</div>)}
            </div>
          )}
          {inView.length > 0 && inView.every((i) => isEmpty(book.pages[i])) && (
            <Typography variant="body2" color="text.secondary">
              {inView.length === 1 ? 'This page is empty.' : 'These pages are empty.'} Choose Edit page to add photos, notes and drawings.
            </Typography>
          )}
          <div className="book-reader__nav">
            <Tooltip title="Previous pages">
              <span><IconButton aria-label="Previous pages" onClick={() => go(turned - 1)} disabled={turned === 0}><ChevronLeftIcon /></IconButton></span>
            </Tooltip>
            <Typography aria-live="polite" sx={{ minWidth: 0, textAlign: 'center' }}>{label}</Typography>
            <Tooltip title="Next pages">
              <span><IconButton aria-label="Next pages" onClick={() => go(turned + 1)} disabled={turned >= last}><ChevronRightIcon /></IconButton></span>
            </Tooltip>
          </div>
          <div className="book-reader__nav">
            {sides.map(sideActions)}
            <Button startIcon={<AddIcon />} disabled={pending} onClick={addAfter}>
              {inView.length ? `Add page after ${inView[inView.length - 1] + 1}` : 'Add page at the start'}
            </Button>
          </div>
        </div>
      </div>

      {dialog === 'editPage' && editing && (
        <Suspense fallback={<div className="book-loading" role="status" aria-label="Opening the page editor"><CircularProgress /></div>}>
          <PageEditor
            page={editing.page}
            title={editing.title}
            numbering={editing.index === null ? null : book.numbering}
            index={editing.index ?? 0}
            images={images}
            photos={photos}
            cover={editing.cover ? book : null}
            onSave={(content) => (editing.cover ? update({ coverStrokes: content.strokes }) : savePage(editing.page.id, content))}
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
        open={dialog === 'deletePage' && deleting !== null}
        title={`Delete page ${(deleting ?? 0) + 1}?`}
        confirmLabel="Delete page"
        onConfirm={() => deletePage(book.pages[deleting].id)}
        onClose={() => { setDialog(null); setDeleting(null); }}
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
