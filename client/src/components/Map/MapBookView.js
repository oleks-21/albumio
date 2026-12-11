import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import Bookplate from '../common/Bookplate';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import FavoriteIcon from '@mui/icons-material/Favorite';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import { bookApi } from '../Books/bookApi';
import { lastSpread } from '../Books/bookSpread';
import SceneBoundary from '../Books/SceneBoundary';
import { prefersReducedMotion } from '../Books/webgl';
import { useResolvedScheme } from '../common/ColorModeToggle';

const BookScene = lazy(() => import('../Books/BookScene'));

/** A book opened from the map, to read (and like) but not edit. */
export default function MapBookView({ bookId }) {
  const [data, setData] = useState(null); // { book, photos: Map }
  const [error, setError] = useState(null);
  const [turned, setTurned] = useState(0);
  const [failed, setFailed] = useState(false);
  const [likeError, setLikeError] = useState(null);
  const { resolved } = useResolvedScheme();

  const load = useCallback(() => bookApi.mapGet(bookId).then(
    ({ book, photos }) => { setData({ book, photos: new Map(Object.entries(photos)) }); setError(null); },
    setError,
  ), [bookId]);
  useEffect(() => { load(); }, [load]);

  const back = <Button component={RouterLink} to="/map" startIcon={<ArrowBackIcon />}>Back to the map</Button>;
  if (error) {
    return (
      <div className="book-page-wrap">
        {back}
        <Bookplate action={error.status !== 404 && <Button variant="contained" onClick={load}>Retry</Button>}>
          <Alert severity="error" variant="outlined">{error.status === 404 ? 'This book isn’t public anymore.' : error.message}</Alert>
        </Bookplate>
      </div>
    );
  }
  if (!data) return <div className="book-page-wrap" style={{ display: 'grid', placeItems: 'center', minHeight: 240 }}><CircularProgress aria-label="Loading the book" /></div>;

  const { book, photos } = data;
  const last = lastSpread(book.pages.length);
  const go = (n) => setTurned(Math.max(0, Math.min(last, n)));
  const toggleLike = async () => {
    setLikeError(null);
    try {
      const next = await bookApi.like(book.id, !book.liked);
      setData((prev) => ({ ...prev, book: { ...prev.book, ...next } }));
    } catch (err) {
      setLikeError(err.message);
    }
  };

  return (
    <div className="book-page-wrap">
      <div className="book-map-viewer__bar">
        {back}
        <Typography variant="h1" sx={{ fontSize: '1.375rem', fontWeight: 600, fontFamily: 'inherit', flex: 1 }}>{book.title.text}</Typography>
        {book.mine ? (
          <Button component={RouterLink} to={`/shelf/${book.id}`}>Edit on your shelf</Button>
        ) : book.public && (
          <Button onClick={toggleLike} aria-pressed={book.liked} startIcon={book.liked ? <FavoriteIcon /> : <FavoriteBorderIcon />}>
            {book.likeCount} {book.liked ? 'Liked' : 'Like'}
          </Button>
        )}
      </div>
      {likeError && <Alert severity="error" variant="outlined">{likeError}</Alert>}
      <div className="book-scene-wrap">
        {failed ? (
          <Typography sx={{ m: 'auto' }}>This browser can’t show 3D books. Try another browser.</Typography>
        ) : (
          <SceneBoundary onFail={() => setFailed(true)}>
            <Suspense fallback={<CircularProgress aria-label="Loading the book" sx={{ m: 'auto' }} />}>
              <BookScene
                book={book}
                turned={turned}
                photos={photos}
                onStep={(step) => go(turned + step)}
                reducedMotion={prefersReducedMotion()}
                dark={resolved === 'dark'}
                onFail={() => setFailed(true)}
              />
            </Suspense>
          </SceneBoundary>
        )}
      </div>
      <div className="book-map-viewer__nav">
        <IconButton aria-label="Previous pages" onClick={() => go(turned - 1)} disabled={turned === 0}><ChevronLeftIcon /></IconButton>
        <IconButton aria-label="Next pages" onClick={() => go(turned + 1)} disabled={turned >= last}><ChevronRightIcon /></IconButton>
      </div>
    </div>
  );
}
