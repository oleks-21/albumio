import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Dialog from '@mui/material/Dialog';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import CloseIcon from '@mui/icons-material/Close';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import FlipToFrontIcon from '@mui/icons-material/FlipToFront';
import FlipToBackIcon from '@mui/icons-material/FlipToBack';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import KonvaPage from './KonvaPage';
import TextStyleDialog from './TextStyleDialog';
import PhotoPicker from './PhotoPicker';
import ConfirmDialog from '../common/ConfirmDialog';
import { MAX_ITEMS, PAGE_RATIO, clampItem, loadBookFonts, newItemId, placePhoto, restack } from './pageLayout';

const PAPERS = [
  { value: '#fbf6ee', name: 'Cream' },
  { value: '#ffffff', name: 'White' },
  { value: '#efe4d3', name: 'Sand' },
  { value: '#2a2520', name: 'Charcoal' },
];
const NEW_NOTE = { text: '', font: 'Caveat', size: 48, color: '#3b2a20', bold: false, italic: false, align: 'left' };
const STYLE_KEYS = ['text', 'font', 'size', 'color', 'bold', 'italic', 'align'];
const pick = (item) => Object.fromEntries(STYLE_KEYS.map((k) => [k, item[k]]));

/** Natural size of a library photo, so it's placed with its own shape (falls back after 4s). */
const naturalSize = (url) => new Promise((resolve) => {
  const img = new window.Image();
  const timer = setTimeout(() => resolve([0, 0]), 4000);
  img.onload = () => { clearTimeout(timer); resolve([img.naturalWidth, img.naturalHeight]); };
  img.onerror = () => { clearTimeout(timer); resolve([0, 0]); };
  img.src = url;
});

const itemLabel = (item) => (item.type === 'photo' ? `Photo: ${item.photo}` : `Note: ${item.text.split('\n')[0].slice(0, 40)}`);

/**
 * Full-screen editor for one page: add library photos and notes, then move,
 * scale and rotate them. Nothing is saved until Save; `onSave` may throw, and
 * the editor stays open with the error.
 */
