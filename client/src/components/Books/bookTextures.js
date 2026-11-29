import { CanvasTexture, SRGBColorSpace, RepeatWrapping } from 'three';
import { fontStack, titleBox } from './pageLayout';
import { fillStyledText } from './drawPage';
import { wrapLines } from './shelfLayout';

const fontFor = (t, px) => `${t.italic ? 'italic ' : ''}${t.bold ? 700 : 400} ${px}px ${fontStack(t.font)}`;

function texture(canvas) {
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function canvas(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return [c, c.getContext('2d')];
}

/**
 * Front cover: the cover color, a darker hinge at the left, and the title
 * laid out like the 2D cover (12% padding, size in points on a 1000-unit
 * width, vertically centered).
 */
export function coverTexture(book, width = 512) {
  const height = Math.round(width * 1.414);
  const [c, ctx] = canvas(width, height);
  ctx.fillStyle = book.coverColor;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.fillRect(0, 0, width * 0.03, height);

  const { title } = book;
  const px = (title.size * width) / 1000;
  const box = titleBox(title);
  const boxWidth = box.w * width;
  const left = box.cx * width - boxWidth / 2;
  ctx.font = fontFor(title, px);
  ctx.fillStyle = title.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = title.align;
  const lines = wrapLines(ctx, title.text, boxWidth);
  const lineHeight = px * 1.1;
  const x = { left, center: box.cx * width, right: left + boxWidth }[title.align];
  const top = box.cy * height - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, i) => fillStyledText(ctx, title, px, line, x, top + i * lineHeight));
  return texture(c);
}

/** Spine: cover color with the title running top to bottom, shrunk or cut to fit. */
export function spineTexture(book, thickness, height) {
  const h = 1024;
  const w = Math.max(64, Math.round((h * thickness) / height));
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = book.coverColor;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(0, h * 0.06, w, 3);
  ctx.fillRect(0, h * 0.94 - 3, w, 3);

  const { title } = book;
  const room = h * 0.8;
  let px = w * 0.5;
  ctx.font = fontFor(title, px);
  const textWidth = ctx.measureText(title.text).width;
  if (textWidth > room) px = Math.max(w * 0.3, (px * room) / textWidth);
  ctx.font = fontFor(title, px);
  let text = title.text;
  while (text.length > 1 && ctx.measureText(text).width > room) text = text.slice(0, -2);
  if (text !== title.text) text = `${text.trimEnd()}…`;

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = title.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fillStyledText(ctx, title, px, text, 0, 0);
  ctx.restore();
  return texture(c);
}

/** Wood grain drawn in code: warm stripes with a little noise. No downloaded asset. */
export function woodTexture() {
  const [c, ctx] = canvas(512, 128);
  ctx.fillStyle = '#7a5134';
  ctx.fillRect(0, 0, 512, 128);
  for (let y = 0; y < 128; y += 2) {
    const wave = Math.sin(y * 0.21) * 0.5 + Math.sin(y * 0.047) * 0.5;
    ctx.fillStyle = `rgba(${wave > 0 ? '255, 220, 180' : '40, 20, 8'}, ${Math.abs(wave) * 0.12 + Math.random() * 0.04})`;
    ctx.fillRect(0, y, 512, 2);
  }
  for (let i = 0; i < 40; i += 1) {
    ctx.fillStyle = `rgba(40, 20, 8, ${0.05 + Math.random() * 0.08})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 128, 40 + Math.random() * 160, 1);
  }
  const tex = texture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  return tex;
}

/** Plain paper edges for the page block. */
export function pageEdgeTexture() {
  const [c, ctx] = canvas(64, 64);
  ctx.fillStyle = '#f3ead9';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = 'rgba(120, 100, 70, 0.18)';
  for (let x = 0; x < 64; x += 3) ctx.fillRect(x, 0, 1, 64);
  return texture(c);
}
