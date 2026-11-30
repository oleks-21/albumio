import { hitStroke, moveStroke, strokeAt, strokeBox, strokesIn, unionBox } from './strokeHit';

const line = { type: 'round', color: '#000000', size: 10, opacity: 1, points: [0.1, 0.1, 0.5, 0.1] };
const square = { type: 'round', color: '#000000', size: 2, opacity: 1, fill: true, points: [0.6, 0.6, 0.8, 0.6, 0.8, 0.8, 0.6, 0.8, 0.6, 0.6] };

test('a stroke is hit on its line, padded by its width, and inside when filled', () => {
  // On a 1000×1000 page the 10-point line is 10px wide.
  expect(hitStroke(line, 300, 100, 1000, 1000)).toBe(true);
  expect(hitStroke(line, 300, 110, 1000, 1000)).toBe(true);
  expect(hitStroke(line, 300, 130, 1000, 1000)).toBe(false);
  expect(hitStroke(square, 700, 700, 1000, 1000)).toBe(true);
  expect(hitStroke({ ...square, fill: false }, 700, 700, 1000, 1000)).toBe(false);
  expect(hitStroke({ ...line, type: 'eraser' }, 300, 100, 1000, 1000)).toBe(false);
});

test('the topmost stroke wins, and a box picks every stroke it meets', () => {
  const strokes = [line, { ...line, color: '#ff0000' }, square];
  expect(strokeAt(strokes, 300, 100, 1000, 1000)).toBe(1);
  expect(strokeAt(strokes, 950, 950, 1000, 1000)).toBe(-1);
  expect(strokesIn(strokes, { x: 0, y: 0, width: 200, height: 200 }, 1000, 1000)).toEqual([0, 1]);
  expect(strokesIn(strokes, { x: 0, y: 0, width: 1000, height: 1000 }, 1000, 1000)).toEqual([0, 1, 2]);
});

test('boxes and moves are in the right units', () => {
  expect(strokeBox(line, 1000, 1000)).toEqual({ x: 95, y: 95, width: 410, height: 10 });
  expect(unionBox([line, square], [0, 1], 1000, 1000)).toEqual({ x: 95, y: 95, width: 706, height: 706 });
  expect(unionBox([line], [], 1000, 1000)).toBeNull();
  expect(moveStroke(line, 0.1, 0.2).points).toEqual([0.2, 0.3, 0.6, 0.3]);
  expect(moveStroke(line, 5, 0).points).toEqual([1.5, 0.1, 1.5, 0.1]);
});
