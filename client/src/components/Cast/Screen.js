import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import { tokens } from '../../theme';
import { qrDataUrl } from '../Events/qrCard';
import { castPhoto, pairLink, pairScreen, readScreen, screenCode } from './cast';
import '../Slideshow/Slideshow.css';

const POLL_MS = 1500;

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
          ? 'Open a slideshow and tap the screen button in its top left corner to play it on the screen.'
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
  const [code] = useState(screenCode);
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

  const { photo } = screen;
  useEffect(() => { if (photo?.next) new Image().src = photo.next; }, [photo?.next]);

  if (photo) {
    return (
      <Box
        className="slideshow"
        onClick={() => {
          const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
          p?.catch(() => {});
        }}
        sx={{ position: 'fixed', inset: 0, zIndex: 1300, cursor: 'none' }}
      >
        <div className="slideshow__stage" key={photo.url} style={{ padding: 0 }}>
          <img
            src={photo.url}
            alt={photo.title}
            className="slideshow__image"
            onLoad={(e) => e.currentTarget.classList.add('is-loaded')}
          />
        </div>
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
          ? 'Start a slideshow on your phone and tap the screen button in its top left corner. Photos will appear here.'
          : 'Scan this code with your phone’s camera. Your phone then controls the slideshow shown on this screen.'}
      </Typography>
      {qr
        ? <Box component="img" src={qr} alt="Pairing QR code" sx={{ width: 280, height: 280, borderRadius: 2, opacity: screen.paired ? 0.5 : 1 }} />
        : <CircularProgress aria-label="Making the pairing code" />}
      <Typography variant="body2" sx={{ color: tokens.textSecondary }}>Keep this page open. Click a photo to go full screen.</Typography>
    </Box>
  );
}

export default function Screen() {
  const [params] = useSearchParams();
  const code = params.get('code');
  return code ? <PairPhone code={code} /> : <Display />;
}
