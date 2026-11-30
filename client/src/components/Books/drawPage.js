import { PAGE_RATIO, coverCrop, effectMetrics, fontStack, titleBox } from './pageLayout';
import { wrapLines } from './shelfLayout';
import { STROKE_TYPES } from '../common/strokeTypes';

/*
 * Every page is drawn by these functions onto a native 2D canvas context:
 * the 2D reader, the 3D page textures and (through Konva shapes) the editor.
 * One implementation, so all three always match.
 */

const fontFor = (t, px) => `${t.italic ? 'italic ' : ''}${t.bold ? 700 : 400} ${px}px ${fontStack(t.font)}`;

/** Whether a #rrggbb color is light (dark text reads on it). */
export const isLight = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 140;
};
/**
 * Fill one line of styled text with its effect: an outline (stroked under
 * the glyphs) or a soft drop shadow, both in `effectColor`.
 */
export function fillStyledText(ctx, t, px, text, x, y) {
  const m = effectMetrics(px);
  ctx.save();
  if (t.effect === 'outline') {
    ctx.strokeStyle = t.effectColor || '#000000';
    ctx.lineWidth = Math.max(1, m.outline);
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  } else if (t.effect === 'shadow') {
    ctx.shadowColor = `${t.effectColor || '#000000'}8c`;
    ctx.shadowBlur = m.blur;
    ctx.shadowOffsetX = m.dx;
    ctx.shadowOffsetY = m.dy;
  }
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Ink for patterns and page numbers that reads on any paper color. */
export const inkFor = (background, alpha) => (isLight(background) ? `rgba(60, 40, 20, ${alpha})` : `rgba(255, 244, 228, ${alpha})`);

/** Paper color plus its pattern. */
export function drawBackground(ctx, page, W, H) {
  ctx.fillStyle = page.background;
  ctx.fillRect(0, 0, W, H);
  const pattern = page.pattern || 'none';
  if (pattern === 'none') return;
  ctx.save();
  ctx.strokeStyle = inkFor(page.background, 0.16);
  ctx.fillStyle = inkFor(page.background, 0.22);
  ctx.lineWidth = Math.max(1, W * 0.0015);
  const line = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  if (pattern === 'ruled') {
    for (let y = H * 0.1; y < H * 0.94; y += H / 30) line(W * 0.06, y, W * 0.94, y);
  } else if (pattern === 'columns') {
    for (let x = W / 12; x < W - 1; x += W / 12) line(x, H * 0.04, x, H * 0.96);
  } else if (pattern === 'grid') {
    const step = W / 16;
    for (let x = step; x < W - 1; x += step) line(x, 0, x, H);
    for (let y = step; y < H - 1; y += step) line(0, y, W, y);
  } else if (pattern === 'dots') {
    const step = W / 20;
    const r = Math.max(1, W * 0.0022);
    for (let y = step; y < H; y += step) {
      for (let x = step; x < W; x += step) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  ctx.restore();
}

function placeholder(ctx, x, y, w, h, W) {
  ctx.fillStyle = '#efe4d3';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#5e5848';
  ctx.font = `${Math.max(10, W * 0.025)}px ${fontStack('Inter')}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Photo removed', x + w / 2, y + h / 2);
}

function photoIn(ctx, img, x, y, w, h, W) {
  if (w <= 0 || h <= 0) return;
  if (!img) {
    placeholder(ctx, x, y, w, h, W);
    return;
  }
  const crop = coverCrop(img.naturalWidth, img.naturalHeight, w, h);
  ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, x, y, w, h);
}

const shadow = (ctx, size) => {
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = size;
  ctx.shadowOffsetY = size * 0.35;
};

/** A strip of scotch tape centered on (x, y). */
function tape(ctx, x, y, length, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const w = length;
  const h = length * 0.3;
  ctx.fillStyle = 'rgba(244, 236, 210, 0.72)';
  ctx.beginPath();
  // Torn ends: small zigzags on the short sides.
  ctx.moveTo(-w / 2, -h / 2);
  ctx.lineTo(w / 2, -h / 2);
  for (let i = 1; i <= 4; i += 1) ctx.lineTo(w / 2 + (i % 2 ? -h * 0.08 : 0), -h / 2 + (h * i) / 4);
  ctx.lineTo(-w / 2, h / 2);
  for (let i = 3; i >= 0; i -= 1) ctx.lineTo(-w / 2 + (i % 2 ? h * 0.08 : 0), -h / 2 + (h * i) / 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(160, 140, 100, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/**
 * A photo filling a w×h box at the origin, with its border preset. The
 * caller has already moved and rotated the context to the photo's corner.
 */
export function drawPhoto(ctx, item, w, h, img, W) {
  const frame = item.frame || 'none';
  const unit = Math.min(w, h);
  ctx.save();
  if (frame === 'shadow') {
    ctx.save();
    shadow(ctx, unit * 0.08);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    photoIn(ctx, img, 0, 0, w, h, W);
  } else if (frame === 'polaroid') {
    const pad = unit * 0.06;
    ctx.save();
    shadow(ctx, unit * 0.05);
    ctx.fillStyle = '#fdfcf8';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    photoIn(ctx, img, pad, pad, w - pad * 2, h - pad * 4.2, W);
  } else if (frame === 'frame') {
    const b = unit * 0.08;
    ctx.save();
    shadow(ctx, unit * 0.05);
    ctx.fillStyle = '#5a3a22';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    // Bevels: a lighter outer edge and a dark inner lip.
    ctx.strokeStyle = 'rgba(255, 220, 170, 0.35)';
    ctx.lineWidth = b * 0.18;
    ctx.strokeRect(b * 0.12, b * 0.12, w - b * 0.24, h - b * 0.24);
    ctx.fillStyle = '#2e1d10';
    ctx.fillRect(b * 0.85, b * 0.85, w - b * 1.7, h - b * 1.7);
    photoIn(ctx, img, b, b, w - b * 2, h - b * 2, W);
  } else {
    photoIn(ctx, img, 0, 0, w, h, W);
    if (frame === 'tape') {
      const length = Math.max(unit * 0.38, W * 0.06);
      tape(ctx, 0, 0, length, -Math.PI / 4);
      tape(ctx, w, 0, length, Math.PI / 4);
    }
  }
  ctx.restore();
}

/** A note's lines in a box `w` wide at the origin: line height 1.25, aligned like the editor. */
export function drawNote(ctx, item, w, W) {
  const px = (item.size * W) / 1000;
  const lineHeight = px * 1.25;
  ctx.font = fontFor(item, px);
  ctx.fillStyle = item.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  wrapLines(ctx, item.text, w).forEach((line, i) => {
    const lineWidth = ctx.measureText(line).width;
    const x = item.align === 'center' ? (w - lineWidth) / 2 : item.align === 'right' ? w - lineWidth : 0;
    fillStyledText(ctx, item, px, line, x, i * lineHeight + lineHeight / 2);
  });
}

/**
 * Freehand strokes, in order. Eraser strokes cut through earlier strokes,
 * so draw them on their own layer and composite that onto the page.
 */
export function drawStrokes(ctx, strokes, W, H) {
  for (const stroke of strokes) {
    const { points } = stroke;
    if (points.length < 2) continue;
    const eraser = stroke.type === 'eraser';
    const type = STROKE_TYPES[eraser ? 'round' : stroke.type] || STROKE_TYPES.round;
    const width = (stroke.size * W) / 1000;
    ctx.save();
    ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
    ctx.globalAlpha = eraser ? 1 : stroke.opacity;
    ctx.strokeStyle = eraser ? '#000000' : stroke.color;
    ctx.lineWidth = width;
    ctx.lineCap = type.lineCap;
    ctx.lineJoin = type.lineJoin;
    ctx.setLineDash(type.dash(width));
    ctx.beginPath();
    ctx.moveTo(points[0] * W, points[1] * H);
    // A single tap still leaves a dot.
    if (points.length === 2) ctx.lineTo(points[0] * W + 0.01, points[1] * H);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i] * W, points[i + 1] * H);
    if (stroke.fill && !eraser) {
      ctx.fillStyle = stroke.color;
      ctx.fill();
    }
    ctx.stroke();
    ctx.restore();
  }
}

const NUMBER_TEXT = { number: (n) => `${n}`, page: (n) => `Page ${n}`, dashes: (n) => `— ${n} —` };
/** Pages 1, 3, 5… sit on the right of a spread and 2, 4, 6… on the left, as in the 3D book. */
export const sideOf = (index) => (index % 2 === 0 ? 'right' : 'left');

/** The page number, if the book has numbering on. `index` is the page's 0-based position. */
export function drawPageNumber(ctx, numbering, index, background, W, H) {
  if (!numbering?.enabled) return;
  const text = (NUMBER_TEXT[numbering.format] || NUMBER_TEXT.number)(index + 1);
  const outside = sideOf(index) === 'right' ? W * 0.92 : W * 0.08;
  const [x, align] = numbering.position === 'bottom-center' ? [W / 2, 'center'] : [outside, sideOf(index) === 'right' ? 'right' : 'left'];
  const y = numbering.position === 'top-outside' ? H * 0.045 : H * 0.96;
  ctx.save();
  ctx.font = `${Math.max(9, W * 0.024)}px ${fontStack('Fraunces')}`;
  ctx.fillStyle = inkFor(background, 0.7);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

/**
 * A front cover W×H: its color, a darker hinge at the left, the title laid
 * out like the 2D cover, and (with `layer`) its drawing above the title.
 */
export function drawCover(ctx, book, W, H, layer = null) {
  ctx.fillStyle = book.coverColor;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.fillRect(0, 0, W * 0.03, H);

  const { title } = book;
  const px = (title.size * W) / 1000;
  const box = titleBox(title);
  const boxWidth = box.w * W;
  const left = box.cx * W - boxWidth / 2;
  ctx.save();
  ctx.font = fontFor(title, px);
  ctx.fillStyle = title.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = title.align;
  const lines = wrapLines(ctx, title.text, boxWidth);
  const lineHeight = px * 1.1;
  const x = { left, center: box.cx * W, right: left + boxWidth }[title.align];
  const top = box.cy * H - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, i) => fillStyledText(ctx, title, px, line, x, top + i * lineHeight));
  ctx.restore();

  const drawing = book.coverStrokes?.length && layer?.(W, H);
  if (drawing) {
    drawStrokes(drawing.ctx, book.coverStrokes, W, H);
    ctx.drawImage(drawing.canvas, 0, 0);
  }
}

/** A canvas for the drawing layer; tests pass their own. */
export const newLayer = (W, H) => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(W);
  c.height = Math.ceil(H);
  const ctx = c.getContext('2d');
  return ctx ? { canvas: c, ctx } : null;
};

/**
 * Draw one whole page, `width` px wide: background and pattern, items in
 * stacking order, the drawing layer above them, then the page number.
 * `images` maps library photo names to loaded images (missing ones draw a
 * placeholder). `options`: `numbering` and `index` for the page number.
 */
export function drawPage(ctx, page, width, images, { numbering, index = 0, layer = newLayer } = {}) {
  const W = width;
  const H = width * PAGE_RATIO;
  drawBackground(ctx, page, W, H);
  for (const item of page.items) {
    ctx.save();
    ctx.translate(item.x * W, item.y * H);
    ctx.rotate((item.rotation * Math.PI) / 180);
    if (item.type === 'photo') drawPhoto(ctx, item, item.w * W, item.h * H, images.get(item.photo), W);
    else drawNote(ctx, item, item.w * W, W);
    ctx.restore();
  }
  if (page.strokes?.length) {
    const drawing = layer(W, H);
    if (drawing) {
      drawStrokes(drawing.ctx, page.strokes, W, H);
      ctx.drawImage(drawing.canvas, 0, 0);
    }
  }
  drawPageNumber(ctx, numbering, index, page.background, W, H);
}

const imageCache = new Map();
/** Load a photo for canvas use. CORS-clean so WebGL can use it; failures resolve to null. */
export function loadImage(url) {
  if (!url) return Promise.resolve(null);
  if (!imageCache.has(url)) {
    imageCache.set(url, new Promise((resolve) => {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    }));
  }
  return imageCache.get(url);
}
