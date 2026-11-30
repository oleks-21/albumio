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
import FormControlLabel from '@mui/material/FormControlLabel';
import Switch from '@mui/material/Switch';
import MenuItem from '@mui/material/MenuItem';
import { COVER_COLORS, titleColorFor } from './bookApi';
import { BookCover } from './BookArt';
import TextStyleDialog from './TextStyleDialog';

const DEFAULT_NUMBERING = { enabled: false, position: 'bottom-center', format: 'number' };
const POSITIONS = [
  { value: 'bottom-center', label: 'Bottom, centered' },
  { value: 'bottom-outside', label: 'Bottom, outer corner' },
  { value: 'top-outside', label: 'Top, outer corner' },
];
const FORMATS = [
  { value: 'number', label: '3' },
  { value: 'page', label: 'Page 3' },
  { value: 'dashes', label: '— 3 —' },
];

const NEW_TITLE = {
  text: '', font: 'Fraunces', size: 120, color: titleColorFor(COVER_COLORS[0].value), bold: false, italic: false, align: 'center',
  effect: 'none', effectColor: '#000000', x: 0.5, y: 0.5,
};
const round = (v) => Math.round(v * 1000) / 1000;
// Positions near the middle snap to it, so a centered title is easy to get back.
const snapMiddle = (v) => (Math.abs(v - 0.5) < 0.03 ? 0.5 : v);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * Create a book, or change an existing book's title, title style, cover
 * color and page numbers. `onSave({ title, coverColor, numbering })` may
 * throw; its message is shown here.
 */
export default function BookDialog({ open, book, onClose, onSave }) {
  const [title, setTitle] = useState(NEW_TITLE);
  const [coverColor, setCoverColor] = useState(COVER_COLORS[0].value);
  const [numbering, setNumbering] = useState(DEFAULT_NUMBERING);
  const [styling, setStyling] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const styleButton = useRef(null);
  const dragging = useRef(false);

  // Dragging snaps near the middle; keyboard nudges move exactly.
  const moveTitle = (x, y, snap = false) => {
    const at = (v) => round(snap ? snapMiddle(clamp01(v)) : clamp01(v));
    setTitle((t) => ({ ...t, x: at(x), y: at(y) }));
  };
  const dragTo = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width) moveTitle((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height, true);
  };
  const nudgeTitle = (e) => {
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!moves[e.key]) return;
    e.preventDefault();
    const step = e.shiftKey ? 0.1 : 0.02;
    moveTitle((title.x ?? 0.5) + moves[e.key][0] * step, (title.y ?? 0.5) + moves[e.key][1] * step);
  };

  useEffect(() => {
    if (!open) return;
    setTitle(book?.title ? { ...NEW_TITLE, ...book.title } : NEW_TITLE);
    setCoverColor(book?.coverColor || COVER_COLORS[0].value);
    setNumbering(book?.numbering || DEFAULT_NUMBERING);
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
      await onSave({ title: { ...title, text }, coverColor, numbering });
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
      <DialogTitle id="book-dialog-title">{book ? 'Edit book' : 'New book'}</DialogTitle>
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
          <div>
            <div
              className="book-cover-drag"
              role="group"
              tabIndex={0}
              aria-label="Move the title on the cover: drag it, or use the arrow keys."
              onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); dragTo(e); }}
              onPointerMove={(e) => dragging.current && dragTo(e)}
              onPointerUp={() => { dragging.current = false; }}
              onPointerCancel={() => { dragging.current = false; }}
              onKeyDown={nudgeTitle}
            >
              <BookCover book={{ title: { ...title, text: title.text.trim() || 'Your title' }, coverColor, coverStrokes: book?.coverStrokes }} className="book-cover--preview" />
            </div>
            <Stack direction="row" justifyContent="center" alignItems="center" spacing={1} sx={{ mt: 1 }}>
              <Typography variant="caption" color="text.secondary">Drag the title to place it.</Typography>
              <Button size="small" onClick={() => moveTitle(0.5, 0.5)} disabled={title.x === 0.5 && title.y === 0.5}>Center title</Button>
            </Stack>
          </div>
          <div>
            <FormControlLabel
              control={<Switch checked={numbering.enabled} onChange={(e) => setNumbering((n) => ({ ...n, enabled: e.target.checked }))} />}
              label="Page numbers"
            />
            {numbering.enabled && (
              <Stack direction="row" spacing={1.5} sx={{ mt: 1.5 }}>
                <TextField select size="small" label="Position" value={numbering.position} onChange={(e) => setNumbering((n) => ({ ...n, position: e.target.value }))} sx={{ flex: 3 }}>
                  {POSITIONS.map((p) => <MenuItem key={p.value} value={p.value}>{p.label}</MenuItem>)}
                </TextField>
                <TextField select size="small" label="Style" value={numbering.format} onChange={(e) => setNumbering((n) => ({ ...n, format: e.target.value }))} sx={{ flex: 2 }}>
                  {FORMATS.map((f) => <MenuItem key={f.value} value={f.value}>{f.label}</MenuItem>)}
                </TextField>
              </Stack>
            )}
          </div>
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
