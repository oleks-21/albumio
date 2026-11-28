import { API_BASE } from '../../api';
import { useLocation } from "react-router-dom";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import TextField from "@mui/material/TextField";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import CreateIcon from "@mui/icons-material/Create";      // ✏️ Draw
import HealingIcon from "@mui/icons-material/Healing";    // 🩹 Touch up
import CropIcon from "@mui/icons-material/Crop";          // ✂️ Crop
import ColorLensIcon from "@mui/icons-material/ColorLens"; // 🎨 Adjust
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  Button, Chip, FormControlLabel, IconButton, Slider, Switch, ToggleButton, ToggleButtonGroup,
  Tooltip, Snackbar, Alert, CircularProgress,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import BrokenImageOutlinedIcon from "@mui/icons-material/BrokenImageOutlined";
import AutoFixOffIcon from "@mui/icons-material/AutoFixOff"; // 🩹 Eraser
import UndoIcon from "@mui/icons-material/Undo";
import RedoIcon from "@mui/icons-material/Redo";
import CompareIcon from "@mui/icons-material/Compare";
import RotateLeftIcon from "@mui/icons-material/RotateLeft";
import RotateRightIcon from "@mui/icons-material/RotateRight";
import FlipIcon from "@mui/icons-material/Flip";
import { visuallyHidden } from "@mui/utils";
import { useSelector } from "react-redux";
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import { tokens } from '../../theme';
import ConfirmDialog from '../common/ConfirmDialog';
import {
  DEFAULT_COLOR, colorMatrix, isIdentity, toSvgMatrix, applyMatrix, rectFromDrag, moveRect, fitRatio,
  usableCrop, dirtyRect, boxBlur, scaleRGB, blendMasked, spotFill, exportFile,
} from './imageOps';
import './EditImage.css';

/**
 * Brush stroke types. `dash` is a function of the current line width so the
 * pattern stays visible at any brush size. All are canvas-native settings.
 */
const STROKE_TYPES = {
  round:  { label: 'Round',  lineCap: 'round',  lineJoin: 'round', dash: () => [] },
  square: { label: 'Square', lineCap: 'butt',   lineJoin: 'miter', dash: () => [] },
  dashed: { label: 'Dashed', lineCap: 'butt',   lineJoin: 'round', dash: (w) => [w * 2, w * 1.5] },
  dotted: { label: 'Dotted', lineCap: 'round',  lineJoin: 'round', dash: (w) => [0, w * 1.8] },
};

const TOUCH_MODES = {
  spot:    { label: 'Spot fix', hint: 'Set the brush a little bigger than the spot, then tap a blemish or speck of dust to blend it into its surroundings. Works best on small spots.' },
  smooth:  { label: 'Smooth',   hint: 'Paint over skin, noise or busy texture to soften it.' },
  lighten: { label: 'Lighten',  hint: 'Paint over shadows to brighten them.' },
  darken:  { label: 'Darken',   hint: 'Paint over bright areas to tone them down.' },
};

const LOOKS = {
  Original: DEFAULT_COLOR,
  Vivid: { ...DEFAULT_COLOR, saturation: 150, contrast: 15 },
  Warm: { ...DEFAULT_COLOR, warmth: 40, saturation: 110 },
  Cool: { ...DEFAULT_COLOR, warmth: -40 },
  Mono: { ...DEFAULT_COLOR, saturation: 0, contrast: 10 },
  Fade: { ...DEFAULT_COLOR, contrast: -25, brightness: 10, saturation: 80 },
};

