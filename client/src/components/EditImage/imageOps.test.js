import {
  colorMatrix, isIdentity, applyMatrix, toSvgMatrix, rectFromDrag, moveRect, fitRatio, usableCrop,
  dirtyRect, boxBlur, scaleRGB, blendMasked, spotFill, exportFile, DEFAULT_COLOR,
} from './imageOps';

const image = (w, h, rgb) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...rgb, 255], i);
  return { data, width: w, height: h };
};
const pixel = (img, x, y) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3));

describe('color', () => {
  test('defaults are the identity', () => {
    expect(isIdentity(colorMatrix(DEFAULT_COLOR))).toBe(true);
    expect(toSvgMatrix(colorMatrix())).toBe('1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0');
  });

  test('warmth shifts red and blue in opposite directions and never inverts', () => {
    const warm = applyMatrix(image(1, 1, [128, 128, 128]), colorMatrix({ warmth: 100 }));
    const cool = applyMatrix(image(1, 1, [128, 128, 128]), colorMatrix({ warmth: -100 }));
    const [wr, , wb] = pixel(warm, 0, 0);
    const [cr, , cb] = pixel(cool, 0, 0);
    expect(wr).toBeGreaterThan(128);
    expect(wb).toBeLessThan(128);
    expect(cr).toBeLessThan(128);
    expect(cb).toBeGreaterThan(128);
    // A dark pixel stays dark when cooled (the old invert() made it light).
    expect(pixel(applyMatrix(image(1, 1, [20, 20, 20]), colorMatrix({ warmth: -50 })), 0, 0)[0]).toBeLessThan(40);
  });

  test('clamps to 0–255 and zero saturation is grey', () => {
    expect(pixel(applyMatrix(image(1, 1, [250, 250, 250]), colorMatrix({ brightness: 100 })), 0, 0)).toEqual([255, 255, 255]);
    const [r, g, b] = pixel(applyMatrix(image(1, 1, [200, 50, 50]), colorMatrix({ saturation: 0 })), 0, 0);
    expect(r).toBe(g);
    expect(g).toBe(b);
  });
});

describe('crop', () => {
  test('drag in any direction, held to a ratio and the bounds', () => {
    expect(rectFromDrag({ x: 50, y: 50 }, { x: 10, y: 20 }, null, 100, 100)).toEqual({ x: 10, y: 20, w: 40, h: 30 });
    const r = rectFromDrag({ x: 80, y: 10 }, { x: 200, y: 20 }, 2, 100, 100);
    expect(r).toEqual({ x: 80, y: 10, w: 20, h: 10 });
  });

  test('move stays inside, fit centers, tiny selections are dropped', () => {
    expect(moveRect({ x: 10, y: 10, w: 50, h: 50 }, 100, -100, 100, 100)).toEqual({ x: 50, y: 0, w: 50, h: 50 });
    expect(fitRatio(200, 100, 1)).toEqual({ x: 50, y: 0, w: 100, h: 100 });
    expect(usableCrop({ x: 5, y: 5, w: 3, h: 40 }, 100, 100)).toBeNull();
    expect(usableCrop({ x: 10.6, y: 0.2, w: 89.9, h: 20.4 }, 100, 100)).toEqual({ x: 10, y: 0, w: 90, h: 20 });
  });

  test('dirty rect pads and clamps', () => {
    expect(dirtyRect([{ x: 2, y: 3 }, { x: 10, y: 5 }], 4, 12, 100)).toEqual({ x: 0, y: 0, w: 12, h: 9 });
    expect(dirtyRect([], 4, 10, 10)).toBeNull();
  });
});

describe('touch-ups', () => {
  test('blur leaves a uniform field unchanged and softens an edge', () => {
    expect(pixel(boxBlur(image(9, 9, [90, 120, 30]), 3), 4, 4)).toEqual([90, 120, 30]);
    const edge = image(10, 1, [0, 0, 0]);
    for (let x = 5; x < 10; x++) edge.data.set([255, 255, 255], x * 4);
    const [v] = pixel(boxBlur(edge, 2), 5, 0);
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(255);
  });

  test('masked blend respects the mask and strength', () => {
    const dst = image(2, 1, [100, 100, 100]);
    const mask = { data: new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 0]) };
    blendMasked(dst, scaleRGB(dst, 2), mask, 0.5);
    expect(pixel(dst, 0, 0)).toEqual([150, 150, 150]);
    expect(pixel(dst, 1, 0)).toEqual([100, 100, 100]);
  });

  test('spot fill replaces the spot with its surroundings', () => {
    const img = image(21, 21, [180, 140, 120]);
    for (let y = 8; y <= 12; y++) for (let x = 8; x <= 12; x++) img.data.set([20, 20, 20], (y * 21 + x) * 4);
    spotFill(img, 10, 10, 4);
    expect(pixel(img, 10, 10)).toEqual([180, 140, 120]);
    expect(pixel(img, 0, 0)).toEqual([180, 140, 120]);
  });
});

describe('export', () => {
  test('names and types', () => {
    expect(exportFile('photo.jpg', 'photo.jpg')).toEqual({ name: 'photo.jpg', type: 'image/jpeg' });
    expect(exportFile('scan.PNG', 'x.jpg')).toEqual({ name: 'scan.PNG', type: 'image/png' });
    expect(exportFile('copy', 'logo.png')).toEqual({ name: 'copy.png', type: 'image/png' });
    expect(exportFile('copy', 'IMG_1')).toEqual({ name: 'copy.jpg', type: 'image/jpeg' });
    // Unchanged extension-less name is kept so the save still replaces the original.
    expect(exportFile('IMG_1', 'IMG_1')).toEqual({ name: 'IMG_1', type: 'image/jpeg' });
    expect(exportFile('  ', '')).toEqual({ name: 'edited.jpg', type: 'image/jpeg' });
  });
});
