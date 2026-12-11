import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CloseIcon from '@mui/icons-material/Close';
import FavoriteIcon from '@mui/icons-material/Favorite';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import { bookApi, titleColorFor } from '../Books/bookApi';
import { useBooks } from '../Books/useBooks';
import { BookCover } from '../Books/BookArt';
import { insideOf } from '../Books/bookSpread';
import { loadBookFonts } from '../Books/pageLayout';
import HostSignInPrompt from '../Events/HostSignInPrompt';
import useLibraryImages from '../Album/useLibraryImages';
import { selectHostReady } from '../../store/store';
import { cityAt, groupByCity, searchPlaces } from './geo';
import MapBookView from './MapBookView';
import '../Books/Books.css';
import './BookMap.css';

// Below this zoom, books gather under their city; at or above it each sits at its own spot.
const CITY_ZOOM = 9;
// At or below this zoom (about a continent in view), a city shrinks to its count; its name stays in the tooltip.
const DOT_ZOOM = 5;
const START = { center: [48, 15], zoom: 4 };

const esc = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const bookIcon = (pin) => L.divIcon({
  className: '',
  iconSize: [46, 60],
  iconAnchor: [23, 60],
  html: `<div class="map-book${pin.mine ? ' is-mine' : ''}" style="background:${pin.coverColor};color:${titleColorFor(pin.coverColor)}">`
    + `<span class="map-book__title">${esc(pin.title.text)}</span>`
    + `<span class="map-book__tag">${pin.public ? `♥ ${pin.likeCount}` : 'private'}</span></div>`,
});

const cityIcon = (group, dot) => L.divIcon({
  className: 'map-city-wrap',
  iconSize: [100, 26],
  iconAnchor: [50, 13],
  html: dot ? `<div class="map-city is-dot"><b>${group.pins.length}</b></div>`
    : `<div class="map-city"><b>${group.pins.length}</b><span>${esc(group.name)}</span></div>`,
});

const pinLabel = (pin) => `${pin.title.text}${pin.public ? `, ${pin.likeCount} ${pin.likeCount === 1 ? 'like' : 'likes'}` : ', private'}`;

/**
 * /map shows photo books placed on a map: the host's own (public or private)
 * and everyone's public ones. /map/:bookId opens one to read.
 */
export default function BookMap({ onOpenAuth }) {
  const { bookId } = useParams();
  const hostReady = useSelector(selectHostReady);
  useEffect(() => { loadBookFonts(); }, []);
  if (!hostReady) return <div className="book-page-wrap"><HostSignInPrompt onOpenAuth={onOpenAuth} feature="the book map" /></div>;
  return bookId ? <MapBookView key={bookId} bookId={bookId} /> : <MapPage onOpenAuth={onOpenAuth} />;
}

