import { drawBackground, drawCover, drawPage, drawPageNumber, drawPhoto, drawStrokes, fillStyledText, inkFor, sideOf } from './drawPage';

/** A 2D context stand-in that records every call and property set. */
function recorder() {
  const calls = [];
  const ctx = new Proxy({ measureText: (s) => ({ width: s.length * 10 }) }, {
    get: (target, key) => (key in target ? target[key] : (...args) => calls.push([key, ...args])),
    set: (target, key, value) => { calls.push([`=${String(key)}`, value]); return true; },
  });
  const count = (name) => calls.filter((c) => c[0] === name).length;
  return { ctx, calls, count };
}

const W = 1000;
const H = 1000 * 1.414;

test('patterns draw on the paper; plain paper draws none', () => {
  const plain = recorder();
  drawBackground(plain.ctx, { background: '#ffffff' }, W, H);
  expect(plain.calls[1]).toEqual(['fillRect', 0, 0, W, H]);
  expect(plain.count('stroke')).toBe(0);

  const ruled = recorder();
  drawBackground(ruled.ctx, { background: '#ffffff', pattern: 'ruled' }, W, H);
  expect(ruled.count('stroke')).toBeGreaterThan(20);
  const grid = recorder();
  drawBackground(grid.ctx, { background: '#ffffff', pattern: 'grid' }, W, H);
  expect(grid.count('stroke')).toBeGreaterThan(ruled.count('stroke'));
  const dots = recorder();
  drawBackground(dots.ctx, { background: '#ffffff', pattern: 'dots' }, W, H);
  expect(dots.count('arc')).toBeGreaterThan(100);
});

