import { clampItem, coverCrop, newItemId, normalizeRotation, placePhoto, restack, PAGE_RATIO } from './pageLayout';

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
