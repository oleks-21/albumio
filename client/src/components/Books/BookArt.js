import { useEffect, useRef, useState } from 'react';
import { visuallyHidden } from '@mui/utils';
import { thumbUrl } from '../Album/PhotoCard';
import { PAGE_RATIO, effectMetrics, fontStack, loadBookFonts, titleBox } from './pageLayout';
import { drawPage, loadImage } from './drawPage';

/** CSS for a stored text style. Sizes are points on a 1000-unit-wide page, so they scale with the container. */
export const textStyle = (t) => ({
  fontFamily: fontStack(t.font),
  fontSize: `${t.size * 0.1}cqw`,
  color: t.color,
  fontWeight: t.bold ? 700 : 400,
  fontStyle: t.italic ? 'italic' : 'normal',
  textAlign: t.align,
  ...textEffectStyle(t, `${t.size * 0.1}cqw`),
});

/** CSS for a text effect, matching the canvas one. `em` is the font size as a CSS length. */
export function textEffectStyle(t, em) {
  const m = effectMetrics(1);
  const at = (f) => `calc(${em} * ${f})`;
  if (t.effect === 'outline') return { WebkitTextStroke: `${at(m.outline)} ${t.effectColor}`, paintOrder: 'stroke fill' };
  if (t.effect === 'shadow') return { textShadow: `${at(m.dx)} ${at(m.dy)} ${at(m.blur)} ${t.effectColor}8c` };
  return {};
}

/** Absolute placement of a cover title, from its stored center. */
export function titlePlacement(title) {
  const box = titleBox(title);
  return { left: `${(box.cx - box.w / 2) * 100}%`, top: `${box.cy * 100}%`, width: `${box.w * 100}%` };
}

/** A book's front cover: its color with the styled title. */
export function BookCover({ book, className = '' }) {
  return (
    <span className={`book-cover ${className}`} style={{ backgroundColor: book.coverColor }}>
      <span className="book-cover__title" style={{ ...textStyle(book.title), ...titlePlacement(book.title) }}>{book.title.text}</span>
    </span>
  );
}

/** What's on a page, in stacking order, for screen readers. */
export const describePage = (page) => page.items
  .map((item) => (item.type === 'photo' ? `Photo: ${item.photo}` : `Note: ${item.text}`))
  .concat(page.strokes?.length ? ['Drawing'] : [])
  .join('. ');

/**
 * One page drawn on a canvas with the shared renderer (drawPage.js), the
 * same one the editor and the 3D book use. `photos` maps library photo names
 * to URLs. The canvas has a label and a text description of its contents.
 */
export function PageView({ page, photos, label, numbering, index = 0 }) {
  const box = useRef(null);
  const canvas = useRef(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => setWidth(el.clientWidth || 400);
    fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext?.('2d');
    if (!ctx || !width) return undefined;
    let live = true;
    const scale = window.devicePixelRatio || 1;
    const photoItems = page.items.filter((i) => i.type === 'photo');
    Promise.all([
      loadBookFonts(),
      ...photoItems.map((i) => loadImage(thumbUrl(photos.get(i.photo))).then((img) => [i.photo, img])),
    ]).then(([, ...loaded]) => {
      if (!live) return;
      c.width = Math.round(width * scale);
      c.height = Math.round(width * PAGE_RATIO * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawPage(ctx, page, width, new Map(loaded.filter(([, img]) => img)), { numbering, index });
    });
    return () => { live = false; };
  }, [page, photos, width, numbering, index]);

  const description = describePage(page);
  return (
    <div className="book-page" ref={box}>
      <canvas ref={canvas} role="img" aria-label={label} aria-describedby={description ? `page-desc-${page.id}` : undefined} />
      {description && <span id={`page-desc-${page.id}`} style={visuallyHidden}>{description}</span>}
    </div>
  );
}