const COLOR_SLIDERS = [
  { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturation', min: 0, max: 300, unit: '%' },
  { key: 'hue', label: 'Hue', min: -180, max: 180, unit: '°' },
  { key: 'warmth', label: 'Temperature', min: -100, max: 100 },
];

const RATIOS = [
  { key: 'free', label: 'Free' },
  { key: 'original', label: 'Original' },
  { key: '1:1', label: '1:1', value: 1 },
  { key: '4:3', label: '4:3', value: 4 / 3 },
  { key: '3:2', label: '3:2', value: 3 / 2 },
  { key: '16:9', label: '16:9', value: 16 / 9 },
];

// Guide line positions in % of the photo; overlays only, never saved.
const GUIDES = { off: [], thirds: [100 / 3, 200 / 3], grid: [25, 50, 75], center: [50] };

const INVERSE = { rotateLeft: 'rotateRight', rotateRight: 'rotateLeft', flipH: 'flipH', flipV: 'flipV' };
const HISTORY_BYTES = 150 * 1024 * 1024;
const CORS_MESSAGE = 'This photo is hosted without cross-origin permission, so it can’t be touched up or saved.';

function Guides({ lines }) {
  if (!lines.length) return null;
  return (
    <div className="editor__guides" aria-hidden="true">
      {lines.map((p) => <span key={`v${p}`} className="editor__guide editor__guide--v" style={{ left: `${p}%` }} />)}
      {lines.map((p) => <span key={`h${p}`} className="editor__guide editor__guide--h" style={{ top: `${p}%` }} />)}
    </div>
  );
}

export default function EditImage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { imageUrl, imageName, collection: imageCollection, tags: imageTags } = location.state || {};
  const [tab, setTab] = useState('draw');

  // Layers: base (photo pixels + touch-ups) → drawing → stroke preview.
  const baseRef = useRef(null);
  const canvasRef = useRef(null);
  const isDrawing = useRef(false);

  // Dedicated overlay layer for the in-progress brush stroke. Drawing the whole
  // stroke here (redrawn each move) then compositing once on mouse-up gives
  // clean transparency and continuous dashed/dotted patterns. Touch-up strokes
  // reuse it as their mask.
  const strokeCanvasRef = useRef(null);
  const strokePointsRef = useRef([]);
  const eraseBackupRef = useRef(null);
  const reticleRef = useRef(null);
  const scaleRef = useRef({ x: 1, y: 1 }); // source px per on-screen px

  // Brush + Eraser state
  const [brushColor, setBrushColor] = useState("#ff0000");
  const [isEraser, setIsEraser] = useState(false);
  const [thickness, setThickness] = useState(8); // on-screen px
  const [brushOpacity, setBrushOpacity] = useState(100); // %
  const [strokeType, setStrokeType] = useState("round");

  // Touch-up state
  const [touchMode, setTouchMode] = useState('spot');
  const [touchStrength, setTouchStrength] = useState(60); // %

  // Crop state
  const [cropRect, setCropRect] = useState(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const cropDragRef = useRef(null);
  const [ratioKey, setRatioKey] = useState('free');
  const [portrait, setPortrait] = useState(false);

  const [color, setColor] = useState(DEFAULT_COLOR);
  const [guides, setGuides] = useState('off');
  const [comparing, setComparing] = useState(false);

  // Undo/redo of pixel edits; entries are { layer, rect, data } or { op }.
  const undoRef = useRef([]);
  const redoRef = useRef([]);
  const [, setHistoryVersion] = useState(0);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const [newImageName, setNewImageName] = useState(imageName || '');
  const [newCollection, setNewCollection] = useState(imageCollection || '');
  const [imageStatus, setImageStatus] = useState('loading');
  // Bumped whenever the displayed image size changes so the crop overlay re-renders.
  const [, setLayoutVersion] = useState(0);
  const imgRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const email = useSelector(state => state.user.email);

  const matrix = useMemo(() => colorMatrix(color), [color]);
  const colorChanged = !isIdentity(matrix);
  const canUndo = undoRef.current.length > 0;
  const canRedo = redoRef.current.length > 0;
  const dirty = canUndo || colorChanged || Boolean(cropRect);

  // Open at the top: the router keeps the library's scroll position, which on
  // phones left the photo scrolled out of view.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /**
   * Match the overlay canvases to the base canvas: same bitmap size, same
   * on-screen size, and record the source/displayed scale used to map pointer
   * positions. Bitmaps are only resized when they differ, so artwork survives
   * window resizes.
   */
  const syncLayers = useCallback(() => {
    const base = baseRef.current;
    if (!base || !base.clientWidth || !base.clientHeight) return;
    [canvasRef.current, strokeCanvasRef.current].forEach((canvas) => {
      if (!canvas) return;
      if (canvas.width !== base.width || canvas.height !== base.height) {
        canvas.width = base.width;
        canvas.height = base.height;
      }
      canvas.style.width = `${base.clientWidth}px`;
      canvas.style.height = `${base.clientHeight}px`;
    });
    scaleRef.current = { x: base.width / base.clientWidth, y: base.height / base.clientHeight };
    setLayoutVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    const base = baseRef.current;
    if (!base || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => syncLayers());
    observer.observe(base);
    return () => observer.disconnect();
  }, [syncLayers, imageUrl]);

  const pointFromEvent = (e) => {
    const canvas = canvasRef.current;
    const box = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - box.left) * canvas.width) / box.width,
      y: ((e.clientY - box.top) * canvas.height) / box.height,
    };
  };

  const brushWidth = () => thickness * scaleRef.current.x;

  /** Apply the current brush settings (width / cap / join / dash) to a context. */
  const applyBrushStyle = (ctx, { forceSolidRound = false } = {}) => {
    const type = STROKE_TYPES[strokeType] || STROKE_TYPES.round;
    const w = brushWidth();
    ctx.lineWidth = w;
    if (forceSolidRound) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.setLineDash([]);
    } else {
      ctx.lineCap = type.lineCap;
      ctx.lineJoin = type.lineJoin;
      ctx.setLineDash(type.dash(w));
    }
  };

  /** Stroke the full collected path onto a context in one pass. */
  const renderStrokePath = (ctx) => {
    const pts = strokePointsRef.current;
    if (pts.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 1) {
      // A single click — nudge so a round cap renders a dot.
      ctx.lineTo(pts[0].x + 0.01, pts[0].y + 0.01);
    } else {
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
  };

  const clearStrokeLayer = () => {
    const sc = strokeCanvasRef.current;
    if (sc) sc.getContext('2d').clearRect(0, 0, sc.width, sc.height);
    strokePointsRef.current = [];
  };

  /** ↩️ History */
  const bumpHistory = () => setHistoryVersion((v) => v + 1);

  const pushHistory = (entry) => {
    const undoStack = undoRef.current;
    undoStack.push(entry);
    redoRef.current = [];
    let bytes = undoStack.reduce((sum, h) => sum + (h.data ? h.data.data.byteLength : 0), 0);
    while (bytes > HISTORY_BYTES && undoStack.length > 1) {
      const old = undoStack.shift();
      bytes -= old.data ? old.data.data.byteLength : 0;
    }
    bumpHistory();
  };

  const snapshot = (canvas, r) => canvas.getContext('2d').getImageData(r.x, r.y, r.w, r.h);

  /** Put an entry's pixels back and return an entry holding what was there. */
  const swapPixels = (entry) => {
    const canvas = entry.layer === 'base' ? baseRef.current : canvasRef.current;
    const current = snapshot(canvas, entry.rect);
    canvas.getContext('2d').putImageData(entry.data, entry.rect.x, entry.rect.y);
    return { ...entry, data: current };
  };

  /** Rotate or flip the photo and the drawing together. */
  const applyTransform = (op) => {
    [baseRef.current, canvasRef.current].forEach((canvas) => {
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      copy.getContext('2d').drawImage(canvas, 0, 0);
      const { width: w, height: h } = copy;
      if (op === 'rotateLeft' || op === 'rotateRight') {
        canvas.width = h;
        canvas.height = w;
      }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (op === 'rotateRight') { ctx.translate(h, 0); ctx.rotate(Math.PI / 2); }
      if (op === 'rotateLeft') { ctx.translate(0, w); ctx.rotate(-Math.PI / 2); }
      if (op === 'flipH') { ctx.translate(w, 0); ctx.scale(-1, 1); }
      if (op === 'flipV') { ctx.translate(0, h); ctx.scale(1, -1); }
      ctx.drawImage(copy, 0, 0);
      ctx.restore();
    });
    setCropRect(null);
    syncLayers();
  };

  const transform = (op) => {
    applyTransform(op);
    pushHistory({ op });
  };

  const undo = () => {
    const entry = undoRef.current.pop();
    if (!entry) return;
    if (entry.op) {
      applyTransform(INVERSE[entry.op]);
      redoRef.current.push(entry);
    } else {
      redoRef.current.push(swapPixels(entry));
    }
    bumpHistory();
  };

  const redo = () => {
    const entry = redoRef.current.pop();
    if (!entry) return;
    if (entry.op) {
      applyTransform(entry.op);
      undoRef.current.push(entry);
    } else {
      undoRef.current.push(swapPixels(entry));
    }
    bumpHistory();
  };

  // Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z and Ctrl/Cmd+Y; text fields keep their own undo.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.target.matches?.('input[type="text"], input:not([type]), textarea')) return;
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if (key === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** ✏️ Drawing */
  const eraseStroke = () => {
    const ctx = canvasRef.current.getContext('2d');
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,1)";
    applyBrushStyle(ctx, { forceSolidRound: true });
    renderStrokePath(ctx);
    ctx.globalCompositeOperation = "source-over";
  };

  const startDrawing = (e) => {
    isDrawing.current = true;
    strokePointsRef.current = [pointFromEvent(e)];

    if (isEraser) {
      // Erasing is live, so keep a copy to take the undo snapshot from afterwards.
      const canvas = canvasRef.current;
      const copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      copy.getContext('2d').drawImage(canvas, 0, 0);
      eraseBackupRef.current = copy;
      eraseStroke();
    } else {
      // Live-preview transparency via the overlay element's CSS opacity.
      const sc = strokeCanvasRef.current;
      if (sc) sc.style.opacity = String(brushOpacity / 100);
    }
  };

  const draw = (e) => {
    if (!isDrawing.current) return;
    strokePointsRef.current.push(pointFromEvent(e));

    if (isEraser) {
      eraseStroke();
    } else {
      const sc = strokeCanvasRef.current;
      const sctx = sc.getContext('2d');
      sctx.clearRect(0, 0, sc.width, sc.height);
      sctx.globalCompositeOperation = "source-over";
      sctx.strokeStyle = brushColor;
      applyBrushStyle(sctx);
      renderStrokePath(sctx);
    }
  };

  const stopDrawing = () => {
    if (!isDrawing.current) return;
    isDrawing.current = false;
    const canvas = canvasRef.current;
    // Square caps and miter joins reach past half the width, so pad by a full width.
    const rect = dirtyRect(strokePointsRef.current, brushWidth() + 2, canvas.width, canvas.height);

    if (isEraser) {
      if (rect) pushHistory({ layer: 'draw', rect, data: snapshot(eraseBackupRef.current, rect) });
      eraseBackupRef.current = null;
    } else {
      if (rect) pushHistory({ layer: 'draw', rect, data: snapshot(canvas, rect) });
      // Composite the finished stroke onto the main canvas at the chosen alpha.
      const mainCtx = canvas.getContext('2d');
      mainCtx.save();
      mainCtx.globalCompositeOperation = "source-over";
      mainCtx.globalAlpha = brushOpacity / 100;
      mainCtx.setLineDash([]);
      mainCtx.drawImage(strokeCanvasRef.current, 0, 0);
      mainCtx.restore();
    }
    clearStrokeLayer();
  };

  /** 🩹 Touch up: edits base pixels inside a dirty rectangle only. */
  const editBase = (rect, edit) => {
    const ctx = baseRef.current.getContext('2d');
    try {
      const before = ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
      const region = ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
      edit(region);
      ctx.putImageData(region, rect.x, rect.y);
      pushHistory({ layer: 'base', rect, data: before });
    } catch (err) {
      // getImageData throws a SecurityError on a cross-origin (tainted) canvas.
      setSaveError(err.name === 'SecurityError' ? CORS_MESSAGE : 'That touch-up didn’t work. Please try again.');
    }
  };

  const renderMask = () => {
    const sc = strokeCanvasRef.current;
    const sctx = sc.getContext('2d');
    sctx.clearRect(0, 0, sc.width, sc.height);
    sctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim() || 'white';
    applyBrushStyle(sctx, { forceSolidRound: true });
    renderStrokePath(sctx);
  };

  const startTouch = (e) => {
    const p = pointFromEvent(e);
    const base = baseRef.current;
    if (touchMode === 'spot') {
      const r = brushWidth() / 2;
      const rect = dirtyRect([p], r + 3, base.width, base.height);
      if (rect) editBase(rect, (region) => spotFill(region, p.x - rect.x, p.y - rect.y, r));
      return;
    }
    isDrawing.current = true;
    strokePointsRef.current = [p];
    strokeCanvasRef.current.style.opacity = '0.45';
    renderMask();
  };

  const moveTouch = (e) => {
    if (!isDrawing.current) return;
    strokePointsRef.current.push(pointFromEvent(e));
    renderMask();
  };

  const stopTouch = () => {
    if (!isDrawing.current) return;
    isDrawing.current = false;
    const base = baseRef.current;
    const sc = strokeCanvasRef.current;
    const rect = dirtyRect(strokePointsRef.current, brushWidth() / 2 + 2, base.width, base.height);
    if (rect) {
      const mask = snapshot(sc, rect);
      editBase(rect, (region) => {
        const target = touchMode === 'smooth'
          ? boxBlur(region, Math.max(2, brushWidth() / 6))
          : scaleRGB(region, touchMode === 'lighten' ? 1.3 : 0.75);
        blendMasked(region, target, mask, touchStrength / 100);
      });
    }
    clearStrokeLayer();
  };

  /** 📐 Crop Selection */
  const cropRatio = (key = ratioKey, tall = portrait) => {
    const option = RATIOS.find((r) => r.key === key);
    const canvas = canvasRef.current;
    if (!option || key === 'free' || !canvas) return null;
    const value = key === 'original' ? canvas.width / canvas.height : option.value;
    return tall && key !== 'original' ? 1 / value : value;
  };

  const chooseRatio = (key, tall = portrait) => {
    setRatioKey(key);
    setPortrait(tall);
    const ratio = cropRatio(key, tall);
    const { width: W, height: H } = canvasRef.current;
    if (ratio) setCropRect(usableCrop(fitRatio(W, H, ratio), W, H));
  };

  const startSelection = (e) => {
    const p = pointFromEvent(e);
    const tol = 22 * scaleRef.current.x; // matches the 44px touch target
    const r = cropRect;
    setIsSelecting(true);
    if (r) {
      const corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]];
      const hit = corners.findIndex(([cx, cy]) => Math.abs(p.x - cx) <= tol && Math.abs(p.y - cy) <= tol);
      if (hit >= 0) {
        const [ax, ay] = corners[3 - hit]; // the opposite corner stays put
        cropDragRef.current = { mode: 'resize', anchor: { x: ax, y: ay } };
        return;
      }
      if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) {
        cropDragRef.current = { mode: 'move', start: p, rect: r };
        return;
      }
    }
    cropDragRef.current = { mode: 'resize', anchor: p };
    setCropRect(null);
  };

  const updateSelection = (e) => {
    const drag = cropDragRef.current;
    if (!drag) return;
    const p = pointFromEvent(e);
    const { width: W, height: H } = canvasRef.current;
    setCropRect(drag.mode === 'move'
      ? moveRect(drag.rect, p.x - drag.start.x, p.y - drag.start.y, W, H)
      : rectFromDrag(drag.anchor, p, cropRatio(), W, H));
  };

  const stopSelection = () => {
    if (!cropDragRef.current) return;
    cropDragRef.current = null;
    setIsSelecting(false);
    const { width: W, height: H } = canvasRef.current;
    setCropRect((r) => usableCrop(r, W, H)); // a tap or tiny drag clears the selection
  };

  /** Arrow keys move the crop box; Shift+arrows resize it. */
  const onCropKey = (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || !cropRect) return;
    e.preventDefault();
    const { width: W, height: H } = canvasRef.current;
    const d = 10 * scaleRef.current.x;
    const [sx, sy] = step;
    let next;
    if (e.shiftKey) {
      const ratio = cropRatio();
      const dw = ratio ? (sx || sy) * d : sx * d;
      const dh = ratio ? dw / ratio : sy * d;
      next = rectFromDrag(cropRect, { x: cropRect.x + cropRect.w + dw, y: cropRect.y + cropRect.h + dh }, ratio, W, H);
    } else {
      next = moveRect(cropRect, sx * d, sy * d, W, H);
    }
    setCropRect(usableCrop(next, W, H) || cropRect);
  };

  /** ◎ Brush reticle: a ring the size of the brush, moved without re-rendering. */
  const showReticle = tab === 'draw' || tab === 'touch';
  const hideReticle = () => {
    if (reticleRef.current) reticleRef.current.style.display = 'none';
  };
  const moveReticle = (e) => {
    const el = reticleRef.current;
    if (!el) return;
    if (!showReticle || (e.pointerType === 'touch' && !isDrawing.current)) {
      hideReticle();
      return;
    }
    const box = canvasRef.current.getBoundingClientRect();
    el.style.display = 'block';
    el.style.width = `${thickness}px`;
    el.style.height = `${thickness}px`;
    el.style.transform = `translate(${e.clientX - box.left - thickness / 2}px, ${e.clientY - box.top - thickness / 2}px)`;
  };

  const uploadImage = async (blob, fileName) => {
    const formData = new FormData();
    formData.append('image', blob, fileName);
    formData.append('email', email);
    formData.append('fileName', fileName);
    if (newCollection.trim()) {
      formData.append('collection', newCollection.trim());
    }
    // Re-uploading overwrites the photo, so carry its tags over.
    if (imageTags?.length) formData.append('tags', JSON.stringify(imageTags));

    try {
      const response = await fetch(`${API_BASE}/api/upload-image`, {
        method: 'POST',
        body: formData
      });

      const result = await response.json();
      return response.ok ? result : null;
    } catch (err) {
      console.error('Upload error:', err);
      return null;
    }
  };
  // Promisified toBlob; it throws a SecurityError when the source image is
  // cross-origin without CORS headers (a "tainted" canvas).
  const canvasToBlob = (canvasEl, type) =>
    new Promise((resolve, reject) => {
      try {
        canvasEl.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Could not export image.'))),
          type,
          0.92
        );
      } catch (err) {
        reject(err);
      }
    });

  const handleSave = async () => {
    const base = baseRef.current;
    const drawing = canvasRef.current;
    if (!base || !drawing) return;

    setSaving(true);
    setSaveError('');
    try {
      const file = exportFile(newImageName, imageName);
      const { width: W, height: H } = base;
      let blob;
      try {
        // 1️⃣ Photo → color → drawing on top
        const merged = document.createElement("canvas");
        merged.width = W;
        merged.height = H;
        const ctx = merged.getContext("2d");
        if (file.type === 'image/jpeg') {
          ctx.fillStyle = 'white'; // JPEG has no transparency; avoid black backgrounds
          ctx.fillRect(0, 0, W, H);
        }
        ctx.drawImage(base, 0, 0);
        if (colorChanged) {
          const pixels = ctx.getImageData(0, 0, W, H);
          ctx.putImageData(applyMatrix(pixels, matrix), 0, 0);
        }
        ctx.drawImage(drawing, 0, 0);

        // 2️⃣ Crop if a selection exists
        let exportCanvas = merged;
        const crop = usableCrop(cropRect, W, H);
        if (crop) {
          exportCanvas = document.createElement("canvas");
          exportCanvas.width = crop.w;
          exportCanvas.height = crop.h;
          exportCanvas.getContext("2d").drawImage(merged, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
        }

        // 3️⃣ Export
        blob = await canvasToBlob(exportCanvas, file.type);
      } catch (err) {
        throw err.name === 'SecurityError' ? new Error(CORS_MESSAGE) : err;
      }

      const result = await uploadImage(blob, file.name);
      if (!result) throw new Error('Upload failed. Please try again.');

      // Only navigate once the save actually succeeded.
      navigate('/album_display');
    } catch (err) {
      setSaveError(err.message || 'Could not save the image.');
    } finally {
      setSaving(false);
    }
  };


  const toolLabelSx = { fontSize: '0.875rem', fontWeight: 600, color: tokens.text, mb: 0.5, display: 'block' };

  if (!imageUrl) {
    return (
      <div className="editor-empty">
        <Typography variant="h2" component="h1" sx={{ fontSize: '1.75rem' }}>No photo to edit</Typography>
        <Typography color="text.secondary">
          Open a photo from your library and choose <strong>Edit photo</strong> to start editing.
        </Typography>
        <Button variant="contained" component={RouterLink} to="/album_display" startIcon={<ArrowBackIcon />}>
          Back to library
        </Button>
      </div>
    );
  }

  const { x: scaleX, y: scaleY } = scaleRef.current;
  const pointerTool = tab !== 'color';
  const loaded = imageStatus === 'loaded';
  const ratioFixed = ratioKey === 'free' || ratioKey === 'original' || ratioKey === '1:1';

  const endPointer = (e) => {
    if (tab === 'draw') stopDrawing();
    if (tab === 'touch') stopTouch();
    if (tab === 'crop') stopSelection();
    if (e.pointerType === 'touch') hideReticle();
  };

  const startCompare = () => setComparing(true);
  const stopCompare = () => setComparing(false);

  return (
    <div className="editor">
      <svg className="editor__defs" aria-hidden="true" width="0" height="0">
        <filter id="edit-color" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={toSvgMatrix(matrix)} />
        </filter>
      </svg>

      <header className="editor__bar">
        <Button
          component={RouterLink}
          to="/album_display"
          onClick={(e) => { if (dirty) { e.preventDefault(); setConfirmLeave(true); } }}
          startIcon={<ArrowBackIcon />}
          sx={{ color: tokens.text, flexShrink: 0 }}
        >
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Back to library</Box>
          <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>Back</Box>
        </Button>
        {/* On phones the bar is full, so the name is only read out; it still shows under Save details. */}
        <Typography
          component="h1"
          variant="h6"
          noWrap
          title={imageName}
          sx={(theme) => ({ flex: 1, minWidth: 0, [theme.breakpoints.down('sm')]: visuallyHidden })}
        >
          {imageName || 'Untitled photo'}
        </Typography>
        <Box sx={{ display: 'flex', flexShrink: 0, ml: 'auto' }}>
          <Tooltip title="Undo">
            <span><IconButton aria-label="Undo" onClick={undo} disabled={!canUndo}><UndoIcon /></IconButton></span>
          </Tooltip>
          <Tooltip title="Redo">
            <span><IconButton aria-label="Redo" onClick={redo} disabled={!canRedo}><RedoIcon /></IconButton></span>
          </Tooltip>
          <Tooltip title="Hold to compare with the original">
            <span>
              <IconButton
                aria-label="Hold to compare with the original"
                aria-pressed={comparing}
                disabled={!loaded}
                onPointerDown={startCompare}
                onPointerUp={stopCompare}
                onPointerLeave={stopCompare}
                onPointerCancel={stopCompare}
                onBlur={stopCompare}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); startCompare(); } }}
                onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') stopCompare(); }}
              >
                <CompareIcon />
              </IconButton>
            </span>
          </Tooltip>
        </Box>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={saving || !loaded}
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
          sx={{ flexShrink: 0 }}
        >
          {saving ? "Saving…" : (
            <>
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Save changes</Box>
              <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>Save</Box>
            </>
          )}
        </Button>
      </header>

      <div className="editor__body">
        <div className="editor__stage">
          {imageStatus === 'error' ? (
            <div className="editor__failed">
              <BrokenImageOutlinedIcon sx={{ fontSize: 40 }} aria-hidden />
              <Typography>This photo couldn’t be loaded for editing.</Typography>
              <Button variant="outlined" component={RouterLink} to="/album_display">Back to library</Button>
            </div>
          ) : (
            <div className="editor__canvas-wrap">
              {/* Source only: loads the photo, which is then drawn into the base canvas. */}
              <img
                ref={imgRef}
                src={imageUrl}
                alt=""
                crossOrigin="anonymous"
                hidden
                id="editImage"
                onError={() => setImageStatus('error')}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  const base = baseRef.current;
                  if (!base) return;
                  base.width = img.naturalWidth;
                  base.height = img.naturalHeight;
                  base.getContext('2d').drawImage(img, 0, 0);
                  undoRef.current = [];
                  redoRef.current = [];
                  setImageStatus('loaded');
                  syncLayers();
                }}
              />
              <canvas
                ref={baseRef}
                role="img"
                aria-label={imageName || "Photo being edited"}
                className="editor__image"
                style={{
                  visibility: loaded ? 'visible' : 'hidden',
                  filter: colorChanged ? 'url(#edit-color)' : 'none',
                }}
              />
              {!loaded && <CircularProgress className="editor__spinner" aria-label="Loading photo" />}
              {/* Overlay layer showing the in-progress brush stroke (preview only) */}
              <canvas
                ref={strokeCanvasRef}
                className="editor__layer"
                style={{ pointerEvents: "none", zIndex: 2 }}
              />
              <canvas
                ref={canvasRef}
                className="editor__layer"
                aria-label={tab === 'crop' ? "Crop area: drag to select" : "Drawing area"}
                style={{
                  pointerEvents: pointerTool && loaded ? "auto" : "none",
                  cursor: showReticle ? "none" : pointerTool ? "crosshair" : "default",
                  touchAction: pointerTool ? "none" : "auto",
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  if (tab === 'draw') startDrawing(e);
                  if (tab === 'touch') startTouch(e);
                  if (tab === 'crop') startSelection(e);
                  moveReticle(e);
                }}
                onPointerMove={(e) => {
                  moveReticle(e);
                  if (tab === 'draw') draw(e);
                  if (tab === 'touch') moveTouch(e);
                  if (tab === 'crop') updateSelection(e);
                }}
                onPointerUp={endPointer}
                onPointerCancel={endPointer}
                onPointerLeave={hideReticle}
              />
              <Guides lines={GUIDES[guides]} />
              {cropRect && (
                <div
                  className="editor__crop"
                  tabIndex={tab === 'crop' ? 0 : -1}
                  role="group"
                  aria-label="Crop selection. Arrow keys move it; Shift and arrow keys resize it."
                  onKeyDown={onCropKey}
                  style={{
                    top: `${cropRect.y / scaleY}px`,
                    left: `${cropRect.x / scaleX}px`,
                    width: `${cropRect.w / scaleX}px`,
                    height: `${cropRect.h / scaleY}px`,
                  }}
                >
                  {isSelecting && <Guides lines={GUIDES.thirds} />}
                  {tab === 'crop' && ['tl', 'tr', 'bl', 'br'].map((c) => (
                    <span key={c} className={`editor__handle editor__handle--${c}`} aria-hidden="true" />
                  ))}
                </div>
              )}
              <div ref={reticleRef} className="editor__reticle" aria-hidden="true" />
              {comparing && (
                <img src={imageUrl} alt="Original, before edits" crossOrigin="anonymous" className="editor__compare" />
              )}
            </div>
          )}
        </div>

        <aside className="editor__panel" aria-label="Editing tools">
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
            <Typography id="guides-label" component="span" sx={{ ...toolLabelSx, mb: 0 }}>Guides</Typography>
            <ToggleButtonGroup
              value={guides}
              exclusive
              onChange={(_, v) => { if (v) setGuides(v); }}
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

          <Tabs
            value={tab}
            onChange={(e, newValue) => { setTab(newValue); hideReticle(); }}
            variant="fullWidth"
            aria-label="Editing tool"
            sx={{ borderBottom: 1, borderColor: "divider", mb: 2.5, '& .MuiTab-root': { textTransform: 'none', minHeight: 56, minWidth: 0, px: 0.5, fontSize: '0.875rem' } }}
          >
            <Tab value="draw" icon={<CreateIcon fontSize="small" />} label="Draw" />
            <Tab value="touch" icon={<HealingIcon fontSize="small" />} label="Touch up" />
            <Tab value="crop" icon={<CropIcon fontSize="small" />} label="Crop" />
            <Tab value="color" icon={<ColorLensIcon fontSize="small" />} label="Color" />
          </Tabs>

          {(tab === 'draw' || tab === 'touch') && (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5, mb: 2.5 }}>
              {tab === 'draw' ? (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Box>
                    <Typography component="label" htmlFor="brushColor" sx={toolLabelSx}>Brush color</Typography>
                    <input
                      type="color"
                      id="brushColor"
                      value={brushColor}
                      onChange={(e) => setBrushColor(e.target.value)}
                      className="editor__color"
                      disabled={isEraser}
                    />
                  </Box>
                  <ToggleButton
                    value="eraser"
                    selected={isEraser}
                    onChange={() => setIsEraser((prev) => !prev)}
                    aria-label="Eraser"
                    sx={{ ml: 'auto', textTransform: 'none', gap: 1, height: 44 }}
                  >
                    <AutoFixOffIcon fontSize="small" /> Eraser
                  </ToggleButton>
                </Box>
              ) : (
                <Box>
                  <Typography id="touch-mode-label" component="span" sx={toolLabelSx}>Tool</Typography>
                  <ToggleButtonGroup
                    value={touchMode}
                    exclusive
                    onChange={(_, v) => { if (v) setTouchMode(v); }}
                    size="small"
                    fullWidth
                    aria-labelledby="touch-mode-label"
                  >
                    {Object.entries(TOUCH_MODES).map(([key, cfg]) => (
                      <ToggleButton key={key} value={key} sx={{ textTransform: "none", fontSize: "0.8125rem", px: 0.5 }}>
                        {cfg.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                    {TOUCH_MODES[touchMode].hint}
                  </Typography>
                </Box>
              )}

              <Box>
                <Typography id="brush-size-label" component="span" sx={toolLabelSx}>Brush size: {thickness}px</Typography>
                <Slider min={1} max={60} value={thickness} onChange={(_, v) => setThickness(v)} aria-labelledby="brush-size-label" />
              </Box>

              {tab === 'touch' && touchMode !== 'spot' && (
                <Box>
                  <Typography id="strength-label" component="span" sx={toolLabelSx}>Strength: {touchStrength}%</Typography>
                  <Slider min={5} max={100} value={touchStrength} onChange={(_, v) => setTouchStrength(v)} aria-labelledby="strength-label" />
                </Box>
              )}
            </Box>
          )}

          {tab === 'draw' && (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
              <Box>
                <Typography id="brush-opacity-label" component="span" sx={toolLabelSx}>Opacity: {brushOpacity}%</Typography>
                <Slider
                  min={1}
                  max={100}
                  value={brushOpacity}
                  onChange={(_, v) => setBrushOpacity(v)}
                  disabled={isEraser}
                  aria-labelledby="brush-opacity-label"
                />
              </Box>

              <Box>
                <Typography id="stroke-type-label" component="span" sx={toolLabelSx}>Stroke type</Typography>
                <ToggleButtonGroup
                  value={strokeType}
                  exclusive
                  onChange={(_, v) => { if (v) setStrokeType(v); }}
                  size="small"
                  fullWidth
                  disabled={isEraser}
                  aria-labelledby="stroke-type-label"
                >
                  {Object.entries(STROKE_TYPES).map(([key, cfg]) => (
                    <ToggleButton key={key} value={key} sx={{ textTransform: "none", fontSize: "0.8125rem" }}>
                      {cfg.label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Box>
            </Box>
          )}

          {tab === 'crop' && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
              <Typography variant="body2" color="text.secondary">
                Drag across the photo to choose the area to keep. Drag inside the box to move it, or a corner to resize it. The crop is applied when you save.
              </Typography>

              <Box>
                <Typography id="ratio-label" component="span" sx={toolLabelSx}>Aspect ratio</Typography>
                <Box role="group" aria-labelledby="ratio-label" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                  {RATIOS.map((r) => (
                    <Chip
                      key={r.key}
                      label={r.label}
                      clickable
                      aria-pressed={ratioKey === r.key}
                      color={ratioKey === r.key ? 'primary' : 'default'}
                      variant={ratioKey === r.key ? 'filled' : 'outlined'}
                      onClick={() => chooseRatio(r.key)}
                    />
                  ))}
                </Box>
                <FormControlLabel
                  sx={{ mt: 1 }}
                  control={<Switch checked={portrait} disabled={ratioFixed} onChange={(e) => chooseRatio(ratioKey, e.target.checked)} />}
                  label="Portrait"
                />
              </Box>

              <Box>
                <Typography id="rotate-label" component="span" sx={toolLabelSx}>Rotate & flip</Typography>
                <Box role="group" aria-labelledby="rotate-label" sx={{ display: 'flex', gap: 1 }}>
                  {[
                    { op: 'rotateLeft', label: 'Rotate left', icon: <RotateLeftIcon /> },
                    { op: 'rotateRight', label: 'Rotate right', icon: <RotateRightIcon /> },
                    { op: 'flipH', label: 'Flip horizontally', icon: <FlipIcon /> },
                    { op: 'flipV', label: 'Flip vertically', icon: <FlipIcon sx={{ transform: 'rotate(90deg)' }} /> },
                  ].map(({ op, label, icon }) => (
                    <Tooltip key={op} title={label}>
                      <span>
                        <IconButton
                          aria-label={label}
                          onClick={() => transform(op)}
                          disabled={!loaded}
                          sx={{ border: `1px solid ${tokens.border}`, borderRadius: 'var(--radius-control)' }}
                        >
                          {icon}
                        </IconButton>
                      </span>
                    </Tooltip>
                  ))}
                </Box>
              </Box>

              <Button variant="outlined" onClick={() => { setCropRect(null); setRatioKey('free'); }} disabled={!cropRect} sx={{ alignSelf: 'flex-start' }}>
                Clear selection
              </Button>
            </Box>
          )}

          {tab === 'color' && (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
              <Box>
                <Typography id="looks-label" component="span" sx={toolLabelSx}>Looks</Typography>
                <Box role="group" aria-labelledby="looks-label" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                  {Object.entries(LOOKS).map(([name, look]) => {
                    const active = Object.keys(look).every((k) => look[k] === color[k]);
                    return (
                      <Chip
                        key={name}
                        label={name}
                        clickable
                        aria-pressed={active}
                        color={active ? 'primary' : 'default'}
                        variant={active ? 'filled' : 'outlined'}
                        onClick={() => setColor(look)}
                      />
                    );
                  })}
                </Box>
              </Box>
              {COLOR_SLIDERS.map(({ key, label, min, max, unit = '' }) => (
                <Box key={key}>
                  <Typography id={`${key}-label`} component="span" sx={toolLabelSx}>{label}: {color[key]}{unit}</Typography>
                  <Slider
                    min={min}
                    max={max}
                    value={color[key]}
                    onChange={(_, v) => setColor((c) => ({ ...c, [key]: v }))}
                    aria-labelledby={`${key}-label`}
                  />
                </Box>
              ))}
              <Button variant="outlined" onClick={() => setColor(DEFAULT_COLOR)} disabled={!colorChanged} sx={{ alignSelf: 'flex-start' }}>
                Reset color
              </Button>
            </Box>
          )}

          <Box component="section" aria-labelledby="save-details-heading" sx={{ mt: 4, pt: 3, borderTop: `1px solid ${tokens.border}` }}>
            <Typography id="save-details-heading" component="h2" variant="h6" sx={{ mb: 0.5 }}>Save details</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Saving with the current name replaces the original photo. Enter a new name to keep both.
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                label="File name"
                value={newImageName}
                onChange={(e) => setNewImageName(e.target.value)}
                size="small"
                fullWidth
              />
              <TextField
                label="Collection"
                value={newCollection}
                onChange={(e) => setNewCollection(e.target.value)}
                size="small"
                fullWidth
              />
            </Box>
          </Box>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmLeave}
        title="Discard your edits?"
        confirmLabel="Discard edits"
        onConfirm={() => navigate('/album_display')}
        onClose={() => setConfirmLeave(false)}
      >
        Your changes to this photo haven’t been saved.
      </ConfirmDialog>

      <Snackbar
        open={Boolean(saveError)}
        autoHideDuration={6000}
        onClose={() => setSaveError('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity="error" variant="filled" onClose={() => setSaveError('')}>
          {saveError}
        </Alert>
      </Snackbar>
    </div>
  );
}
