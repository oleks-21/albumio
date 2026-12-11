import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Link from '@mui/material/Link';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import './MainPage.css';
import { tokens } from '../../theme';
import SectionContainer from '../common/SectionContainer';
import Reveal from '../common/Reveal';
import BrandMark from '../common/BrandMark';
import { useResolvedScheme } from '../common/ColorModeToggle';

const IMG = `${process.env.PUBLIC_URL}/images`;

// Apricot button on the cloth-bound bands, in both color schemes.
const ctaButtonSx = { flexShrink: 0, bgcolor: tokens.highlight, color: tokens.onHighlight, '&:hover': { bgcolor: tokens.highlight, filter: 'brightness(1.07)' } };

// The hero filmstrip: staggered heights, tallest in the middle.
const FILMSTRIP = [
  { src: 'beach-walk.jpg', alt: 'A parent carrying a small child along a sandy beach', w: 800, h: 533 },
  { src: 'harbour-lane.jpg', alt: 'A narrow stone lane opening onto the sea', w: 800, h: 1200 },
  { src: 'lake-canoe.jpg', alt: 'A person in a red jacket canoeing across a calm turquoise lake', w: 1600, h: 1067, main: true },
  { src: 'fawn.jpg', alt: 'A young deer in a sunlit forest', w: 800, h: 1200 },
  { src: 'blanket-pug.jpg', alt: 'A pug wrapped in a checked blanket on a forest path', w: 800, h: 533 },
];

const STEPS = [
  {
    title: 'Add photos',
    text: 'Choose a batch of photos, give them a collection name, and watch each one upload.',
    image: (scheme) => `${IMG}/walkthrough/add-photos-${scheme}.jpg`,
    alt: 'The Albumio upload dialog with three chosen photos and a collection name filled in',
  },
  {
    title: 'Organize collections',
    text: 'Filter by collection, search by name, and rename or re-file any photo from its viewer.',
    image: (scheme) => `${IMG}/walkthrough/organize-${scheme}.jpg`,
    alt: 'The Albumio library showing a collections sidebar beside a grid of photos',
  },
  {
    title: 'Enjoy a slideshow',
    text: 'Play every photo, a few collections, or a saved selection full screen at your own pace.',
    // The slideshow is dark in both color schemes.
    image: () => `${IMG}/walkthrough/slideshow.jpg`,
    alt: 'An Albumio slideshow showing one photo on a dark stage with playback controls',
  },
];

// Shown only once event albums are live (set at build time).
const SHOW_EVENT_ALBUMS = process.env.REACT_APP_EVENT_ALBUMS === 'true';

const EVENT_POINTS = [
  { title: 'Share one link or QR code', text: 'Print it on a table card or send it to the group chat.' },
  { title: 'Guests just add photos', text: 'From their phone, with no app and no account.' },
  { title: 'You decide who sees what', text: 'Each link can add, view or download — and you can switch it off anytime.' },
];

const GALLERY = [
  { src: 'fjord.jpg', alt: 'A deep blue fjord between steep cliffs', w: 1000, h: 667, className: 'home-gallery__item--big' },
  { src: 'harbour-lane.jpg', alt: 'A narrow stone lane opening onto the sea', w: 800, h: 1200, className: 'home-gallery__item--tall' },
  { src: 'fawn.jpg', alt: 'A young deer in a sunlit forest', w: 800, h: 1200, className: 'home-gallery__item--tall' },
  { src: 'valley.jpg', alt: 'Sunlit pines in a valley under granite walls', w: 1000, h: 667 },
  { src: 'jetty.jpg', alt: 'A wooden jetty leading to a pavilion over calm water', w: 800, h: 541 },
  { src: 'coastline.jpg', alt: 'Turquoise sea below pale sandstone cliffs', w: 1000, h: 667, className: 'home-gallery__item--wide' },
];

