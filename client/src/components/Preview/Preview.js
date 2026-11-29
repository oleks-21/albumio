import { useEffect, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import Autocomplete from '@mui/material/Autocomplete';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import useMediaQuery from '@mui/material/useMediaQuery';
import { ThemeProvider } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import BrokenImageOutlinedIcon from '@mui/icons-material/BrokenImageOutlined';
import { viewerTheme, tokens, palettes } from '../../theme';
import useImageStatus from '../common/useImageStatus';
import './Preview.css';

const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

/** Inline status line under a field: pending / success / error. */
function FieldStatus({ state }) {
  if (!state || state.status === 'idle') return null;
  const color = state.status === 'error' ? '#F97066' : state.status === 'success' ? palettes.viewer.accent : tokens.viewerTextSecondary;
  return (
    <Typography variant="body2" role={state.status === 'error' ? 'alert' : 'status'} sx={{ color, mt: 0.75 }}>
      {state.status === 'pending' ? 'Saving…' : state.message}
    </Typography>
  );
}

/**
 * Photo viewer. Large uncropped image with previous/next over the current
 * visible list, plus a details panel for rename / collection / tags / edit.
 *
 * Event albums pass `renderDetails` for their own panel (attribution and only
 * the actions the viewer's capabilities allow), and `signed` URLs that
 * `onImageRetry` refreshes.
 */
export default function Preview({
  photos, index, onIndexChange, onClose, onRename, onCollectionSave, onTagsSave, onEdit,
  collections = [], allTags = [], existingNames = [], hasSavedSlideshows,
  renderDetails, detailsLabel = 'Details and editing', signed = false, onImageRetry,
}) {
  const photo = photos[index];
  const isWide = useMediaQuery(viewerTheme.breakpoints.up('md'));
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [name, setName] = useState(photo?.name || '');
  const [collection, setCollection] = useState(photo?.collection || '');
  const [nameState, setNameState] = useState({ status: 'idle' });
  const [collectionState, setCollectionState] = useState({ status: 'idle' });
  const [tags, setTags] = useState(photo?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [tagsState, setTagsState] = useState({ status: 'idle' });
  const img = useImageStatus(photo?.url, { identity: photo?.id, bust: !signed });

  // Reset the form when moving to another photo. Keyed on position only, so a
  // rename (which also refreshes the URL) keeps its success message.
  useEffect(() => {
    setName(photo?.name || '');
    setCollection(photo?.collection || '');
    setNameState({ status: 'idle' });
    setCollectionState({ status: 'idle' });
    setTags(photo?.tags || []);
    setTagInput('');
    setTagsState({ status: 'idle' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (!photo) return null;

  const count = photos.length;
  const go = (delta) => onIndexChange((index + delta + count) % count);

  const handleKeyDown = (e) => {
    if (count < 2 || isTyping(e.target)) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  };

  const trimmedName = name.trim();
  const nameTaken = trimmedName !== photo.name && existingNames.includes(trimmedName);
  const saveName = async (e) => {
    e.preventDefault();
    if (!trimmedName || trimmedName === photo.name || nameTaken) return;
    setNameState({ status: 'pending' });
    try {
      // Always send the current canonical name, never a stale one.
      await onRename(photo.name, trimmedName);
      setNameState({
        status: 'success',
        message: hasSavedSlideshows
          ? 'Name saved. Saved slideshows that included the old name need to be saved again to include this photo.'
          : 'Name saved.',
      });
    } catch (err) {
      setNameState({ status: 'error', message: err.message });
    }
  };

  const trimmedCollection = collection.trim();
  const saveCollection = async (e) => {
    e.preventDefault();
    if (!trimmedCollection || trimmedCollection === photo.collection) return;
    setCollectionState({ status: 'pending' });
    try {
      await onCollectionSave(photo.name, trimmedCollection);
      setCollectionState({ status: 'success', message: `Moved to “${trimmedCollection}”.` });
    } catch (err) {
      setCollectionState({ status: 'error', message: err.message });
    }
  };

  // A tag still being typed counts, so "Save tags" never drops it.
  const pendingTags = tagInput.trim() && !tags.includes(tagInput.trim()) ? [...tags, tagInput.trim()] : tags;
  const tagsChanged = pendingTags.join('\n') !== (photo.tags || []).join('\n');
  const saveTags = async (e) => {
    e.preventDefault();
    if (!tagsChanged) return;
    setTagsState({ status: 'pending' });
    try {
      await onTagsSave(photo.name, pendingTags);
      setTags(pendingTags);
      setTagInput('');
      setTagsState({ status: 'success', message: 'Tags saved.' });
    } catch (err) {
      setTagsState({ status: 'error', message: err.message });
    }
  };

  const title = photo.title ?? photo.name;
  const retryImage = () => {
    img.retry();
    onImageRetry?.(photo);
  };

  const details = renderDetails ? renderDetails(photo) : (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Button
        variant="contained"
        size="large"
        startIcon={<EditOutlinedIcon />}
        onClick={() => onEdit(photo)}
      >
        Edit photo
      </Button>

      <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 0.5, fontSize: '0.875rem', '& dt': { color: tokens.viewerTextSecondary }, '& dd': { m: 0 } }}>
        <dt>Added</dt>
        <dd>{formatDate(photo.createdAt)}</dd>
        <dt>Modified</dt>
        <dd>{formatDate(photo.updatedAt)}</dd>
      </Box>

      <Box component="form" onSubmit={saveName} noValidate>
        <TextField
          label="File name"
          value={name}
          onChange={(e) => { setName(e.target.value); setNameState({ status: 'idle' }); }}
          fullWidth
          error={nameTaken}
          helperText={nameTaken ? 'Another photo already uses this name.' : 'Keep the file extension, e.g. .jpg'}
          disabled={nameState.status === 'pending'}
        />
        <Button
          type="submit"
          variant="outlined"
          sx={{ mt: 1 }}
          disabled={!trimmedName || trimmedName === photo.name || nameTaken || nameState.status === 'pending'}
          startIcon={nameState.status === 'pending' ? <CircularProgress size={16} color="inherit" /> : null}
        >
          Save name
        </Button>
        <FieldStatus state={nameState} />
      </Box>

      <Box component="form" onSubmit={saveCollection} noValidate>
        <Autocomplete
          freeSolo
          options={collections}
          inputValue={collection}
          onInputChange={(_, value) => { setCollection(value); setCollectionState({ status: 'idle' }); }}
          disabled={collectionState.status === 'pending'}
          renderInput={(params) => <TextField {...params} label="Collection" />}
        />
        <Button
          type="submit"
          variant="outlined"
          sx={{ mt: 1 }}
          disabled={!trimmedCollection || trimmedCollection === photo.collection || collectionState.status === 'pending'}
          startIcon={collectionState.status === 'pending' ? <CircularProgress size={16} color="inherit" /> : null}
        >
          Save collection
        </Button>
        <FieldStatus state={collectionState} />
      </Box>

      {onTagsSave && (
        <Box component="form" onSubmit={saveTags} noValidate>
          <Autocomplete
            multiple
            freeSolo
            filterSelectedOptions
            options={allTags}
            value={tags}
            onChange={(_, value) => { setTags([...new Set(value.map((v) => v.trim()).filter(Boolean))]); setTagsState({ status: 'idle' }); }}
            inputValue={tagInput}
            onInputChange={(_, value, reason) => { if (reason !== 'reset') setTagInput(value); }}
            disabled={tagsState.status === 'pending'}
            renderInput={(params) => (
              <TextField {...params} label="Tags" helperText="Press Enter after each tag." />
            )}
          />
          <Button
            type="submit"
            variant="outlined"
            sx={{ mt: 1 }}
            disabled={!tagsChanged || tagsState.status === 'pending'}
            startIcon={tagsState.status === 'pending' ? <CircularProgress size={16} color="inherit" /> : null}
          >
            Save tags
          </Button>
          <FieldStatus state={tagsState} />
        </Box>
      )}
    </Box>
  );

  return (
    <ThemeProvider theme={viewerTheme}>
      <Dialog
        open
        fullScreen
        onClose={onClose}
        onKeyDown={handleKeyDown}
        disableRestoreFocus
        aria-labelledby="preview-title"
        slotProps={{ paper: { sx: { bgcolor: tokens.viewerBg, color: tokens.viewerText } } }}
      >
        <div className="preview">
          <header className="preview__bar">
            <Typography variant="body2" sx={{ color: tokens.viewerTextSecondary, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
              {index + 1} of {count}
            </Typography>
            <Typography id="preview-title" component="h2" variant="h6" noWrap title={title} sx={{ flex: 1, minWidth: 0 }}>
              {title}
            </Typography>
            <IconButton aria-label="Close viewer" onClick={onClose} sx={{ width: 44, height: 44 }}>
              <CloseIcon />
            </IconButton>
          </header>

          <div className="preview__body">
            <div className="preview__stage">
              {img.status !== 'error' && (
                <img
                  key={img.key}
                  ref={img.ref}
                  src={img.src}
                  alt={title}
                  onLoad={img.onLoad}
                  onError={img.onError}
                  className={img.status === 'loaded' ? 'is-loaded' : ''}
                />
              )}
              {img.status === 'loading' && (
                <CircularProgress className="preview__spinner" aria-label="Loading photo" />
              )}
              {img.status === 'error' && (
                <div className="preview__failed">
                  <BrokenImageOutlinedIcon sx={{ fontSize: 40 }} aria-hidden />
                  <Typography>This photo didn’t load.</Typography>
                  <Button variant="outlined" onClick={retryImage}>Retry</Button>
                </div>
              )}
              {count > 1 && (
                <>
                  <IconButton className="preview__nav preview__nav--prev" aria-label="Previous photo" onClick={() => go(-1)}>
                    <ChevronLeftIcon fontSize="large" />
                  </IconButton>
                  <IconButton className="preview__nav preview__nav--next" aria-label="Next photo" onClick={() => go(1)}>
                    <ChevronRightIcon fontSize="large" />
                  </IconButton>
                </>
              )}
            </div>

            <aside className="preview__details" aria-label="Photo details">
              {isWide ? (
                details
              ) : (
                <>
                  <Button
                    fullWidth
                    onClick={() => setDetailsOpen((v) => !v)}
                    aria-expanded={detailsOpen}
                    aria-controls="preview-details"
                    endIcon={<ExpandMoreIcon sx={{ transform: detailsOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />}
                    sx={{ justifyContent: 'space-between', color: tokens.viewerText, minHeight: 48 }}
                  >
                    {detailsLabel}
                  </Button>
                  <Collapse in={detailsOpen} id="preview-details">
                    <Box sx={{ pt: 2 }}>{details}</Box>
                  </Collapse>
                </>
              )}
            </aside>
          </div>
        </div>
      </Dialog>
    </ThemeProvider>
  );
}
