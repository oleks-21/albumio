import { useCallback, useEffect, useRef, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import IconButton from '@mui/material/IconButton';
import Button from '@mui/material/Button';
import Slider from '@mui/material/Slider';
import Typography from '@mui/material/Typography';
import Tooltip from '@mui/material/Tooltip';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import { ThemeProvider } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import SkipPreviousRoundedIcon from '@mui/icons-material/SkipPreviousRounded';
import SkipNextRoundedIcon from '@mui/icons-material/SkipNextRounded';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import AnimationIcon from '@mui/icons-material/Animation';
import CastIcon from '@mui/icons-material/Cast';
import CastConnectedIcon from '@mui/icons-material/CastConnected';
import { thumbUrl } from '../Album/PhotoCard';
import { castPhoto, disconnectScreen, forgetScreen, pairedScreen } from '../Cast/cast';
import { viewerTheme, tokens } from '../../theme';
import useImageStatus from '../common/useImageStatus';
import './Slideshow.css';

const HIDE_AFTER_MS = 3000;
const TRANSITIONS = { fade: 'Fade', slide: 'Slide', zoom: 'Zoom', none: 'None' };
const NOT_WATCHING = 'The screen isn’t responding. On the screen, open “Connect a screen” and scan its code again.';
const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
const canFullscreen = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

function Slide({ photo, onSkip, signed, onImageRetry }) {
  const img = useImageStatus(photo.url, { identity: photo.id, bust: !signed });
  const title = photo.title ?? photo.name;
  if (img.status === 'error') {
    return (
      <div className="slideshow__failed">
        <Typography>“{title}” didn’t load.</Typography>
        <div>
          <Button variant="outlined" onClick={() => { img.retry(); onImageRetry?.(photo); }} sx={{ mr: 1 }}>Retry</Button>
          {onSkip && <Button onClick={onSkip}>Skip</Button>}
        </div>
      </div>
    );
  }
  return (
    <img
      key={img.key}
      ref={img.ref}
      src={img.src}
      alt={title}
      onLoad={img.onLoad}
      onError={img.onError}
      className={`slideshow__image${img.status === 'loaded' ? ' is-loaded' : ''}`}
    />
  );
}

/**
 * Full-screen slideshow over the library's current visible photos. Starts
 * paused; Space plays/pauses, arrows navigate, Escape closes. Event albums
 * pass `signed` URLs and `onImageRetry` to refresh an expired one.
 */
export default function Slideshow({ images, scopeLabel = 'all photos', onClose, signed = false, onImageRetry }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [interval, setIntervalMs] = useState(5000);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [transition, setTransition] = useState('fade');
  const [transitionMenu, setTransitionMenu] = useState(null);
  const rootRef = useRef(null);
  const dockRef = useRef(null);
  const hideTimer = useRef(null);
  const stripRef = useRef(null);
  const [screen, setScreen] = useState(pairedScreen);
  const playingRef = useRef(false);
  playingRef.current = playing;
  const [casting, setCasting] = useState(false);
  const [castNote, setCastNote] = useState('');

  const count = images.length;
  const photo = images[Math.min(index, count - 1)];

  const go = useCallback((delta) => {
    if (count < 2) return;
    setIndex((i) => (i + delta + count) % count);
  }, [count]);

  // Auto-advance while playing.
  useEffect(() => {
    if (!playing || count < 2) return undefined;
    const t = setTimeout(() => go(1), interval);
    return () => clearTimeout(t);
  }, [playing, index, interval, count, go]);

  // Mirror the current photo to the paired screen while casting.
  useEffect(() => {
    if (!casting || !photo) return;
    const next = count > 1 ? images[(index + 1) % count]?.url : null;
    castPhoto(screen, { url: photo.url, title: photo.title ?? photo.name ?? '', next, transition })
      // Older APIs answer 204 (null): treat that as fine.
      .then((r) => setCastNote(r?.screenOnline === false ? NOT_WATCHING : ''), (err) => setCastNote(err.message));
  }, [casting, photo, images, index, count, screen, transition]);

  // Clear the screen when casting stops or the slideshow closes.
  useEffect(() => {
    if (!casting) return undefined;
    // Skip once the phone forgot this screen: a late clear would re-pair it after a disconnect.
    return () => { if (pairedScreen() === screen) castPhoto(screen, null).catch(() => {}); };
  }, [casting, screen]);

  const toggleCast = () => {
    // Read it now, not at mount: the phone may have paired (again) since the slideshow opened.
    const code = pairedScreen();
    setScreen(code);
    if (!code) {
      setCastNote('No screen connected. On the screen, open Albumio and tap “Connect a screen”, then scan its code.');
      return;
    }
    setCasting((c) => !c);
    setCastNote('');
  };

  const disconnect = () => {
    forgetScreen();
    disconnectScreen(screen).catch(() => {}); // the phone has forgotten it either way
    setCasting(false);
    setScreen(null);
    setCastNote('Screen disconnected.');
  };

  // Keep the current thumbnail in view in the jump strip.
  useEffect(() => {
    stripRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [index]);

  // Preload the next photo.
  useEffect(() => {
    if (count < 2) return;
    const next = images[(index + 1) % count];
    if (next) new Image().src = next.url;
  }, [index, images, count]);

  // Show controls on activity; hide after inactivity while playing, but never
  // while a control has keyboard focus.
  const poke = useCallback(() => {
    setControlsVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      const active = document.activeElement;
      const keyboardFocusInDock = (dockRef.current?.contains(active) || stripRef.current?.contains(active)) && active.matches(':focus-visible');
      if (playingRef.current && !keyboardFocusInDock) setControlsVisible(false);
    }, HIDE_AFTER_MS);
  }, []);

  useEffect(() => {
    if (playing) poke();
    else {
      clearTimeout(hideTimer.current);
      setControlsVisible(true);
    }
  }, [playing, poke]);

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  // Track the Fullscreen API separately from the viewport overlay.
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else rootRef.current?.requestFullscreen?.().catch(() => {});
  };

  const handleKeyDown = (e) => {
    poke();
    if (isTyping(e.target)) return;
    if (e.key === ' ' || e.key === 'Spacebar') {
      if (e.target.closest?.('button')) return; // let the focused button handle it
      e.preventDefault();
      if (count > 1) setPlaying((p) => !p);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(1);
    }
  };

  if (!photo) return null;

  const hidden = !controlsVisible;

  return (
    <ThemeProvider theme={viewerTheme}>
      <Dialog
        open
        fullScreen
        onClose={onClose}
        onKeyDown={handleKeyDown}
        aria-label={`Slideshow: ${scopeLabel}`}
        slotProps={{ paper: { sx: { bgcolor: tokens.viewerBg, color: tokens.viewerText } } }}
      >
        <div
          ref={rootRef}
          className={`slideshow${hidden ? ' is-idle' : ''}`}
          onPointerMove={poke}
          onPointerDown={poke}
          onTouchStart={poke}
        >
          <div className="slideshow__top">
            <Tooltip title={casting ? 'Stop playing on screen' : 'Play on connected screen'}>
              <IconButton
                aria-label={casting ? 'Stop playing on screen' : 'Play on connected screen'}
                aria-pressed={casting}
                onClick={toggleCast}
                sx={{ mr: 1, color: casting ? tokens.highlight : tokens.viewerText }}
              >
                {casting ? <CastConnectedIcon /> : <CastIcon />}
              </IconButton>
            </Tooltip>
            <Typography variant="body2" sx={{ color: tokens.viewerTextSecondary }} noWrap>
              {castNote || (casting ? `Playing on screen · ${scopeLabel}` : `Slideshow · ${scopeLabel}`)}
            </Typography>
            {screen && (
              <Button size="small" onClick={disconnect} sx={{ ml: 'auto', flexShrink: 0, color: tokens.viewerText }}>
                Disconnect
              </Button>
            )}
          </div>

          <div className={`slideshow__stage slideshow__stage--${transition}`} key={index} aria-live={playing ? 'off' : 'polite'}>
            <Slide photo={photo} onSkip={count > 1 ? () => go(1) : null} signed={signed} onImageRetry={onImageRetry} />
          </div>

          <div className="slideshow__bottom">
            {count > 1 && (
              <div className="slideshow__strip" ref={stripRef} role="group" aria-label="Jump to photo">
                {images.map((p, i) => (
                  <button
                    key={p.id ?? p.name ?? i}
                    type="button"
                    aria-current={i === index ? 'true' : undefined}
                    aria-label={`Photo ${i + 1}: ${p.title ?? p.name}`}
                    className="slideshow__thumb"
                    onClick={() => setIndex(i)}
                  >
                    <img src={p.raw?.thumbUrl ?? thumbUrl(p.url)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}

            <div className="slideshow__dock" ref={dockRef} role="toolbar" aria-label="Slideshow controls">
              <Tooltip title="Previous (←)">
                <span>
                  <IconButton aria-label="Previous photo" onClick={() => go(-1)} disabled={count < 2}>
                    <SkipPreviousRoundedIcon />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title={playing ? 'Pause (Space)' : 'Play (Space)'}>
                <span>
                  <IconButton
                    aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
                    onClick={() => setPlaying((p) => !p)}
                    disabled={count < 2}
                    className="slideshow__play"
                  >
                    {playing ? <PauseRoundedIcon fontSize="large" /> : <PlayArrowRoundedIcon fontSize="large" />}
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Next (→)">
                <span>
                  <IconButton aria-label="Next photo" onClick={() => go(1)} disabled={count < 2}>
                    <SkipNextRoundedIcon />
                  </IconButton>
                </span>
              </Tooltip>
              <Typography variant="body2" sx={{ minWidth: 56, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }} aria-live="polite">
                {index + 1} / {count}
              </Typography>
              <div className="slideshow__interval">
                <Typography id="slideshow-interval-label" variant="body2" sx={{ whiteSpace: 'nowrap' }}>
                  Every {interval / 1000}s
                </Typography>
                <Slider
                  min={2000}
                  max={15000}
                  step={1000}
                  value={interval}
                  onChange={(_, val) => setIntervalMs(val)}
                  aria-labelledby="slideshow-interval-label"
                  getAriaValueText={(v) => `${v / 1000} seconds per photo`}
                  size="small"
                  sx={{ width: 120 }}
                />
              </div>
              <Tooltip title={`Transition: ${TRANSITIONS[transition]}`}>
                <IconButton
                  aria-label="Transition type"
                  aria-haspopup="menu"
                  aria-expanded={Boolean(transitionMenu)}
                  onClick={(e) => setTransitionMenu(e.currentTarget)}
                >
                  <AnimationIcon />
                </IconButton>
              </Tooltip>
              <Menu
                anchorEl={transitionMenu}
                open={Boolean(transitionMenu)}
                onClose={() => setTransitionMenu(null)}
                container={rootRef.current}
              >
                {Object.entries(TRANSITIONS).map(([value, label]) => (
                  <MenuItem
                    key={value}
                    selected={value === transition}
                    onClick={() => { setTransition(value); setTransitionMenu(null); }}
                  >
                    {label}
                  </MenuItem>
                ))}
              </Menu>
              {canFullscreen && (
                <Tooltip title={fullscreen ? 'Exit full screen' : 'Full screen'}>
                  <IconButton aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'} onClick={toggleFullscreen}>
                    {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
                  </IconButton>
                </Tooltip>
              )}
              <Button onClick={onClose} startIcon={<CloseIcon />} sx={{ color: tokens.viewerText }}>
                Close
              </Button>
            </div>
          </div>
        </div>
      </Dialog>
    </ThemeProvider>
  );
}
