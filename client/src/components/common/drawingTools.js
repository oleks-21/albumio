import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Slider from '@mui/material/Slider';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import AutoFixOffIcon from '@mui/icons-material/AutoFixOff';
import { tokens } from '../../theme';
import { STROKE_TYPES } from './strokeTypes';
import './drawingTools.css';

/*
 * Drawing tools shared by the photo editor and the photo book page editor:
 * brush stroke types, the composition guides and the brush controls.
 */

export { STROKE_TYPES };

/** Guide line positions in % of the surface; overlays only, never saved. */
export const GUIDES = { off: [], thirds: [100 / 3, 200 / 3], grid: [25, 50, 75], center: [50] };

export const toolLabelSx = { fontSize: '0.875rem', fontWeight: 600, color: tokens.text, mb: 0.5, display: 'block' };

/**
 * A toggle button group laid out as a wrapping grid of separate buttons, so
 * option lists fit narrow panels without cutting labels off. `min` is the
 * smallest button width.
 */
export const wrapGroupSx = (min = 84) => ({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`,
  gap: 0.75,
  '& .MuiToggleButtonGroup-grouped, & .MuiToggleButtonGroup-grouped.MuiToggleButtonGroup-middleButton, & .MuiToggleButtonGroup-grouped.MuiToggleButtonGroup-lastButton': {
    m: 0,
    border: 1,
    borderColor: 'divider',
    borderRadius: 1,
    textTransform: 'none',
    px: 1,
    gap: 0.75,
  },
  '& .MuiToggleButtonGroup-grouped.Mui-selected': { borderColor: 'primary.main' },
});

/** Guide lines over whatever positioned element contains them. */
export function Guides({ lines }) {
  if (!lines.length) return null;
  return (
    <div className="guides" aria-hidden="true">
      {lines.map((p) => <span key={`v${p}`} className="guide guide--v" style={{ left: `${p}%` }} />)}
      {lines.map((p) => <span key={`h${p}`} className="guide guide--h" style={{ top: `${p}%` }} />)}
    </div>
  );
}

/** Off / Thirds / Grid / Center. */
export function GuidesToggle({ value, onChange, sx }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, ...sx }}>
      <Typography id="guides-label" component="span" sx={{ ...toolLabelSx, mb: 0 }}>Guides</Typography>
      <ToggleButtonGroup
        value={value}
        exclusive
        onChange={(_, v) => { if (v) onChange(v); }}
        size="small"
        aria-labelledby="guides-label"
        sx={{ flex: 1, '& .MuiToggleButton-root': { flex: 1, textTransform: 'none', fontSize: '0.75rem', px: 0.5 } }}
      >
        <ToggleButton value="off">Off</ToggleButton>
        <ToggleButton value="thirds">Thirds</ToggleButton>
        <ToggleButton value="grid">Grid</ToggleButton>
        <ToggleButton value="center">Center</ToggleButton>
      </ToggleButtonGroup>
    </Box>
  );
}

// Quick brush colors; the color well still picks any other.
const BRUSH_COLORS = [
  { value: '#1f1d16', name: 'Ink' },
  { value: '#ffffff', name: 'White' },
  { value: '#a65a28', name: 'Rust' },
  { value: '#c0392b', name: 'Red' },
  { value: '#e0a526', name: 'Yellow' },
  { value: '#5d8a4a', name: 'Green' },
  { value: '#2f6db5', name: 'Blue' },
  { value: '#8e44ad', name: 'Purple' },
];

/** Brush color, eraser, size, opacity and stroke type. */
export function BrushControls({
  color, onColor, eraser, onEraser, size, onSize, sizeRange = [1, 60], sizeLabel = (n) => `${n}px`,
  opacity, onOpacity, strokeType, onStrokeType,
}) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Box>
          <Typography component="label" htmlFor="brushColor" sx={toolLabelSx}>Brush color</Typography>
          <input type="color" id="brushColor" value={color} onChange={(e) => onColor(e.target.value)} className="brush-color" disabled={eraser} />
        </Box>
        <div className="brush-swatches" role="radiogroup" aria-label="Quick brush colors">
          {BRUSH_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={color === c.value}
              aria-label={c.name}
              className="brush-swatch"
              style={{ backgroundColor: c.value }}
              disabled={eraser}
              onClick={() => onColor(c.value)}
            />
          ))}
        </div>
        <ToggleButton
          value="eraser"
          selected={eraser}
          onChange={() => onEraser(!eraser)}
          aria-label="Eraser"
          sx={{ ml: 'auto', textTransform: 'none', gap: 1, height: 44 }}
        >
          <AutoFixOffIcon fontSize="small" /> Eraser
        </ToggleButton>
      </Box>
      <Box>
        <Typography id="brush-size-label" component="span" sx={toolLabelSx}>Brush size: {sizeLabel(size)}</Typography>
        <Slider min={sizeRange[0]} max={sizeRange[1]} value={size} onChange={(_, v) => onSize(v)} aria-labelledby="brush-size-label" />
      </Box>
      <Box>
        <Typography id="brush-opacity-label" component="span" sx={toolLabelSx}>Opacity: {opacity}%</Typography>
        <Slider min={1} max={100} value={opacity} onChange={(_, v) => onOpacity(v)} disabled={eraser} aria-labelledby="brush-opacity-label" />
      </Box>
      <Box>
        <Typography id="stroke-type-label" component="span" sx={toolLabelSx}>Stroke type</Typography>
        <ToggleButtonGroup
          value={strokeType}
          exclusive
          onChange={(_, v) => { if (v) onStrokeType(v); }}
          size="small"
          disabled={eraser}
          aria-labelledby="stroke-type-label"
          sx={wrapGroupSx(76)}
        >
          {Object.entries(STROKE_TYPES).map(([key, cfg]) => (
            <ToggleButton key={key} value={key} sx={{ fontSize: '0.8125rem' }}>{cfg.label}</ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>
    </Box>
  );
}
