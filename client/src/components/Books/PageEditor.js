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
import BrushOutlinedIcon from '@mui/icons-material/BrushOutlined';
import UndoIcon from '@mui/icons-material/Undo';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import FilterCenterFocusIcon from '@mui/icons-material/FilterCenterFocus';
import GestureIcon from '@mui/icons-material/Gesture';
import HorizontalRuleIcon from '@mui/icons-material/HorizontalRule';
import CallMadeIcon from '@mui/icons-material/CallMade';
import CropSquareIcon from '@mui/icons-material/CropSquare';
import CircleOutlinedIcon from '@mui/icons-material/CircleOutlined';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import Divider from '@mui/material/Divider';
import { BrushControls, Guides, GuidesToggle, GUIDES, toolLabelSx, wrapGroupSx } from '../common/drawingTools';
import KonvaPage from './KonvaPage';
import TextStyleDialog from './TextStyleDialog';
import PhotoPicker from './PhotoPicker';
import ConfirmDialog from '../common/ConfirmDialog';
import { MAX_ITEMS, MAX_STROKES, PAGE_RATIO, clampItem, duplicateItem, loadBookFonts, newItemId, placePhoto, restack } from './pageLayout';

const PAPERS = [
  { value: '#fbf6ee', name: 'Cream' },
  { value: '#ffffff', name: 'White' },
  { value: '#efe4d3', name: 'Sand' },
  { value: '#e3ecdf', name: 'Sage' },
  { value: '#e4ebf2', name: 'Mist' },
  { value: '#f4dfd8', name: 'Blush' },
  { value: '#2a2520', name: 'Charcoal' },
];
const PATTERNS = [
  { value: 'none', name: 'Plain' },
  { value: 'ruled', name: 'Lines' },
  { value: 'columns', name: 'Columns' },
  { value: 'grid', name: 'Squares' },
  { value: 'dots', name: 'Dots' },
];
const FRAMES = [
  { value: 'none', name: 'None' },
  { value: 'shadow', name: 'Shadow' },
  { value: 'polaroid', name: 'Polaroid' },
  { value: 'tape', name: 'Tape' },
  { value: 'frame', name: 'Frame' },
];
const TOOLS = [
  { value: 'free', name: 'Brush', Icon: GestureIcon },
  { value: 'line', name: 'Line', Icon: HorizontalRuleIcon },
  { value: 'arrow', name: 'Arrow', Icon: CallMadeIcon },
  { value: 'rect', name: 'Rectangle', Icon: CropSquareIcon },
  { value: 'ellipse', name: 'Ellipse', Icon: CircleOutlinedIcon },
];
const NEW_NOTE = { text: '', font: 'Caveat', size: 48, color: '#3b2a20', bold: false, italic: false, align: 'left', effect: 'none', effectColor: '#000000' };
const STYLE_KEYS = ['text', 'font', 'size', 'color', 'bold', 'italic', 'align', 'effect', 'effectColor'];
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
 * Full-screen editor for one page (or the inside cover): add library photos
 * and notes, then move, scale and rotate them; draw and add shapes; style
 * the paper. `title` names it ("Edit page 3"); `numbering` (null for an
 * unnumbered side) and `index` place its page number. Nothing is saved
 * until Save; `onSave` may throw, and the editor stays open with the error.
 */
