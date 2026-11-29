import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import { tokens } from '../../theme';
import { qrDataUrl } from '../Events/qrCard';
import useImageStatus from '../common/useImageStatus';
import { castPhoto, newScreenCode, pairLink, pairScreen, readCastBook, readScreen, screenCode, setDisplayPaired } from './cast';
import SceneBoundary from '../Books/SceneBoundary';
import { lastSpread } from '../Books/bookSpread';
import { prefersReducedMotion } from '../Books/webgl';
import { useResolvedScheme } from '../common/ColorModeToggle';
import '../Slideshow/Slideshow.css';
import '../Books/Books.css';

// three.js loads only when a book is cast to this screen.
const BookScene = lazy(() => import('../Books/BookScene'));

const POLL_MS = 1500;
const RETRY_MS = 3000;
const noop = () => {};
const toggleFullscreen = () => {
  const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  p?.catch(() => {});
};

/**
 * One cast photo on its own stage. The transition class is added only once the
 * photo has loaded; otherwise the animation plays out while it is still invisible.
 * Nobody is at the screen to press Retry, so a failed load retries by itself.
 */
function CastImage({ photo, onLoaded, spinner }) {
  // No cache-busting: it would break signed URLs. The remount alone re-requests a failed image.
  const img = useImageStatus(photo.url, { bust: false });
  const { status, retry } = img;
  // shortcut: retries forever while this photo is up; fine, the phone moves on or stops casting.
  useEffect(() => {
    if (status !== 'error') return undefined;
    const t = setTimeout(retry, RETRY_MS);
    return () => clearTimeout(t);
  }, [status, retry]);
  useEffect(() => { if (status === 'loaded') onLoaded(); }, [status, onLoaded]);
  const loaded = status === 'loaded';
  return (
    <div className={`slideshow__stage${loaded ? ` slideshow__stage--${photo.transition || 'fade'}` : ''}`} style={{ padding: 0 }}>
      {!loaded && spinner && <CircularProgress aria-label="Loading photo" sx={{ position: 'absolute', color: tokens.viewerTextSecondary }} />}
      <img
        key={img.key}
        ref={img.ref}
        src={img.src}
        alt={photo.title}
        onLoad={img.onLoad}
        onError={img.onError}
        className={`slideshow__image${loaded ? ' is-loaded' : ''}`}
      />
    </div>
  );
}

/**
 * A photo book cast from a phone, in 3D, turning to whichever spread the
 * phone shows. The book is fetched again when the phone's copy changes
 * (its version), and the last copy stays up meanwhile.
 */
function CastBook({ code, cast }) {
  const [data, setData] = useState(null); // { book, photos: Map }
  const [failed, setFailed] = useState(false);
  const { resolved } = useResolvedScheme();
  const key = `${cast.id}:${cast.version}`;

  useEffect(() => {
    let alive = true;
    let retry;
    const load = () => readCastBook(code).then(
      ({ book, photos }) => alive && setData({ book, photos: new Map(Object.entries(photos || {})) }),
      () => { if (alive) retry = setTimeout(load, RETRY_MS); }, // nobody is at the screen to press Retry
    );
    load();
    return () => { alive = false; clearTimeout(retry); };
  }, [code, key]);

  const spinner = <CircularProgress aria-label="Loading the book" sx={{ position: 'absolute', inset: 0, m: 'auto' }} />;
  let body = spinner;
  if (failed) {
    body = <Typography sx={{ m: 'auto' }}>This screen can’t show 3D books. Try another browser.</Typography>;
  } else if (data) {
    const { book, photos } = data;
    body = (
      <SceneBoundary onFail={() => setFailed(true)}>
        <Suspense fallback={spinner}>
          <BookScene
            book={book}
            turned={Math.min(cast.turned, lastSpread(book.pages.length))}
            photos={photos}
            onStep={noop}
            reducedMotion={prefersReducedMotion()}
            dark={resolved === 'dark'}
            onFail={() => setFailed(true)}
          />
        </Suspense>
      </SceneBoundary>
    );
  }
  return (
    <div className="book-scene-wrap is-full" onClick={toggleFullscreen} style={{ cursor: 'none', display: 'flex' }}>
      {body}
    </div>
  );
}

const pageSx = { minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 2, px: 2, py: 4 };