export default function MainPage({ onOpenAuth }) {
  const isLoggedIn = useSelector(state => state.user.isLoggedIn);
  const location = useLocation();
  // Product screenshots match the color scheme on screen.
  const { resolved: scheme } = useResolvedScheme();

  // Honour /#how-it-works links from the header and other pages.
  useEffect(() => {
    if (!location.hash) return;
    const target = document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView({ block: 'start' });
  }, [location.hash]);

  const primaryAction = isLoggedIn ? (
    <Button variant="contained" size="large" component={RouterLink} to="/album_display">
      Open your library
    </Button>
  ) : (
    <Button variant="contained" size="large" onClick={() => onOpenAuth?.('register')}>
      Create your gallery
    </Button>
  );

  return (
    <div className="home">
      {/* Hero */}
      <section className="home-hero" aria-labelledby="home-title">
        <SectionContainer sx={{ position: 'relative' }}>
          {/* Decorative tilted prints either side of the headline (wide screens only) */}
          <figure className="home-print home-print--left" aria-hidden="true">
            <img src={`${IMG}/samples/jetty.jpg`} alt="" width={800} height={541} />
          </figure>
          <figure className="home-print home-print--right" aria-hidden="true">
            <img src={`${IMG}/samples/valley.jpg`} alt="" width={1000} height={667} />
          </figure>

          <div className="home-hero__copy">
            <p className="home-eyebrow">
              <span className="home-eyebrow__dot" aria-hidden="true" />
              Your personal photo gallery
            </p>
            <Typography
              id="home-title"
              variant="h1"
              sx={{ fontSize: { xs: '2.5rem', sm: '3.5rem', md: '4.75rem' }, mb: { xs: 2, md: 3 } }}
            >
              Your photos.{' '}
              <Box component="br" sx={{ display: { xs: 'none', sm: 'inline' } }} />
              <em className="serif-em home-hero__em">Beautifully</em> together.
            </Typography>
            <Typography sx={{ color: tokens.textSecondary, fontSize: { xs: '1rem', md: '1.1875rem' }, maxWidth: 520, mx: 'auto', mb: { xs: 3, md: 4 } }}>
              Organize your photos into collections, make a few edits, and enjoy them as a slideshow.
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 1.5 }}>
              {primaryAction}
              <Button variant="outlined" size="large" href="#how-it-works" endIcon={<ArrowDownwardIcon />}>
                See how it works
              </Button>
            </Box>
          </div>
        </SectionContainer>

        <ul className="home-filmstrip" aria-label="Sample photos">
          {FILMSTRIP.map((photo) => (
            <li key={photo.src} className={`home-filmstrip__item${photo.main ? ' is-main' : ''}`}>
              <img
                src={`${IMG}/samples/${photo.src}`}
                alt={photo.alt}
                width={photo.w}
                height={photo.h}
                {...(photo.main ? { fetchPriority: 'high' } : {})}
              />
              {photo.main && (
                <span className="home-filmstrip__label" aria-hidden="true">
                  <span className="home-eyebrow__dot" />
                  Lake weekend
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* Walkthrough as a bento grid */}
      <Box component="section" id="how-it-works" aria-labelledby="how-title" sx={{ py: { xs: 7, md: 12 } }}>
        <SectionContainer>
          <div className="home-bento">
            <div className="home-bento__intro">
              <Reveal>
                <Typography id="how-title" variant="h2" component="h2" sx={{ fontSize: { xs: '2.25rem', md: '3rem' }, color: 'inherit', mb: 1.5 }}>
                  How Albumio <em className="serif-em">works</em>
                </Typography>
                <Typography sx={{ color: 'inherit', opacity: 0.85 }}>
                  Three steps from a folder of pictures to an evening of looking back.
                </Typography>
              </Reveal>
            </div>
            {STEPS.map((step, i) => (
              <div key={step.title} className={`home-bento__step home-bento__step--${i + 1}`}>
                <Reveal delay={i * 100} sx={{ height: '100%' }}>
                  <div className="home-bento__card">
                    <div className="home-bento__text">
                      <span className="home-bento__num" aria-hidden="true">No. {i + 1}</span>
                      <Typography variant="h3" component="h3" sx={{ fontSize: '1.25rem', mb: 0.75 }}>
                        <span className="visually-hidden">Step {i + 1}: </span>{step.title}
                      </Typography>
                      <Typography sx={{ color: tokens.textSecondary }}>{step.text}</Typography>
                    </div>
                    <div className="home-bento__shot">
                      <img src={step.image(scheme)} alt={step.alt} width={1200} height={900} loading="lazy" />
                    </div>
                  </div>
                </Reveal>
              </div>
            ))}
          </div>
        </SectionContainer>
      </Box>

      {/* Sample gallery */}
      <Box component="section" aria-labelledby="gallery-title" sx={{ py: { xs: 7, md: 12 } }}>
        <SectionContainer>
          <Reveal>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 2, mb: { xs: 3, md: 5 } }}>
              <Box sx={{ maxWidth: 620 }}>
                <Typography id="gallery-title" variant="h2" sx={{ fontSize: { xs: '2.25rem', md: '3rem' }, mb: 1.5 }}>
                  Made for <em className="serif-em">looking</em>, not managing
                </Typography>
                <Typography sx={{ color: tokens.textSecondary }}>
                  Photos fill the page and open large. When one needs a touch-up, draw on it, crop it, or adjust its color without leaving your library.
                </Typography>
              </Box>
              <p className="home-eyebrow">
                <span className="home-eyebrow__dot" aria-hidden="true" />
                Sample collection · Coast &amp; forest
              </p>
            </Box>
          </Reveal>
          <div className="home-gallery">
            {GALLERY.map((photo) => (
              <figure key={photo.src} className={`home-gallery__item ${photo.className || ''}`}>
                <img src={`${IMG}/samples/${photo.src}`} alt={photo.alt} width={photo.w} height={photo.h} loading="lazy" />
              </figure>
            ))}
          </div>
        </SectionContainer>
      </Box>

      {SHOW_EVENT_ALBUMS && (
        <Box component="section" aria-labelledby="events-title" sx={{ pb: { xs: 7, md: 12 } }}>
          <SectionContainer>
            <div className="home-split">
              <div className="home-split__lead">
                <Typography id="events-title" variant="h2" sx={{ fontSize: { xs: '2.25rem', md: '3rem' }, color: 'inherit', mb: 1.5 }}>
                  Every guest’s photos, in <em className="serif-em">one</em> album
                </Typography>
                <Typography sx={{ color: 'inherit', opacity: 0.8, mb: 3 }}>
                  For weddings, trips, reunions and parties: create a private event album and let everyone add what they captured.
                </Typography>
                {isLoggedIn ? (
                  <Button variant="contained" size="large" component={RouterLink} to="/events" sx={ctaButtonSx}>Create an event album</Button>
                ) : (
                  <Button variant="contained" size="large" onClick={() => onOpenAuth?.('register')} sx={ctaButtonSx}>Create an account to start</Button>
                )}
              </div>
              <ol className="home-split__points">
                {EVENT_POINTS.map((point, i) => (
                  <li key={point.title}>
                    <span className="home-split__num" aria-hidden="true">0{i + 1}</span>
                    <div>
                      <Typography variant="h3" sx={{ fontSize: '1.125rem', mb: 0.5, color: 'inherit' }}>{point.title}</Typography>
                      <Typography sx={{ color: 'inherit', opacity: 0.8 }}>{point.text}</Typography>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </SectionContainer>
        </Box>
      )}

      {/* Closing action */}
      <Box component="section" aria-labelledby="cta-title" sx={{ pb: { xs: 7, md: 12 } }}>
        <SectionContainer>
          <Box
            sx={{
              // A cloth book cover: grain over the band, a darker spine and a gilt rule
              background: `var(--paper-grain), linear-gradient(160deg, ${tokens.bandStart} 0%, ${tokens.bandEnd} 100%)`,
              color: tokens.viewerText,
              borderRadius: '6px 22px 22px 6px',
              boxShadow: `inset 18px 0 0 rgba(0, 0, 0, 0.18), inset 0 0 0 12px transparent, 0 18px 40px -20px rgba(var(--shadow-rgb), 0.5)`,
              outline: `1px solid color-mix(in srgb, ${tokens.sand} 55%, transparent)`,
              outlineOffset: '-14px',
              px: { xs: 3, md: 8 },
              py: { xs: 5, md: 8 },
              display: 'flex',
              flexDirection: { xs: 'column', md: 'row' },
              alignItems: { xs: 'flex-start', md: 'center' },
              justifyContent: 'space-between',
              gap: 3,
            }}
          >
            <Box>
              <Typography id="cta-title" variant="h2" sx={{ fontSize: { xs: '2.25rem', md: '3.25rem' }, mb: 1 }}>
                {isLoggedIn
                  ? <>Your library is <em className="serif-em">waiting</em>.</>
                  : <>Start your gallery <em className="serif-em">today</em>.</>}
              </Typography>
              <Typography sx={{ color: tokens.viewerTextSecondary }}>
                {isLoggedIn
                  ? 'Pick up where you left off with your collections and saved slideshows.'
                  : 'Create an account, add a few photos, and play them back tonight.'}
              </Typography>
            </Box>
            {isLoggedIn ? (
              <Button variant="contained" size="large" component={RouterLink} to="/album_display" sx={ctaButtonSx}>
                Open your library
              </Button>
            ) : (
              <Button variant="contained" size="large" onClick={() => onOpenAuth?.('register')} sx={ctaButtonSx}>
                Create your gallery
              </Button>
            )}
          </Box>
        </SectionContainer>
      </Box>

      {/* Footer */}
      <Box component="footer" sx={{ borderTop: `1px solid ${tokens.border}`, py: 4 }}>
        <SectionContainer sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <BrandMark size={24} />
          <Box component="nav" aria-label="Footer" sx={{ display: 'flex', flexWrap: 'wrap', gap: { xs: 2, sm: 3 } }}>
            <Link href="#how-it-works" color="text.secondary" underline="hover">How it works</Link>
            <Link component={RouterLink} to="/about" color="text.secondary" underline="hover">About</Link>
            <Link href="https://unsplash.com/license" color="text.secondary" underline="hover" target="_blank" rel="noopener noreferrer">
              Sample photos via Unsplash
            </Link>
          </Box>
        </SectionContainer>
      </Box>
    </div>
  );
}
