/**
 * Brush stroke types. `dash` is a function of the current line width so the
 * pattern stays visible at any brush size. All are canvas-native settings.
 * Shared by the photo editor and photo book pages.
 */
export const STROKE_TYPES = {
  round:  { label: 'Round',  lineCap: 'round',  lineJoin: 'round', dash: () => [] },
  square: { label: 'Square', lineCap: 'butt',   lineJoin: 'miter', dash: () => [] },
  dashed: { label: 'Dashed', lineCap: 'butt',   lineJoin: 'round', dash: (w) => [w * 2, w * 1.5] },
  dotted: { label: 'Dotted', lineCap: 'round',  lineJoin: 'round', dash: (w) => [0, w * 1.8] },
};
