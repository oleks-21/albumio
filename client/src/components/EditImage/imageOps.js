/*
 * Pure pixel math for the photo editor. Everything works on plain
 * `{ data, width, height }` objects (ImageData has that shape), so it runs in
 * tests without a canvas.
 */

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/* ---------- Color ---------- */

export const DEFAULT_COLOR = { brightness: 0, contrast: 0, saturation: 100, hue: 0, warmth: 0 };

// 3×4 affine color matrix, row-major: [r r r offset, g g g offset, b b b offset], offsets in 0–1 units.
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** `a` applied after `b`. */
function multiply(a, b) {
  const out = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      let v = c === 3 ? a[r * 4 + 3] : 0;
      for (let k = 0; k < 3; k++) v += a[r * 4 + k] * b[k * 4 + c];
      out.push(v);
    }
  }
  return out;
}

const diag = (r, g, b, off = 0) => [r, 0, 0, off, 0, g, 0, off, 0, 0, b, off];

// Saturation and hue use the SVG feColorMatrix definitions, so preview and export agree.
function saturate(s) {
  return [
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0,
  ];
}

function hueRotate(deg) {
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return [
    0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928, 0,
    0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.14, 0.072 - cos * 0.072 - sin * 0.283, 0,
    0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072, 0,
  ];
}

/**
 * One matrix for every color setting. Ranges: brightness/contrast/warmth
 * −100…100, saturation 0…300 (%), hue −180…180 (°).
 */
export function colorMatrix(settings = {}) {
  const { brightness, contrast, saturation, hue, warmth } = { ...DEFAULT_COLOR, ...settings };
  const c = 1 + contrast / 100;
  const b = 1 + brightness / 200;
  const w = warmth / 100;
  return [
    saturate(saturation / 100),
    hueRotate(hue),
    diag(1 + 0.2 * w, 1, 1 - 0.2 * w), // white balance: warm = more red, less blue
    diag(c, c, c, 0.5 * (1 - c)),
    diag(b, b, b),
  ].reduce((acc, m) => multiply(m, acc), IDENTITY);
}

export const isIdentity = (m) => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-6);

/** The `values` attribute of an SVG `<feColorMatrix type="matrix">`. */
export const toSvgMatrix = (m) =>
  [m[0], m[1], m[2], 0, m[3], m[4], m[5], m[6], 0, m[7], m[8], m[9], m[10], 0, m[11], 0, 0, 0, 1, 0]
    .map((v) => +v.toFixed(5))
    .join(' ');

/** Apply a color matrix in place. Uint8ClampedArray clamps to 0–255. */
export function applyMatrix(img, m) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    d[i] = m[0] * r + m[1] * g + m[2] * b + m[3] * 255;
    d[i + 1] = m[4] * r + m[5] * g + m[6] * b + m[7] * 255;
    d[i + 2] = m[8] * r + m[9] * g + m[10] * b + m[11] * 255;
  }
  return img;
}

/* ---------- Crop ---------- */

export const MIN_CROP = 8;

/** Box from a fixed anchor to the pointer, optionally held to `ratio` (w/h), inside W×H. */
export function rectFromDrag(anchor, point, ratio, W, H) {
  const ax = clamp(anchor.x, 0, W);
  const ay = clamp(anchor.y, 0, H);
  const dx = clamp(point.x, 0, W) - ax;
  const dy = clamp(point.y, 0, H) - ay;
  let w = Math.abs(dx);
  let h = Math.abs(dy);
  if (ratio) {
    if (w / ratio > h) h = w / ratio;
    else w = h * ratio;
    const maxW = dx >= 0 ? W - ax : ax;
    const maxH = dy >= 0 ? H - ay : ay;
    const k = Math.min(1, w ? maxW / w : 1, h ? maxH / h : 1);
    w *= k;
    h *= k;
  }
  return { x: dx >= 0 ? ax : ax - w, y: dy >= 0 ? ay : ay - h, w, h };
}

export const moveRect = (r, dx, dy, W, H) => ({
  ...r,
  x: clamp(r.x + dx, 0, W - r.w),
  y: clamp(r.y + dy, 0, H - r.h),
});

