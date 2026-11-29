import { lastSpread, leavesFor, pagesNear, sidesFor, spreadLabel, turnedFor } from './bookSpread';
import { drawPage } from './drawPage';

test('leavesFor puts pages two to a sheet between the covers', () => {
  expect(leavesFor(3)).toEqual([
    { front: 'cover', back: 'inside' },
    { front: 0, back: 1 },
    { front: 2, back: 'blank' },
    { front: 'blank', back: 'back' },
  ]);
  expect(leavesFor(2)).toHaveLength(3);
});

test('turnedFor and sidesFor show each page in the right place', () => {
  const pageCount = 5;
  const leaves = leavesFor(pageCount);
  for (let page = 0; page < pageCount; page += 1) expect(sidesFor(leaves, turnedFor(page))).toContain(page);
  expect(sidesFor(leaves, 0)).toEqual([null, 'cover']);
  expect(sidesFor(leaves, 1)).toEqual(['inside', 0]);
  expect(sidesFor(leaves, 3)).toEqual([3, 4]);
  expect(sidesFor(leavesFor(4), 3)).toEqual([3, 'blank']);
  expect(lastSpread(5)).toBe(3);
  expect(lastSpread(4)).toBe(3);
  expect(lastSpread(1)).toBe(1);
});

test('spreadLabel names what is in view', () => {
  expect(spreadLabel([null, 'cover'])).toBe('Front cover');
  expect(spreadLabel(['inside', 0])).toBe('Inside cover and page 1');
  expect(spreadLabel([1, 2])).toBe('Pages 2 and 3');
  expect(spreadLabel([3, 'blank'])).toBe('Page 4');
});

test('pagesNear covers the open spread and nearby sheets only', () => {
  const leaves = leavesFor(20);
  const near = pagesNear(leaves, turnedFor(10), 1);
  // Visible sheets hold pages 8–9 and 10–11; one sheet either side adds 6–7 and 12–13.
  expect([...near].sort((a, b) => a - b)).toEqual([6, 7, 8, 9, 10, 11, 12, 13]);
  expect(pagesNear(leaves, 1, 2).has(0)).toBe(true);
});

test('drawPage places photos and notes by page fractions and aligns note lines', () => {
  const calls = [];
  const ctx = new Proxy({ measureText: (s) => ({ width: s.length * 10 }) }, {
    get: (target, key) => (key in target ? target[key] : (...args) => calls.push([key, ...args])),
    set: (target, key, value) => { calls.push([`=${String(key)}`, value]); return true; },
  });
  const img = { naturalWidth: 1000, naturalHeight: 500 };
  drawPage(ctx, {
    background: '#ffffff',
    items: [
      { id: 'p', type: 'photo', photo: 'a.jpg', x: 0.1, y: 0.2, w: 0.5, h: 0.25, rotation: 90 },
      { id: 't', type: 'text', text: 'Hi there', font: 'Inter', size: 100, color: '#000000', bold: true, italic: false, align: 'right', x: 0, y: 0, w: 0.5, rotation: 0 },
      { id: 'm', type: 'photo', photo: 'gone.jpg', x: 0, y: 0, w: 0.1, h: 0.1, rotation: 0 },
    ],
  }, 1000, new Map([['a.jpg', img]]));

  expect(calls).toContainEqual(['translate', 100, 1000 * 1.414 * 0.2]);
  expect(calls).toContainEqual(['rotate', Math.PI / 2]);
  const draw = calls.find((c) => c[0] === 'drawImage');
  expect(draw[1]).toBe(img);
  expect(draw.slice(6)).toEqual([0, 0, 500, 1000 * 1.414 * 0.25]);
  expect(calls).toContainEqual(['=font', '700 100px "Inter", sans-serif']);
  // "Hi there" is 80 wide in a 500-wide note, right-aligned; line height 125.
  expect(calls).toContainEqual(['fillText', 'Hi there', 420, 62.5]);
  expect(calls).toContainEqual(['fillText', 'Photo removed', 50, 1000 * 1.414 * 0.05]);
});
