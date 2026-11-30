import { clampItem, coverCrop, duplicateItem, newItemId, normalizeRotation, placePhoto, restack, shapePoints, snapOffset, titleBox, PAGE_RATIO } from './pageLayout';

test('normalizeRotation keeps angles in the range the server accepts', () => {
  expect(normalizeRotation(0)).toBe(0);
  expect(normalizeRotation(190)).toBe(-170);
  expect(normalizeRotation(-190)).toBe(170);
  expect(normalizeRotation(540)).toBe(180);
  expect(normalizeRotation(-180)).toBe(180);
  expect(normalizeRotation(725.5)).toBe(5.5);
});

test('clampItem pulls drags and resizes back inside the allowed ranges', () => {
  const photo = clampItem({ id: 'a', type: 'photo', x: 3, y: -2, w: 0, h: 5, rotation: 370 });
  expect(photo).toMatchObject({ x: 1.5, y: -0.5, w: 0.01, h: 2, rotation: 10 });
  const note = clampItem({ id: 'b', type: 'text', x: 0.123456, y: 0.5, w: 0.5, rotation: 0 });
  expect(note.x).toBe(0.1235);
  expect(note.h).toBeUndefined();
});

test('placePhoto centers a photo with its own shape and keeps tall photos on the page', () => {
  const wide = placePhoto(800, 600);
  expect(wide.w).toBe(0.5);
  // Height on the page in pixels ÷ width in pixels equals the photo's 3:4 ratio.
  expect((wide.h * PAGE_RATIO) / wide.w).toBeCloseTo(0.75, 3);
  expect(wide.x).toBeCloseTo((1 - wide.w) / 2, 4);
  const tall = placePhoto(400, 2000);
  expect(tall.h).toBe(0.6);
  expect((tall.h * PAGE_RATIO) / tall.w).toBeCloseTo(5, 2);
  expect(placePhoto(0, 0).w).toBe(0.5);
});

test('coverCrop fills the box from the middle of the image', () => {
  expect(coverCrop(1000, 500, 100, 100)).toEqual({ x: 250, y: 0, width: 500, height: 500 });
  expect(coverCrop(500, 1000, 200, 100)).toEqual({ x: 0, y: 375, width: 500, height: 250 });
});

test('restack swaps an item with its neighbour and stops at the ends', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  expect(restack(items, 'a', 1).map((i) => i.id)).toEqual(['b', 'a', 'c']);
  expect(restack(items, 'c', -1).map((i) => i.id)).toEqual(['a', 'c', 'b']);
  expect(restack(items, 'c', 1)).toBe(items);
});

test('newItemId makes ids the server accepts', () => {
  const ids = new Set(Array.from({ length: 50 }, newItemId));
  expect(ids.size).toBe(50);
  ids.forEach((id) => expect(id).toMatch(/^[A-Za-z0-9_-]{8,64}$/));
});

test('snapOffset lines up the nearest edge or center within the threshold', () => {
  const box = { x: 97, y: 10, width: 50, height: 20 };
  // Left edge 97 is 3 from 100; the center (122) is 2 from 120, which wins.
  expect(snapOffset(box, { x: [100, 120], y: [] }, 6)).toEqual({ dx: -2, dy: 0, lines: { x: 120, y: null } });
  // Nothing near on x; the bottom edge (30) is 3 from 33. Lines farther than the threshold are ignored.
  expect(snapOffset(box, { x: [200], y: [33, 60] }, 6)).toEqual({ dx: 0, dy: 3, lines: { x: null, y: 33 } });
});

test('shapePoints turns a drag into a shape outline in page fractions', () => {
  expect(shapePoints('line', [0.1, 0.2], [0.5, 0.6])).toEqual([0.1, 0.2, 0.5, 0.6]);
  expect(shapePoints('rect', [0.1, 0.2], [0.5, 0.6])).toEqual([0.1, 0.2, 0.5, 0.2, 0.5, 0.6, 0.1, 0.6, 0.1, 0.2]);
  const ellipse = shapePoints('ellipse', [0.2, 0.2], [0.6, 0.4]);
  expect(ellipse).toHaveLength(98);
  expect(ellipse.slice(0, 2)).toEqual([0.6, 0.3]);
  const arrow = shapePoints('arrow', [0.1, 0.5], [0.5, 0.5], 0.05);
  expect(arrow.slice(0, 4)).toEqual([0.1, 0.5, 0.5, 0.5]);
  // Both wings sit behind the tip, one above and one below.
  expect(arrow[4]).toBeLessThan(0.5);
  expect(Math.sign(arrow[5] - 0.5)).toBe(-Math.sign(arrow[9] - 0.5));
  expect(arrow[8]).toBeLessThan(0.5);
  expect(shapePoints('rect', [-1, 0], [2, 1])).toEqual([-0.5, 0, 1.5, 0, 1.5, 1, -0.5, 1, -0.5, 0]);
  expect(shapePoints('triangle', [0.2, 0.2], [0.6, 0.6])).toEqual([0.4, 0.2, 0.6, 0.6, 0.2, 0.6, 0.4, 0.2]);
  const star = shapePoints('star', [0.2, 0.2], [0.6, 0.6]);
  expect(star).toHaveLength(22);
  expect(star.slice(0, 2)).toEqual([0.4, 0.2]);
  expect(star.slice(-2)).toEqual([0.4, 0.2]);
});

test('titleBox narrows the title near the cover edges', () => {
  expect(titleBox({})).toEqual({ cx: 0.5, cy: 0.5, w: 0.76 });
  expect(titleBox({ x: 0.2, y: 0.9 }).w).toBeCloseTo(0.32);
  expect(titleBox({ x: 0, y: 0 }).w).toBe(0.2);
});

test('duplicateItem copies with a new id, slightly offset', () => {
  const item = { id: 'it_original', type: 'photo', photo: 'a.jpg', x: 0.1, y: 0.2, w: 0.3, h: 0.2, rotation: 0, frame: 'tape' };
  const copy = duplicateItem(item);
  expect(copy).toMatchObject({ photo: 'a.jpg', x: 0.13, y: 0.23, frame: 'tape' });
  expect(copy.id).not.toBe(item.id);
});