export default function PageEditor({ page, pageNumber, images, photos, onSave, onClose }) {
  const [items, setItems] = useState(page.items);
  const [background, setBackground] = useState(page.background);
  const [selectedId, setSelectedId] = useState(null);
  const [textEdit, setTextEdit] = useState(null); // { id | null, anchor, value, at }
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fontsReady, setFontsReady] = useState(false);
  const [width, setWidth] = useState(0);
  const stageBox = useRef(null);
  const addTextButton = useRef(null);

  const dirty = useMemo(
    () => background !== page.background || JSON.stringify(items) !== JSON.stringify(page.items),
    [background, items, page],
  );
  const selected = items.find((i) => i.id === selectedId) || null;
  const full = items.length >= MAX_ITEMS;

  useEffect(() => {
    let live = true;
    loadBookFonts().then(() => live && setFontsReady(true));
    return () => { live = false; };
  }, []);

  // Fit the page to the space left under the toolbars.
  useLayoutEffect(() => {
    const box = stageBox.current;
    if (!box) return undefined;
    const fit = () => setWidth(Math.max(200, Math.floor(Math.min(box.clientWidth || 400, (box.clientHeight || 566) / PAGE_RATIO))));
    fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [fontsReady]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (id, changes) => setItems((prev) => prev.map((i) => (i.id === id ? clampItem({ ...i, ...changes }) : i)));
  const remove = (id) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelectedId(null);
  };

  const addPhoto = async (photo) => {
    setPickerOpen(false);
    const [w, h] = await naturalSize(photo.url);
    const item = { id: newItemId(), type: 'photo', photo: photo.name, ...placePhoto(w, h) };
    setItems((prev) => (prev.length >= MAX_ITEMS ? prev : [...prev, item]));
    setSelectedId(item.id);
  };

  const openNewNote = (anchor, at = { x: 0.1, y: 0.45 }) => setTextEdit({ id: null, anchor, value: NEW_NOTE, at });
  const openNoteEditor = (id, anchor) => {
    const item = items.find((i) => i.id === id);
    if (item?.type === 'text') setTextEdit({ id, anchor: anchor || stageBox.current, value: pick(item) });
  };
  const finishNote = (value) => {
    if (textEdit.id) {
      change(textEdit.id, value);
    } else {
      const { x, y } = textEdit.at;
      const item = clampItem({ id: newItemId(), type: 'text', ...value, x, y, w: Math.max(0.2, Math.min(0.8, 1 - x)), rotation: 0 });
      setItems((prev) => [...prev, item]);
      setSelectedId(item.id);
    }
    setTextEdit(null);
  };

  const requestClose = () => (dirty ? setConfirmDiscard(true) : onClose());

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave({ background, items: items.map(clampItem) });
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  const onKeyDown = (e) => {
    // Key events from the popovers bubble here through React portals; leave them alone.
    if (!selected || textEdit || pickerOpen || confirmDiscard || e.target.closest('input, textarea')) return;
    const step = e.shiftKey ? 0.05 : 0.01;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      change(selected.id, { x: selected.x + moves[e.key][0], y: selected.y + moves[e.key][1] });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(selected.id);
    }
  };

  return (
    <Dialog
      fullScreen
      open
      onClose={(e, reason) => {
        // Escape first lets go of the selection, then asks to leave.
        if (reason === 'escapeKeyDown' && selectedId) setSelectedId(null);
        else requestClose();
      }}
      aria-labelledby="page-editor-title"
      onKeyDown={onKeyDown}
    >
      <div className="page-editor">
        <div className="page-editor__bar">
          <Tooltip title="Close"><IconButton aria-label="Close editor" onClick={requestClose}><CloseIcon /></IconButton></Tooltip>
          <Typography id="page-editor-title" variant="h6" component="h1" sx={{ flex: 1 }}>Edit page {pageNumber}</Typography>
          <Button variant="contained" onClick={save} disabled={saving || !dirty} startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}>
            Save
          </Button>
        </div>

        <div className="page-editor__tools" role="toolbar" aria-label="Page tools">
          <Button startIcon={<AddPhotoAlternateOutlinedIcon />} onClick={() => setPickerOpen(true)} disabled={full}>Add photo</Button>
          <Button ref={addTextButton} startIcon={<TextFieldsIcon />} onClick={() => openNewNote(addTextButton.current)} disabled={full}>Add text</Button>
          <div className="book-swatches book-swatches--small" role="radiogroup" aria-label="Paper color">
            {PAPERS.map((p) => (
              <button
                key={p.value}
                type="button"
                role="radio"
                aria-checked={background === p.value}
                aria-label={p.name}
                className="book-swatch"
                style={{ backgroundColor: p.value }}
                onClick={() => setBackground(p.value)}
              />
            ))}
          </div>
          {selected && (
            <span className="page-editor__selection">
              {selected.type === 'text' && (
                <Button startIcon={<EditOutlinedIcon />} onClick={(e) => openNoteEditor(selected.id, e.currentTarget)}>Edit text</Button>
              )}
              <Tooltip title="Bring forward">
                <span><IconButton aria-label="Bring forward" onClick={() => setItems((p) => restack(p, selected.id, 1))} disabled={items.at(-1)?.id === selected.id}><FlipToFrontIcon /></IconButton></span>
              </Tooltip>
              <Tooltip title="Send back">
                <span><IconButton aria-label="Send back" onClick={() => setItems((p) => restack(p, selected.id, -1))} disabled={items[0]?.id === selected.id}><FlipToBackIcon /></IconButton></span>
              </Tooltip>
              <Tooltip title="Remove from page">
                <IconButton aria-label="Remove from page" color="error" onClick={() => remove(selected.id)}><DeleteOutlineIcon /></IconButton>
              </Tooltip>
            </span>
          )}
        </div>

        {error && <Alert severity="error" sx={{ mx: 2 }} onClose={() => setError('')}>{error}</Alert>}
        {full && <Alert severity="info" sx={{ mx: 2 }}>This page is full ({MAX_ITEMS} photos and notes).</Alert>}

        <div className="page-editor__body">
          <div className="page-editor__stage" ref={stageBox}>
            {fontsReady && width > 0 ? (
              <div className="page-editor__paper" style={{ width }}>
                <KonvaPage
                  page={{ background, items }}
                  width={width}
                  photos={photos}
                  editable
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onChange={change}
                  onEditText={(id) => openNoteEditor(id)}
                  onPageDoubleTap={({ x, y, top, left }) => !full && openNewNote({ top, left }, { x, y })}
                />
              </div>
            ) : (
              <CircularProgress aria-label="Loading editor" />
            )}
          </div>
          <aside className="page-editor__items">
            <Typography id="page-items-label" variant="subtitle2" component="h2">On this page</Typography>
            {items.length === 0 ? (
              <Typography variant="body2" color="text.secondary">Add a photo or some text. Double-tap the page to write right where you tap.</Typography>
            ) : (
              <ul aria-labelledby="page-items-label">
                {[...items].reverse().map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="page-editor__item"
                      aria-pressed={item.id === selectedId}
                      onClick={() => setSelectedId(item.id === selectedId ? null : item.id)}
                      onDoubleClick={(e) => openNoteEditor(item.id, e.currentTarget)}
                    >
                      {itemLabel(item)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Typography variant="caption" color="text.secondary">
              Drag to move. Use the handles to resize and rotate. Arrow keys nudge the selected item; Delete removes it.
            </Typography>
          </aside>
        </div>
      </div>

      <TextStyleDialog
        open={Boolean(textEdit)}
        anchor={textEdit?.anchor}
        value={textEdit?.value}
        title={textEdit?.id ? 'Edit text' : 'Add text'}
        multiline
        sizeRange={[12, 160]}
        onDone={finishNote}
        onClose={() => setTextEdit(null)}
        onDelete={textEdit?.id ? () => { remove(textEdit.id); setTextEdit(null); } : undefined}
      />
      <PhotoPicker open={pickerOpen} images={images} onPick={addPhoto} onClose={() => setPickerOpen(false)} />
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard your changes?"
        confirmLabel="Discard"
        onConfirm={onClose}
        onClose={() => setConfirmDiscard(false)}
      >
        Your changes to this page haven’t been saved.
      </ConfirmDialog>
    </Dialog>
  );
}
