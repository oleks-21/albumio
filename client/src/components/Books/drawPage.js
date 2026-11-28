import { PAGE_RATIO, coverCrop, fontStack } from './pageLayout';
import { wrapLines } from './shelfLayout';

const fontFor = (t, px) => `${t.italic ? 'italic ' : ''}${t.bold ? 700 : 400} ${px}px ${fontStack(t.font)}`;

/**
 * Draw one page onto a 2D canvas context `width` px wide, following
 * pageLayout.js and the editor's text layout (line height 1.25, lines
 * aligned within the note's width). `images` maps library photo names to
 * loaded images; a missing one draws the "Photo removed" placeholder.
 */
export function drawPage(ctx, page, width, images) {
  const W = width;
  const H = width * PAGE_RATIO;
  ctx.fillStyle = page.background;
  ctx.fillRect(0, 0, W, H);
  for (const item of page.items) {
    ctx.save();
    ctx.translate(item.x * W, item.y * H);
    ctx.rotate((item.rotation * Math.PI) / 180);
    const w = item.w * W;
    if (item.type === 'photo') {
      const h = item.h * H;
      const img = images.get(item.photo);
      if (img) {
        const crop = coverCrop(img.naturalWidth, img.naturalHeight, w, h);
        ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, w, h);
      } else {
        ctx.fillStyle = '#efe4d3';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#5e5848';
        ctx.font = `${Math.max(10, W * 0.025)}px ${fontStack('Inter')}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Photo removed', w / 2, h / 2);
      }
    } else {
      const px = (item.size * W) / 1000;
      const lineHeight = px * 1.25;
      ctx.font = fontFor(item, px);
      ctx.fillStyle = item.color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      wrapLines(ctx, item.text, w).forEach((line, i) => {
        const lineWidth = ctx.measureText(line).width;
        const x = item.align === 'center' ? (w - lineWidth) / 2 : item.align === 'right' ? w - lineWidth : 0;
        ctx.fillText(line, x, i * lineHeight + lineHeight / 2);
      });
    }
    ctx.restore();
  }
}

const imageCache = new Map();
/** Load a photo for a WebGL texture: it must be CORS-clean, so failures resolve to null. */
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