test('pattern and number ink contrast with the paper', () => {
  expect(inkFor('#ffffff', 0.5)).toMatch(/^rgba\(60, 40, 20/);
  expect(inkFor('#2a2520', 0.5)).toMatch(/^rgba\(255, 244, 228/);
});

test('photo borders: polaroid and frame inset the photo, tape adds strips over it', () => {
  const img = { naturalWidth: 400, naturalHeight: 400 };
  const box = (frame) => {
    const r = recorder();
    drawPhoto(r.ctx, { frame }, 200, 200, img, W);
    return { r, draw: r.calls.find((c) => c[0] === 'drawImage') };
  };
  expect(box('none').draw.slice(6)).toEqual([0, 0, 200, 200]);
  expect(box('shadow').draw.slice(6)).toEqual([0, 0, 200, 200]);
  const polaroid = box('polaroid').draw.slice(6);
  expect(polaroid[0]).toBeCloseTo(12);
  expect(polaroid[3]).toBeLessThan(polaroid[2]); // deeper bottom margin
  const framed = box('frame').draw.slice(6);
  expect(framed).toEqual([16, 16, 168, 168]);
  const taped = box('tape');
  expect(taped.draw.slice(6)).toEqual([0, 0, 200, 200]);
  expect(taped.r.count('fill')).toBe(2);
});

test('a missing photo keeps its border and shows a placeholder', () => {
  const r = recorder();
  drawPhoto(r.ctx, { frame: 'polaroid' }, 200, 200, null, W);
  expect(r.calls).toContainEqual(['fillText', 'Photo removed', expect.any(Number), expect.any(Number)]);
});

test('strokes use the photo editor stroke types; the eraser cuts out', () => {
  const r = recorder();
  drawStrokes(r.ctx, [
    { type: 'dashed', color: '#aa0000', size: 10, opacity: 0.5, points: [0.1, 0.1, 0.2, 0.2] },
    { type: 'eraser', color: '#000000', size: 20, opacity: 1, points: [0.15, 0.15] },
  ], W, H);
  expect(r.calls).toContainEqual(['setLineDash', [20, 15]]);
  expect(r.calls).toContainEqual(['=globalAlpha', 0.5]);
  expect(r.calls).toContainEqual(['lineTo', 200, 0.2 * H]);
  expect(r.calls).toContainEqual(['=globalCompositeOperation', 'destination-out']);
  expect(r.calls).toContainEqual(['=lineWidth', 20]);
});

test('filled shapes fill in the stroke color; the cover draws its title and drawing', () => {
  const r = recorder();
  drawStrokes(r.ctx, [{ type: 'round', color: '#2f6db5', size: 4, opacity: 1, fill: true, points: [0.1, 0.1, 0.3, 0.1, 0.2, 0.3, 0.1, 0.1] }], W, H);
  expect(r.calls).toContainEqual(['=fillStyle', '#2f6db5']);
  expect(r.count('fill')).toBe(1);

  const cover = recorder();
  const drawing = recorder();
  const book = { coverColor: '#8a4b2d', title: { text: 'Summer', font: 'Fraunces', size: 120, color: '#fbf6ee', bold: false, italic: false, align: 'center' }, coverStrokes: [{ type: 'round', color: '#000000', size: 6, opacity: 1, points: [0.1, 0.1, 0.2, 0.2] }] };
  drawCover(cover.ctx, book, W, H, () => ({ ctx: drawing.ctx, canvas: 'layer' }));
  expect(cover.calls).toContainEqual(['fillText', 'Summer', 500, H / 2]);
  expect(drawing.count('stroke')).toBe(1);
  expect(cover.calls).toContainEqual(['drawImage', 'layer', 0, 0]);
});

test('page numbers follow the book settings and the page side', () => {
  expect([0, 1, 2].map(sideOf)).toEqual(['right', 'left', 'right']);
  const at = (numbering, index) => {
    const r = recorder();
    drawPageNumber(r.ctx, numbering, index, '#ffffff', W, H);
    return r.calls.find((c) => c[0] === 'fillText');
  };
  expect(at({ enabled: false }, 0)).toBeUndefined();
  expect(at({ enabled: true, position: 'bottom-center', format: 'number' }, 2)).toEqual(['fillText', '3', 500, 0.96 * H]);
  expect(at({ enabled: true, position: 'bottom-outside', format: 'page' }, 0)).toEqual(['fillText', 'Page 1', 920, 0.96 * H]);
  expect(at({ enabled: true, position: 'top-outside', format: 'dashes' }, 1)).toEqual(['fillText', '— 2 —', 80, 0.045 * H]);
});

test('drawPage puts the drawing layer above items and the number on top', () => {
  const page = { background: '#ffffff', pattern: 'none', items: [], strokes: [{ type: 'round', color: '#000000', size: 4, opacity: 1, points: [0.5, 0.5] }] };
  const r = recorder();
  const layer = recorder();
  drawPage(r.ctx, page, W, new Map(), { numbering: { enabled: true, position: 'bottom-center', format: 'number' }, index: 0, layer: () => ({ canvas: 'LAYER', ctx: layer.ctx }) });
  expect(layer.count('stroke')).toBe(1);
  const order = r.calls.filter((c) => c[0] === 'drawImage' || c[0] === 'fillText').map((c) => c[1]);
  expect(order).toEqual(['LAYER', '1']);
});

test('text effects: an outline is stroked under the fill, a shadow is set before it', () => {
  const outline = recorder();
  fillStyledText(outline.ctx, { effect: 'outline', effectColor: '#112233' }, 100, 'Hi', 5, 6);
  const names = outline.calls.map((c) => c[0]);
  expect(outline.calls).toContainEqual(['=strokeStyle', '#112233']);
  expect(outline.calls).toContainEqual(['=lineWidth', 12]);
  expect(names.indexOf('strokeText')).toBeLessThan(names.indexOf('fillText'));

  const shadow = recorder();
  fillStyledText(shadow.ctx, { effect: 'shadow', effectColor: '#000000' }, 100, 'Hi', 0, 0);
  expect(shadow.calls).toContainEqual(['=shadowColor', '#0000008c']);
  expect(shadow.count('strokeText')).toBe(0);

  const plain = recorder();
  fillStyledText(plain.ctx, {}, 100, 'Hi', 0, 0);
  expect(plain.calls.filter((c) => c[0].startsWith('=shadow') || c[0] === 'strokeText')).toEqual([]);
});