export default function PageEditor({ page, title, numbering, index = 0, images, photos, onSave, onClose }) {
  const [items, setItems] = useState(page.items);
  const [background, setBackground] = useState(page.background);
  const [pattern, setPattern] = useState(page.pattern || 'none');
  const [strokes, setStrokes] = useState(page.strokes || []);
  const [drawMode, setDrawMode] = useState(false);
  const [brushColor, setBrushColor] = useState('#3b2a20');
  const [eraser, setEraser] = useState(false);
  const [brushSize, setBrushSize] = useState(6);
  const [brushOpacity, setBrushOpacity] = useState(100);
  const [strokeType, setStrokeType] = useState('round');
  const [tool, setTool] = useState('free');
  const [guides, setGuides] = useState('off');
  const [snap, setSnap] = useState(true);
  const [tab, setTab] = useState('page'); // side panel: 'page' | 'draw' | 'items'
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
    () => background !== page.background
      || pattern !== (page.pattern || 'none')
      || JSON.stringify(items) !== JSON.stringify(page.items)
      || JSON.stringify(strokes) !== JSON.stringify(page.strokes || []),
    [background, pattern, items, strokes, page],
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

  // The Draw tab and draw mode go together; picking an item shows its options.
  const showTab = (next) => {
    setTab(next);
    setDrawMode(next === 'draw');
    if (next === 'draw') setSelectedId(null);
  };
  const select = (id) => {
    setSelectedId(id);
    if (id) setTab('items');
  };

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
    select(item.id);
  };
  const duplicate = (item) => {
    if (full) return;
    const copy = duplicateItem(item);
    setItems((prev) => [...prev, copy]);
    select(copy.id);
  };
  // Center on the page by the item's unrotated box (x/y is its top-left corner).
  const center = (item) => {
    const h = item.type === 'photo' ? item.h : 0;
    change(item.id, { x: (1 - item.w) / 2, ...(item.type === 'photo' && { y: (1 - h) / 2 }) });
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
      select(item.id);
    }
    setTextEdit(null);
  };

  const requestClose = () => (dirty ? setConfirmDiscard(true) : onClose());

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave({ background, pattern, items: items.map(clampItem), strokes });
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  const onKeyDown = (e) => {
    // Key events from the popovers bubble here through React portals; leave them alone.
    if (!selected || drawMode || textEdit || pickerOpen || confirmDiscard || e.target.closest('input, textarea')) return;
    const step = e.shiftKey ? 0.05 : 0.01;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      change(selected.id, { x: selected.x + moves[e.key][0], y: selected.y + moves[e.key][1] });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(selected.id);
    } else if (e.key === 'd' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      duplicate(selected);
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
          <Typography id="page-editor-title" variant="h6" component="h1" sx={{ flex: 1, minWidth: 0 }} noWrap>{title}</Typography>
          <Button variant="contained" onClick={save} disabled={saving || !dirty} startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}>
            Save
          </Button>
        </div>

        <div className="page-editor__tools" role="toolbar" aria-label="Page tools">
          <Button startIcon={<AddPhotoAlternateOutlinedIcon />} onClick={() => setPickerOpen(true)} disabled={full}>Add photo</Button>
          <Button ref={addTextButton} startIcon={<TextFieldsIcon />} onClick={() => openNewNote(addTextButton.current)} disabled={full}>Add text</Button>
          <Button
            startIcon={<BrushOutlinedIcon />}
            variant={drawMode ? 'contained' : 'text'}
            aria-pressed={drawMode}
            onClick={() => showTab(drawMode ? 'page' : 'draw')}
          >
            Draw
          </Button>
          {selected && !drawMode && (
            <>
              <Divider orientation="vertical" flexItem />
              <span className="page-editor__selection" role="group" aria-label="Selected item">
                {selected.type === 'text' && (
                  <Button startIcon={<EditOutlinedIcon />} onClick={(e) => openNoteEditor(selected.id, e.currentTarget)}>Edit text</Button>
                )}
                <Tooltip title="Duplicate (Ctrl+D)">
                  <span><IconButton aria-label="Duplicate" onClick={() => duplicate(selected)} disabled={full}><ContentCopyIcon /></IconButton></span>
                </Tooltip>
                <Tooltip title="Center on the page">
                  <IconButton aria-label="Center on the page" onClick={() => center(selected)}><FilterCenterFocusIcon /></IconButton>
                </Tooltip>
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
            </>
          )}
        </div>

        {error && <Alert severity="error" sx={{ mx: 2 }} onClose={() => setError('')}>{error}</Alert>}
        {full && <Alert severity="info" sx={{ mx: 2 }}>This page is full ({MAX_ITEMS} photos and notes).</Alert>}

        <div className="page-editor__body">
          <div className="page-editor__stage" ref={stageBox}>
            {fontsReady && width > 0 ? (
              <div className="page-editor__paper" style={{ width }}>
                <KonvaPage
                  page={{ background, pattern, items, strokes }}
                  width={width}
                  photos={photos}
                  numbering={numbering}
                  index={index}
                  editable
                  drawMode={drawMode}
                  brush={{ type: eraser ? 'eraser' : strokeType, color: brushColor, size: brushSize, opacity: brushOpacity / 100, shape: tool === 'free' ? null : tool }}
                  snap={snap ? { lines: GUIDES[guides], grid: pattern === 'grid' } : null}
                  onStroke={(stroke) => setStrokes((prev) => (prev.length >= MAX_STROKES ? prev : [...prev, stroke]))}
                  selectedId={selectedId}
                  onSelect={select}
                  onChange={change}
                  onEditText={(id) => openNoteEditor(id)}
                  onPageDoubleTap={({ x, y, top, left }) => !full && openNewNote({ top, left }, { x, y })}
                />
                <Guides lines={GUIDES[guides]} />
              </div>
            ) : (
              <CircularProgress aria-label="Loading editor" />
            )}
          </div>
          <aside className="page-editor__panel" aria-label="Page settings">
            <Tabs value={tab} onChange={(e, v) => showTab(v)} variant="fullWidth" aria-label="Settings">
              <Tab value="page" label="Page" id="tab-page" aria-controls="panel-page" />
              <Tab value="draw" label="Draw" id="tab-draw" aria-controls="panel-draw" />
              <Tab value="items" label={`Layers (${items.length})`} id="tab-items" aria-controls="panel-items" />
            </Tabs>

            {tab === 'page' && (
              <div className="page-editor__section" role="tabpanel" id="panel-page" aria-labelledby="tab-page">
                <div>
                  <Typography id="paper-label" component="span" sx={toolLabelSx}>Paper</Typography>
                  <div className="book-swatches book-swatches--small" role="radiogroup" aria-labelledby="paper-label">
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
                    <input
                      type="color"
                      aria-label="Custom paper color"
                      className="book-swatch book-swatch--custom"
                      value={background}
                      onChange={(e) => setBackground(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <Typography id="pattern-label" component="span" sx={toolLabelSx}>Pattern</Typography>
                  <ToggleButtonGroup size="small" exclusive value={pattern} onChange={(e, v) => v && setPattern(v)} aria-labelledby="pattern-label" sx={wrapGroupSx(80)}>
                    {PATTERNS.map((p) => <ToggleButton key={p.value} value={p.value}>{p.name}</ToggleButton>)}
                  </ToggleButtonGroup>
                </div>
                <Divider />
                <GuidesToggle value={guides} onChange={setGuides} />
                <FormControlLabel
                  control={<Switch checked={snap} onChange={(e) => setSnap(e.target.checked)} />}
                  label="Snap to guides and items"
                  sx={{ m: 0, justifyContent: 'space-between' }}
                  labelPlacement="start"
                />
                <Typography variant="caption" color="text.secondary">
                  Dragged items line up with the page edges and center, the guides, squared paper and each other.
                </Typography>
              </div>
            )}

            {tab === 'draw' && (
              <div className="page-editor__section" role="tabpanel" id="panel-draw" aria-labelledby="tab-draw">
                <div>
                  <Typography id="tool-label" component="span" sx={toolLabelSx}>Tool</Typography>
                  <ToggleButtonGroup size="small" exclusive value={tool} onChange={(e, v) => v && setTool(v)} aria-labelledby="tool-label" sx={wrapGroupSx(96)}>
                    {TOOLS.map(({ value, name, Icon }) => <ToggleButton key={value} value={value}><Icon fontSize="small" />{name}</ToggleButton>)}
                  </ToggleButtonGroup>
                </div>
                <BrushControls
                  color={brushColor}
                  onColor={setBrushColor}
                  eraser={eraser}
                  onEraser={setEraser}
                  size={brushSize}
                  onSize={setBrushSize}
                  sizeRange={[1, 60]}
                  sizeLabel={(n) => `${n}`}
                  opacity={brushOpacity}
                  onOpacity={setBrushOpacity}
                  strokeType={strokeType}
                  onStrokeType={setStrokeType}
                />
                <div className="page-editor__draw-actions">
                  <Button startIcon={<UndoIcon />} onClick={() => setStrokes((prev) => prev.slice(0, -1))} disabled={!strokes.length}>Undo stroke</Button>
                  <Button color="error" onClick={() => setStrokes([])} disabled={!strokes.length}>Clear drawing</Button>
                </div>
                {strokes.length >= MAX_STROKES && <Alert severity="info">This page has the most strokes it can hold ({MAX_STROKES}).</Alert>}
              </div>
            )}

            {tab === 'items' && (
              <div className="page-editor__section" role="tabpanel" id="panel-items" aria-labelledby="tab-items">
                {selected?.type === 'photo' && (
                  <div role="group" aria-label="Photo border">
                    <Typography id="frame-label" component="span" sx={toolLabelSx}>Border</Typography>
                    <ToggleButtonGroup
                      size="small"
                      exclusive
                      value={selected.frame || 'none'}
                      onChange={(e, v) => v && change(selected.id, { frame: v })}
                      aria-labelledby="frame-label"
                      sx={wrapGroupSx(80)}
                    >
                      {FRAMES.map((f) => <ToggleButton key={f.value} value={f.value}>{f.name}</ToggleButton>)}
                    </ToggleButtonGroup>
                  </div>
                )}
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
                          onClick={() => select(item.id === selectedId ? null : item.id)}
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
              </div>
            )}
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
