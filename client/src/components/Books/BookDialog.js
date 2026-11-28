import { useEffect, useRef, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import TextField from '@mui/material/TextField';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import FormatColorTextIcon from '@mui/icons-material/FormatColorText';
import { COVER_COLORS, titleColorFor } from './bookApi';
import { BookCover } from './BookArt';
import TextStyleDialog from './TextStyleDialog';

const NEW_TITLE = { text: '', font: 'Fraunces', size: 120, color: titleColorFor(COVER_COLORS[0].value), bold: false, italic: false, align: 'center' };

/**
 * Create a book, or change an existing book's title, title style and cover
 * color. `onSave({ title, coverColor })` may throw; its message is shown here.
 */
export default function BookDialog({ open, book, onClose, onSave }) {
  const [title, setTitle] = useState(NEW_TITLE);
  const [coverColor, setCoverColor] = useState(COVER_COLORS[0].value);
  const [styling, setStyling] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const styleButton = useRef(null);

  useEffect(() => {
    if (!open) return;
    setTitle(book?.title || NEW_TITLE);
    setCoverColor(book?.coverColor || COVER_COLORS[0].value);
    setError('');
  }, [open, book]);

  const pickCover = (next) => {
    // Keep a title color the user picked; follow the cover when it's the automatic one.
    if (title.color === titleColorFor(coverColor)) setTitle((t) => ({ ...t, color: titleColorFor(next) }));
    setCoverColor(next);
  };

  const submit = async (e) => {
    e.preventDefault();
    const text = title.text.trim();
    if (!text) {
      setError('Give the book a title.');
      return;
    }
    setPending(true);
    setError('');
    try {
      await onSave({ title: { ...title, text }, coverColor });
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? undefined : onClose}
      maxWidth="xs"
      fullWidth
      aria-labelledby="book-dialog-title"
      slotProps={{ paper: { component: 'form', onSubmit: submit, noValidate: true } }}
    >
      <DialogTitle id="book-dialog-title">{book ? 'Edit cover' : 'New book'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Stack direction="row" spacing={1} alignItems="flex-start">
            <TextField
              label="Title"
              value={title.text}
              onChange={(e) => setTitle((t) => ({ ...t, text: e.target.value }))}
              placeholder="Summer 2026"
              required
              autoFocus
              fullWidth
              inputProps={{ maxLength: 80 }}
            />
            <Button ref={styleButton} startIcon={<FormatColorTextIcon />} onClick={() => setStyling(true)} sx={{ flexShrink: 0, minHeight: 56 }}>
              Style
            </Button>
          </Stack>
          <div>
            <Typography id="cover-color-label" variant="body2" color="text.secondary" sx={{ mb: 1 }}>Cover color</Typography>
            <div className="book-swatches" role="radiogroup" aria-labelledby="cover-color-label">
              {COVER_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={coverColor === c.value}
                  aria-label={c.name}
                  className="book-swatch"
                  style={{ backgroundColor: c.value }}
                  onClick={() => pickCover(c.value)}
                />
              ))}
            </div>
          </div>
          <BookCover book={{ title: { ...title, text: title.text.trim() || 'Your title' }, coverColor }} className="book-cover--preview" />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={pending}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={pending} startIcon={pending ? <CircularProgress size={16} color="inherit" /> : null}>
          {book ? 'Save' : 'Create book'}
        </Button>
      </DialogActions>
      <TextStyleDialog
        open={styling}
        anchor={styleButton.current}
        value={{ ...title, text: title.text || 'Your title' }}
        title="Title style"
        maxLength={80}
        sizeRange={[40, 200]}
        onDone={(next) => { setTitle(next); setStyling(false); }}
        onClose={() => setStyling(false)}
      />
    </Dialog>
  );
}