function MapPage({ onOpenAuth }) {
  const navigate = useNavigate();
  const email = useSelector((state) => state.user.email);
  const { images } = useLibraryImages(email);
  const { books, load: loadBooks } = useBooks(true);
  const [pins, setPins] = useState(null);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [placing, setPlacing] = useState(null); // the host's book waiting for a spot
  const [draft, setDraft] = useState(null); // { book, lat, lng, label, public, placed }
  const [zoom, setZoom] = useState(START.zoom);
  const mapEl = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const placingRef = useRef(null);
  placingRef.current = placing;

  const loadPins = useCallback(() => bookApi.mapList().then((p) => { setPins(p); setError(null); }, setError), []);
  useEffect(() => { loadPins(); }, [loadPins]);

  useEffect(() => {
    const m = L.map(mapEl.current, { center: START.center, zoom: START.zoom, minZoom: 2, worldCopyJump: true });
    // shortcut: OpenStreetMap's own tiles are free for light use; move to a hosted tile plan if traffic grows.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      // The site sends no referrer, but OSM refuses tiles without one; the origin alone carries no secrets.
      referrerPolicy: 'strict-origin',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on('zoomend', () => setZoom(m.getZoom()));
    m.on('click', (e) => {
      const book = placingRef.current;
      if (book) setDraft({ book, lat: e.latlng.lat, lng: e.latlng.lng, label: '', public: book.place ? book.public : false });
    });
    map.current = m;
    return () => m.remove();
  }, []);

  // Draw city groups or single books for the current zoom.
  useEffect(() => {
    if (!layer.current || !pins) return;
    layer.current.clearLayers();
    if (zoom < CITY_ZOOM) {
      for (const group of groupByCity(pins)) {
        L.marker([group.lat, group.lng], { icon: cityIcon(group, zoom <= DOT_ZOOM), title: `${group.name}: ${group.pins.length} ${group.pins.length === 1 ? 'book' : 'books'}`, keyboard: true })
          .on('click', () => map.current.flyTo([group.lat, group.lng], CITY_ZOOM + 3))
          .addTo(layer.current);
      }
    } else {
      for (const pin of pins) {
        L.marker([pin.place.lat, pin.place.lng], { icon: bookIcon(pin), title: pinLabel(pin), keyboard: true, riseOnHover: true })
          .on('click', () => setSelectedId(pin.id))
          .addTo(layer.current);
      }
    }
  }, [pins, zoom]);

  const selected = pins?.find((p) => p.id === selectedId) || null;
  const placedById = useMemo(() => new Map((pins || []).filter((p) => p.mine).map((p) => [p.id, p])), [pins]);
  const photoUrls = useMemo(() => new Map(images.map((img) => [img.name, img.url])), [images]);

  const showPin = (pin) => {
    map.current.flyTo([pin.place.lat, pin.place.lng], Math.max(zoom, CITY_ZOOM + 5));
    setSelectedId(pin.id);
  };

  const startPlacing = (book) => {
    setSelectedId(null);
    setPlacing({ ...book, ...placedById.get(book.id) });
  };

  const editPlace = (pin) => setDraft({ book: pin, ...pin.place, public: pin.public, placed: true });

  /** Saves the place; a public book also carries its photos' URLs so others can see its pages. */
  const save = async ({ book, lat, lng, label, public: isPublic }, remove = false) => {
    const latest = await bookApi.get(book.id);
    let changes;
    if (remove) {
      changes = { place: null, public: false, photos: {} };
    } else {
      const sameSpot = book.place && book.place.lat === lat && book.place.lng === lng;
      const city = sameSpot ? book.place.city : await cityAt(lat, lng);
      const names = [...latest.pages, insideOf(latest)].flatMap((p) => p.items).filter((i) => i.type === 'photo').map((i) => i.photo);
      // shortcut: the URLs are a snapshot; photos added to a public book later appear after its place is saved again.
      const photos = isPublic ? Object.fromEntries(names.filter((n) => photoUrls.has(n)).map((n) => [n, photoUrls.get(n)])) : {};
      changes = { place: { lat, lng, label: label.trim(), city }, public: isPublic, photos };
    }
    await bookApi.update(book.id, { ...changes, version: latest.version });
    setDraft(null);
    setPlacing(null);
    if (!remove) setSelectedId(book.id);
    await Promise.all([loadPins(), loadBooks()]);
  };

  if (error?.status === 401) return <div className="book-page-wrap"><HostSignInPrompt onOpenAuth={onOpenAuth} feature="the book map" /></div>;

  return (
    <div className="book-page-wrap book-map-page">
      <aside className="book-map-side">
        <div className="page-header__plate"><Typography variant="h1" className="page-header__title">Book map</Typography></div>
        <Typography color="text.secondary" sx={{ mb: 2 }}>Pin your photo books where they happened. Public books show up for everyone, who can open and like them.</Typography>
        {error && <Alert severity="error" variant="outlined" action={<Button onClick={loadPins}>Retry</Button>}>{error.message}</Alert>}
        <Typography variant="overline" color="text.secondary">Your books</Typography>
        {!books ? <CircularProgress size={24} aria-label="Loading your books" /> : books.length === 0 ? (
          <Typography color="text.secondary">No books yet. <RouterLink to="/shelf">Make one on your shelf</RouterLink>.</Typography>
        ) : (
          <ul className="book-map-list">
            {books.map((book) => {
              const pin = placedById.get(book.id);
              return (
                <li key={book.id}>
                  <span className="book-map-list__swatch" style={{ background: book.coverColor }} aria-hidden />
                  <span className="book-map-list__text">
                    {pin ? <button type="button" className="book-map-list__title" onClick={() => showPin(pin)}>{book.title.text}</button>
                      : <span className="book-map-list__title">{book.title.text}</span>}
                    <Typography component="span" variant="body2" color="text.secondary">
                      {pin ? `${pin.place.city.name} · ${pin.public ? 'Public' : 'Private'}` : 'Not on the map'}
                    </Typography>
                  </span>
                  <Button size="small" onClick={() => startPlacing(book)}>{pin ? 'Move' : 'Place'}</Button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <div className="book-map-frame">
        <div ref={mapEl} className={`book-map${placing ? ' is-placing' : ''}`} role="region" aria-label="Map of photo books" />
        {!pins && !error && <CircularProgress className="book-map-spinner" aria-label="Loading the map" />}
        {placing && <PlacingBar book={placing} onPick={(p) => setDraft({ book: placing, ...p, public: placing.place ? placing.public : false })} onCancel={() => setPlacing(null)} />}
        {selected && !placing && (
          <PinCard
            pin={selected}
            onClose={() => setSelectedId(null)}
            onOpen={() => navigate(selected.mine ? `/shelf/${selected.id}` : `/map/${selected.id}`)}
            onEdit={() => editPlace(selected)}
            onLiked={(next) => setPins((prev) => prev.map((p) => (p.id === selected.id ? { ...p, ...next } : p)))}
          />
        )}
      </div>

      {draft && <PlaceDialog draft={draft} onClose={() => setDraft(null)} onSave={save} onMove={() => { setDraft(null); startPlacing(draft.book); }} />}
    </div>
  );
}

/** Shown while choosing a spot: click the map or search for a place. */
function PlacingBar({ book, onPick, onCancel }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const search = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setError(null);
    try {
      setResults(await searchPlaces(query.trim()));
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="book-map-placing" role="dialog" aria-label={`Place ${book.title.text}`}>
      <Typography sx={{ fontWeight: 600 }}>Where does “{book.title.text}” belong?</Typography>
      <Typography variant="body2" color="text.secondary">Click the map, or search for a place.</Typography>
      <form onSubmit={search} className="book-map-placing__row">
        <TextField size="small" fullWidth label="Search places" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        <Button type="submit" variant="contained">Search</Button>
        <Button onClick={onCancel}>Cancel</Button>
      </form>
      {error && <Alert severity="error" variant="outlined">{error}</Alert>}
      {results && (results.length === 0 ? <Typography variant="body2">No places found.</Typography> : (
        <ul className="book-map-results">
          {results.map((r) => (
            <li key={`${r.lat},${r.lng}`}>
              <button type="button" onClick={() => onPick({ lat: r.lat, lng: r.lng, label: r.label.split(',')[0] })}>{r.label}</button>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

function PlaceDialog({ draft, onClose, onSave, onMove }) {
  const [label, setLabel] = useState(draft.label || '');
  const [isPublic, setPublic] = useState(draft.public);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (remove) => {
    setBusy(true);
    setError(null);
    try {
      await onSave({ ...draft, label, public: isPublic }, remove);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>{draft.book.title.text} on the map</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        <TextField label="Place name (optional)" value={label} onChange={(e) => setLabel(e.target.value)} inputProps={{ maxLength: 120 }} />
        <FormControlLabel
          control={<Switch checked={isPublic} onChange={(e) => setPublic(e.target.checked)} />}
          label="Show to everyone"
        />
        <Typography variant="body2" color="text.secondary" sx={{ mt: -1.5 }}>
          {isPublic
            ? 'Anyone signed in to Albumio can see this book on the map, open it and like it.'
            : 'Only you can see this book on the map.'}
        </Typography>
        {error && <Alert severity="error" variant="outlined">{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        {draft.placed && <Button color="error" disabled={busy} onClick={() => run(true)}>Remove from map</Button>}
        {draft.placed && <Button disabled={busy} onClick={onMove}>Move</Button>}
        <span style={{ flex: 1 }} />
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={busy} onClick={() => run(false)}>{busy ? 'Saving…' : 'Save'}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** The chosen book: its cover, place and likes. */
function PinCard({ pin, onClose, onOpen, onEdit, onLiked }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const toggleLike = async () => {
    setBusy(true);
    setError(null);
    try {
      onLiked(await bookApi.like(pin.id, !pin.liked));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="book-map-card" role="dialog" aria-label={pin.title.text}>
      <IconButton aria-label="Close" onClick={onClose} className="book-map-card__close"><CloseIcon /></IconButton>
      <BookCover book={pin} className="book-map-card__cover" />
      <div className="book-map-card__body">
        <Typography sx={{ fontWeight: 600 }}>{pin.title.text}</Typography>
        <Typography variant="body2" color="text.secondary">
          {[pin.place.label, pin.place.city.name].filter(Boolean).join(', ')} · {pin.pageCount} {pin.pageCount === 1 ? 'page' : 'pages'}
        </Typography>
        <div className="book-map-card__actions">
          {pin.public && (pin.mine ? (
            <Typography variant="body2" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
              <FavoriteIcon fontSize="small" aria-hidden /> {pin.likeCount} {pin.likeCount === 1 ? 'like' : 'likes'}
            </Typography>
          ) : (
            <Button
              size="small"
              disabled={busy}
              onClick={toggleLike}
              aria-pressed={pin.liked}
              startIcon={pin.liked ? <FavoriteIcon /> : <FavoriteBorderIcon />}
            >
              {pin.likeCount} {pin.liked ? 'Liked' : 'Like'}
            </Button>
          ))}
          {!pin.public && <Typography variant="body2" color="text.secondary">Private</Typography>}
          <Button size="small" variant="contained" onClick={onOpen}>Open book</Button>
          {pin.mine && <Button size="small" onClick={onEdit}>Edit place</Button>}
        </div>
        {error && <Typography variant="body2" color="error">{error}</Typography>}
      </div>
    </div>
  );
}