/** Phone side: opened by scanning the screen's QR code. */
function PairPhone({ code }) {
  const isLoggedIn = useSelector((state) => state.user.isLoggedIn);
  const [state, setState] = useState('pending'); // pending | done | error
  useEffect(() => {
    if (!/^[A-Za-z0-9_-]{22,64}$/.test(code)) return setState('error');
    castPhoto(code, null).then(() => { pairScreen(code); setState('done'); }, () => setState('error'));
    return undefined;
  }, [code]);

  if (state === 'pending') return <Box sx={pageSx}><CircularProgress aria-label="Connecting to the screen" /></Box>;
  return (
    <Box sx={pageSx}>
      <Typography variant="h1" sx={{ fontSize: { xs: '2rem', md: '2.75rem' } }}>
        {state === 'done' ? 'Screen connected' : 'Couldn’t connect'}
      </Typography>
      <Typography sx={{ color: tokens.textSecondary, maxWidth: 440 }}>
        {state === 'done'
          ? 'Open a slideshow and tap the screen button in its top left corner, or open a photo book and choose Play on screen.'
          : 'This code didn’t work. Refresh the screen and scan its new code.'}
      </Typography>
      {state === 'done' && (
        <Button variant="contained" component={RouterLink} to={isLoggedIn ? '/album_display' : '/'}>
          {isLoggedIn ? 'Open my library' : 'Back to home'}
        </Button>
      )}
    </Box>
  );
}

/** Display side: shows a pairing QR code, then whatever the phone casts. */
function Display() {
  const [code, setCode] = useState(screenCode);
  const [qr, setQr] = useState('');
  const [screen, setScreen] = useState({ paired: false, photo: null });

  useEffect(() => { qrDataUrl(pairLink(code)).then(setQr, () => {}); }, [code]);

  useEffect(() => {
    let alive = true;
    const poll = () => readScreen(code).then((s) => alive && setScreen(s), () => {}); // keep the last photo on a blip
    poll();
    const t = setInterval(poll, POLL_MS);
    return () => { alive = false; clearInterval(t); };
  }, [code]);

  // Tell the top bar while a phone is paired. When the pairing ends (either device
  // disconnected), switch to a fresh code: the old one stays dead on the server.
  const wasPaired = useRef(false);
  useEffect(() => {
    setDisplayPaired(screen.paired ? code : null);
    if (screen.paired) wasPaired.current = true;
    else if (wasPaired.current) {
      wasPaired.current = false;
      setScreen({ paired: false, photo: null });
      setCode(newScreenCode());
    }
  }, [screen.paired, code]);
  useEffect(() => () => setDisplayPaired(null), []);

  // Moving the mouse lifts the top bar above the full-screen photo or book for a moment,
  // so "Disconnect screens" stays reachable on this device too.
  useEffect(() => {
    let t;
    const wake = () => {
      document.body.classList.add('screen-awake');
      clearTimeout(t);
      t = setTimeout(() => document.body.classList.remove('screen-awake'), 3000);
    };
    window.addEventListener('pointermove', wake);
    return () => { window.removeEventListener('pointermove', wake); clearTimeout(t); document.body.classList.remove('screen-awake'); };
  }, []);

  const { photo } = screen;
  useEffect(() => { if (photo?.next) new Image().src = photo.next; }, [photo?.next]);

  // The last photo that finished loading stays up until the next one is ready to animate in over it.
  const [shown, setShown] = useState(null);
  useEffect(() => { if (!photo) setShown(null); }, [photo]);
  const onLoaded = useCallback(() => setShown(photo), [photo]);

  if (screen.book) return <CastBook code={code} cast={screen.book} />;

  if (photo) {
    return (
      <Box
        className="slideshow"
        onClick={toggleFullscreen}
        sx={{ position: 'fixed', inset: 0, zIndex: 1300, cursor: 'none' }}
      >
        {/* Keyed by URL, so the incoming layer becomes the shown one without remounting (and replaying). */}
        {shown && shown.url !== photo.url && <CastImage key={shown.url} photo={shown} onLoaded={noop} />}
        <CastImage key={photo.url} photo={photo} onLoaded={onLoaded} spinner={!shown} />
      </Box>
    );
  }

  return (
    <Box sx={pageSx}>
      <Typography variant="h1" sx={{ fontSize: { xs: '2rem', md: '2.75rem' } }}>
        {screen.paired ? 'Phone connected' : 'Connect this screen'}
      </Typography>
      <Typography sx={{ color: tokens.textSecondary, maxWidth: 480 }}>
        {screen.paired
          ? 'Start a slideshow on your phone and tap the screen button in its top left corner, or open a photo book and choose Play on screen. It will appear here.'
          : 'Scan this code with your phone’s camera. Your phone then controls the slideshow or photo book shown on this screen.'}
      </Typography>
      {qr
        ? <Box component="img" src={qr} alt="Pairing QR code" sx={{ width: 280, height: 280, borderRadius: 2, opacity: screen.paired ? 0.5 : 1 }} />
        : <CircularProgress aria-label="Making the pairing code" />}
      <Typography variant="body2" sx={{ color: tokens.textSecondary }}>Keep this page open. Click a photo or book to go full screen.</Typography>
    </Box>
  );
}

export default function Screen() {
  const [params] = useSearchParams();
  const code = params.get('code');
  return code ? <PairPhone code={code} /> : <Display />;
}
