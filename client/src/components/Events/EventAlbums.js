import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import AddIcon from '@mui/icons-material/Add';
import PhotoLibraryOutlinedIcon from '@mui/icons-material/PhotoLibraryOutlined';
import { eventApi } from './eventApi';
import CreateEventDialog from './CreateEventDialog';
import { useVisibleRefresh, REFRESH_MS } from './useEventAlbum';
import { eventStatus, formatEventDate, plural } from './format';
import useImageStatus from '../common/useImageStatus';
import HostSignInPrompt from './HostSignInPrompt';
import Bookplate from '../common/Bookplate';
import PageHeader from '../common/PageHeader';
import { selectHostReady } from '../../store/store';
import './Events.css';

function EventCover({ event }) {
  const img = useImageStatus(event.cover?.url, { identity: event.cover?.photoId, bust: false });
  if (!event.cover || img.status === 'error') {
    return <span className="event-card__placeholder" aria-hidden="true"><PhotoLibraryOutlinedIcon /></span>;
  }
  return (
    <img
      key={img.key}
      ref={img.ref}
      src={img.src}
      alt=""
      onLoad={img.onLoad}
      onError={img.onError}
      className={img.status === 'loaded' ? 'is-loaded' : ''}
    />
  );
}

/** Host destination listing their event albums, next to "My library". */
export default function EventAlbums({ onOpenAuth }) {
  const navigate = useNavigate();
  const hostReady = useSelector(selectHostReady);
  const [events, setEvents] = useState(null);
  const [error, setError] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    if (!hostReady) return;
    try {
      setEvents(await eventApi.list());
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [hostReady]);

  useEffect(() => { load(); }, [load]);
  // Photo counts and covers change as guests upload.
  useVisibleRefresh(load, REFRESH_MS, hostReady);

  if (!hostReady || error?.status === 401) {
    return <div className="event-page"><HostSignInPrompt onOpenAuth={onOpenAuth} /></div>;
  }

  let body;
  if (error?.code === 'feature_disabled') {
    body = <Bookplate>Event albums aren’t available yet.</Bookplate>;
  } else if (error && !events) {
    body = (
      <Bookplate action={<Button variant="contained" onClick={load}>Retry</Button>}>
        <Alert severity="error" variant="outlined">{error.message}</Alert>
      </Bookplate>
    );
  } else if (!events) {
    body = <ul className="event-grid" aria-busy="true" aria-label="Loading event albums">{[0, 1, 2].map((i) => <li key={i} className="event-card is-placeholder" />)}</ul>;
  } else if (events.length === 0) {
    body = (
      <Bookplate
        title="Collect everyone’s photos in one place"
        action={(
          <Button variant="contained" size="large" startIcon={<AddIcon />} onClick={() => setCreateOpen(true)}>
            Create event album
          </Button>
        )}
      >
        Create an album for a wedding, trip, reunion or party. Share a private link or QR code, and guests add photos from their phones. No account needed.
      </Bookplate>
    );
  } else {
    body = (
      <ul className="event-grid" aria-label="Event albums">
        {events.map((event) => {
          const status = eventStatus(event);
          return (
            <li key={event.id} className="event-card">
              <RouterLink to={`/events/${event.id}`} className="event-card__link">
                <span className="event-card__cover"><EventCover event={event} /></span>
                <span className="event-card__body">
                  <span className="event-card__title">{event.title}</span>
                  <span className="event-card__meta">
                    {event.eventDate && <span className="date-stamp">{formatEventDate(event.eventDate)}</span>}
                    <span className="catalog-meta">{plural(event.photoCount, 'photo')}</span>
                  </span>
                  <span className={`event-chip is-${status.tone}`}>{status.label}</span>
                </span>
              </RouterLink>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="event-page">
      <PageHeader
        eyebrow="Reading room"
        title="Event albums"
        count={events?.length > 0 ? plural(events.length, 'album') : null}
        description="Shared albums guests can add to. They’re kept separate from your library."
        actions={events?.length > 0 && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreateOpen(true)}>Create event album</Button>
        )}
      />
      {error && events && <Alert severity="warning" sx={{ mb: 2 }}>{error.message}</Alert>}
      {body}
      <CreateEventDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(event) => navigate(`/events/${event.id}`, { state: { justCreated: true } })}
      />
    </div>
  );
}
