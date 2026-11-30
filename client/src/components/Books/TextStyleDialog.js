import { useState } from 'react';
import Popover from '@mui/material/Popover';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import ListSubheader from '@mui/material/ListSubheader';
import Slider from '@mui/material/Slider';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import FormatBoldIcon from '@mui/icons-material/FormatBold';
import FormatItalicIcon from '@mui/icons-material/FormatItalic';
import FormatAlignLeftIcon from '@mui/icons-material/FormatAlignLeft';
import FormatAlignCenterIcon from '@mui/icons-material/FormatAlignCenter';
import FormatAlignRightIcon from '@mui/icons-material/FormatAlignRight';
import { FONT_GROUPS, fontStack } from './pageLayout';
import { isLight } from './drawPage';
import { textEffectStyle } from './BookArt';
import { useResolvedScheme } from '../common/ColorModeToggle';

const EFFECTS = [
  { value: 'none', name: 'None' },
  { value: 'outline', name: 'Outline' },
  { value: 'shadow', name: 'Shadow' },
];

/**
 * A hairline outline for the text box only (never saved), so dark text stays
 * readable on the dark theme's popup and light text on the light one: solid
 * black or white, unblurred, 0.35px out in eight directions.
 */
const HAIRLINE = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
function contrastHalo(color, dark) {
  if (dark === isLight(color)) return null;
  const c = dark ? '#ffffff' : '#000000';
  return HAIRLINE.map(([x, y]) => `${(x * 0.35).toFixed(2)}px ${(y * 0.35).toFixed(2)}px 0 ${c}`).join(', ');
}

const TEXT_COLORS = [
  { value: '#1f1d16', name: 'Ink' },
  { value: '#3b2a20', name: 'Walnut' },
  { value: '#8a4b2d', name: 'Sienna' },
  { value: '#a65a28', name: 'Rust' },
  { value: '#5d6b4a', name: 'Olive' },
  { value: '#2f4858', name: 'Slate' },
  { value: '#7a2e3a', name: 'Wine' },
  { value: '#fbf6ee', name: 'Cream' },
];

/** How the text box shows the draft: its font, color and effect, plus the contrast halo. */
function fieldText(draft, dark) {
  const effect = textEffectStyle({ effectColor: '#000000', ...draft }, '1em');
  const halo = contrastHalo(draft.color, dark);
  return {
    fontFamily: fontStack(draft.font),
    fontWeight: draft.bold ? 700 : 400,
    fontStyle: draft.italic ? 'italic' : 'normal',
    color: draft.color,
    ...effect,
    textShadow: [effect.textShadow, halo].filter(Boolean).join(', ') || undefined,
  };
}

/**
 * The one small text editor used for cover titles and page notes: text,
 * font, size, color, outline or shadow, bold/italic and alignment. `anchor` is an element or
 * `{ top, left }` in viewport pixels. `onDone(text)` gets the full text object.
 */