/** Largest centered box of `ratio` that fits W×H. */
export function fitRatio(W, H, ratio) {
  const w = W / H > ratio ? H * ratio : W;
  const h = w / ratio;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

/** Whole-pixel crop inside W×H, or null when too small to be a real selection. */
export function usableCrop(r, W, H) {
  if (!r || r.w < MIN_CROP || r.h < MIN_CROP) return null;
  const x = clamp(Math.floor(r.x), 0, W - MIN_CROP);
  const y = clamp(Math.floor(r.y), 0, H - MIN_CROP);
  return { x, y, w: Math.min(Math.round(r.w), W - x), h: Math.min(Math.round(r.h), H - y) };
}

/** Bounding box of stroke points plus `pad`, clamped to W×H; null when empty. */
export function dirtyRect(points, pad, W, H) {
  if (!points.length) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x0 = clamp(Math.floor(Math.min(...xs) - pad), 0, W);
  const y0 = clamp(Math.floor(Math.min(...ys) - pad), 0, H);
  const x1 = clamp(Math.ceil(Math.max(...xs) + pad), 0, W);
  const y1 = clamp(Math.ceil(Math.max(...ys) + pad), 0, H);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/* ---------- Touch-ups ---------- */

/** Separable box blur with running sums (O(pixels), independent of radius). Returns a new image. */
export function boxBlur(img, radius) {
  const { width: W, height: H, data } = img;
  const r = Math.max(1, Math.round(radius));
  const n = 2 * r + 1;
  const tmp = new Float32Array(data.length);
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < H; y++) {
    for (let c = 0; c < 4; c++) {
      const at = (x) => data[(y * W + clamp(x, 0, W - 1)) * 4 + c];
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += at(k);
      for (let x = 0; x < W; x++) {
        tmp[(y * W + x) * 4 + c] = sum / n;
        sum += at(x + r + 1) - at(x - r);
      }
    }
  }
  for (let x = 0; x < W; x++) {
    for (let c = 0; c < 4; c++) {
      const at = (y) => tmp[(clamp(y, 0, H - 1) * W + x) * 4 + c];
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += at(k);
      for (let y = 0; y < H; y++) {
        out[(y * W + x) * 4 + c] = sum / n;
        sum += at(y + r + 1) - at(y - r);
      }
    }
  }
  return { data: out, width: W, height: H };
}

/** Copy with RGB scaled by `f` (lighten > 1, darken < 1). */
export function scaleRGB(img, f) {
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < out.length; i += 4) {
    out[i] *= f;
    out[i + 1] *= f;
    out[i + 2] *= f;
  }
  return { data: out, width: img.width, height: img.height };
}

/** Blend `src` into `dst` in place, weighted by the mask's alpha × strength (0–1). */
export function blendMasked(dst, src, mask, strength) {
  const d = dst.data;
  for (let i = 0; i < d.length; i += 4) {
    const t = (mask.data[i + 3] / 255) * strength;
    if (!t) continue;
    for (let c = 0; c < 3; c++) d[i + c] += (src.data[i + c] - d[i + c]) * t;
  }
  return dst;
}

/**
 * Remove a small spot: rebuild the disc of radius r from the ring just
 * outside it, interpolating across each row and column, feathered at the edge.
 */
export function spotFill(img, cx, cy, r) {
  const { width: W, height: H, data } = img;
  const R = r + 1.5; // samples sit outside the disc, so they are never overwritten
  const px = (x, y) => (clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)) * 4;
  for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(H - 1, Math.floor(cy + r)); y++) {
    for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(W - 1, Math.floor(cx + r)); x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d > r) continue;
      const hx = Math.sqrt(R * R - dy * dy);
      const vy = Math.sqrt(R * R - dx * dx);
      const L = px(cx - hx, y);
      const Rt = px(cx + hx, y);
      const T = px(x, cy - vy);
      const B = px(x, cy + vy);
      const th = (dx + hx) / (2 * hx);
      const tv = (dy + vy) / (2 * vy);
      const fade = clamp((r - d) / (r * 0.2), 0, 1); // feather only the outer rim
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const fill = (data[L + c] * (1 - th) + data[Rt + c] * th + data[T + c] * (1 - tv) + data[B + c] * tv) / 2;
        data[i + c] += (fill - data[i + c]) * fade;
      }
    }
  }
  return img;
}

/* ---------- Export ---------- */

const EXT = /\.(jpe?g|png)$/i;

/**
 * File name and type for saving. PNG only for PNG names; otherwise JPEG. An
 * unchanged name is kept as-is so saving still replaces the original.
 */
export function exportFile(name, originalName = '') {
  const clean = name.trim() || 'edited';
  const keepName = EXT.test(clean) || clean === originalName;
  const png = /\.png$/i.test(EXT.test(clean) ? clean : originalName);
  return {
    name: keepName ? clean : `${clean}${png ? '.png' : '.jpg'}`,
    type: png ? 'image/png' : 'image/jpeg',
  };
}