export default function TextStyleDialog({
  open, anchor, value, onDone, onClose, onDelete, multiline = false, maxLength = 500, sizeRange = [12, 160], title = 'Text',
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  const [wasOpen, setWasOpen] = useState(open);
  const { resolved } = useResolvedScheme();

  // Start from `value` each time the popup opens, not on every parent render.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(value);
      setError('');
    }
  }

  if (!draft) return null;
  const set = (changes) => setDraft((d) => ({ ...d, ...changes }));
  const position = anchor && !(anchor instanceof Element) ? anchor : null;

  const done = (e) => {
    e.preventDefault();
    // The popup is portaled, but React still bubbles submit to a parent form (the cover dialog).
    e.stopPropagation();
    const text = draft.text.trim();
    if (!text) {
      setError('Type some text first.');
      return;
    }
    onDone({ ...draft, text, effect: draft.effect || 'none', effectColor: draft.effectColor || '#000000' });
  };

  return (
    <Popover
      open={open}
      onClose={onClose}
      anchorReference={position ? 'anchorPosition' : 'anchorEl'}
      anchorPosition={position || undefined}
      anchorEl={position ? undefined : anchor}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      slotProps={{ paper: { component: 'form', onSubmit: done, noValidate: true, 'aria-label': title, role: 'dialog', sx: { p: 2, width: 320, maxWidth: 'calc(100vw - 32px)' } } }}
    >
      <Stack spacing={2}>
        <Typography variant="subtitle2" component="h2">{title}</Typography>
        <TextField
          label="Text"
          value={draft.text}
          onChange={(e) => set({ text: e.target.value })}
          multiline={multiline}
          minRows={multiline ? 2 : undefined}
          autoFocus
          error={Boolean(error)}
          helperText={error || ' '}
          inputProps={{ maxLength }}
          InputProps={{ sx: { '& textarea, & input': fieldText(draft, resolved === 'dark') } }}
          // A plain Enter adds a line in notes; Ctrl/Cmd+Enter finishes.
          onKeyDown={(e) => { if (multiline && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) done(e); }}
        />
        <TextField select label="Font" value={draft.font} onChange={(e) => set({ font: e.target.value })} size="small" SelectProps={{ MenuProps: { slotProps: { paper: { sx: { maxHeight: 360 } } } } }}>
          {FONT_GROUPS.flatMap((g) => [
            <ListSubheader key={g.label}>{g.label}</ListSubheader>,
            ...g.fonts.map((f) => <MenuItem key={f} value={f} sx={{ fontFamily: fontStack(f) }}>{f}</MenuItem>),
          ])}
        </TextField>
        <Stack direction="row" spacing={2} alignItems="center">
          <Typography id="text-size-label" variant="body2" sx={{ minWidth: 32 }}>Size</Typography>
          <Slider
            aria-labelledby="text-size-label"
            min={sizeRange[0]}
            max={sizeRange[1]}
            value={draft.size}
            onChange={(e, v) => set({ size: v })}
            valueLabelDisplay="auto"
          />
        </Stack>
        <div>
          <Typography id="text-color-label" variant="body2" sx={{ mb: 1 }}>Color</Typography>
          <div className="book-swatches book-swatches--small" role="radiogroup" aria-labelledby="text-color-label">
            {TEXT_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={draft.color === c.value}
                aria-label={c.name}
                className="book-swatch"
                style={{ backgroundColor: c.value }}
                onClick={() => set({ color: c.value })}
              />
            ))}
            <input
              type="color"
              aria-label="Custom color"
              className="book-swatch book-swatch--custom"
              value={draft.color}
              onChange={(e) => set({ color: e.target.value })}
            />
          </div>
        </div>
        <div>
          <Typography id="text-effect-label" variant="body2" sx={{ mb: 1 }}>Outline or shadow</Typography>
          <Stack direction="row" spacing={1} alignItems="center">
            <ToggleButtonGroup
              size="small"
              exclusive
              value={draft.effect || 'none'}
              onChange={(e, v) => v && set({ effect: v })}
              aria-labelledby="text-effect-label"
              sx={{ flex: 1, '& .MuiToggleButton-root': { flex: 1, textTransform: 'none' } }}
            >
              {EFFECTS.map((f) => <ToggleButton key={f.value} value={f.value}>{f.name}</ToggleButton>)}
            </ToggleButtonGroup>
            {(draft.effect || 'none') !== 'none' && (
              <input
                type="color"
                aria-label={draft.effect === 'outline' ? 'Outline color' : 'Shadow color'}
                className="book-swatch book-swatch--custom book-swatch--effect"
                value={draft.effectColor || '#000000'}
                onChange={(e) => set({ effectColor: e.target.value })}
              />
            )}
          </Stack>
        </div>
        <Stack direction="row" spacing={1} justifyContent="space-between">
          <ToggleButtonGroup
            size="small"
            aria-label="Text style"
            value={[draft.bold && 'bold', draft.italic && 'italic'].filter(Boolean)}
            onChange={(e, v) => set({ bold: v.includes('bold'), italic: v.includes('italic') })}
          >
            <ToggleButton value="bold" aria-label="Bold"><FormatBoldIcon /></ToggleButton>
            <ToggleButton value="italic" aria-label="Italic"><FormatItalicIcon /></ToggleButton>
          </ToggleButtonGroup>
          <ToggleButtonGroup size="small" exclusive value={draft.align} onChange={(e, v) => v && set({ align: v })} aria-label="Alignment">
            <ToggleButton value="left" aria-label="Align left"><FormatAlignLeftIcon /></ToggleButton>
            <ToggleButton value="center" aria-label="Align center"><FormatAlignCenterIcon /></ToggleButton>
            <ToggleButton value="right" aria-label="Align right"><FormatAlignRightIcon /></ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          {onDelete && <Button color="error" onClick={onDelete} sx={{ mr: 'auto' }}>Delete</Button>}
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained">Done</Button>
        </Stack>
      </Stack>
    </Popover>
  );
}
