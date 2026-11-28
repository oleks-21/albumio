# Basic photo editing — completion plan

Prepared November 28, 2026. Planning only; no code has changed.

## 1. Goal and boundaries

Make `/edit` a complete basic editor. People should be able to fix a phone photo (rotate, crop, color, small blemishes), mark it up, and save it without surprises. It should stay a small, single-screen tool, not a layers app.

- **Keep:** the bar, stage and panel layout, the 900px two-column breakpoint, mobile stacking, the save details section, the tab panel, and every existing control (brush color, size, opacity, stroke types, eraser, crop, hue, saturation, temperature).
- **Refine:** fix the color export bugs, make crop adjustable, and add undo.
- **Add:** guide overlays and a brush reticle, rotate and flip, a Touch up tab, more color sliders with a few looks, before/after compare, and a warning before leaving with unsaved edits.
- **Out of scope:** layers, text and stickers, free-angle straightening, red-eye, AI retouching, editing event-album photos, and server-side history or versions.

"Reticles" here means on-screen aiming aids: composition guides over the photo and a cursor ring showing the brush size. These are never saved into the photo.

## 2. Current state (`client/src/components/EditImage/EditImage.js`)

The editor shows an `<img>` with a CSS `filter` for color. Two canvases sit on top: the drawing layer, and the stroke-preview layer used for opacity and dash patterns. Crop is a rectangle that only takes effect on save. On save, the code merges the image, the color filter and the drawing, crops, and uploads a PNG to `/api/upload-image`. If the name is unchanged, the upload replaces the original.

Defects to fix while extending:

| # | Problem | Effect |
|---|---|---|
| D1 | Negative temperature uses CSS `invert()` | "Cool" inverts the photo's colors. At −50 the photo turns grey. |
| D2 | Export applies color with `ctx.filter` | Safari/iOS does not support `ctx.filter` (verify on current iOS). Color edits can be silently dropped from the saved file. |
| D3 | A tap or tiny drag in Crop leaves a 0×0 `cropRect` | Saving fails with "Could not export image." |
| D4 | Always exports `image/png` and names the blob `${name}.png` | Photos grow 3–5× in size. `photo.jpg` becomes `photo.jpg.png`. |
| D5 | No undo | One slip with the brush means reloading the editor. |
| D6 | Back discards edits without asking | Work is lost. |
| D7 | The crop box can't be moved, resized or set to a ratio | People have to redraw it until it's right. |

## 3. Approach (smallest change that supports everything above)

### 3.1 One pixel canvas for the photo

Add a **base canvas** under the two existing canvases. On image load, draw the `<img>` into it at full natural size. The base canvas becomes the visible in-flow element and takes over the `editor__image` class and its sizing rules. The `<img>` stays in the DOM, `hidden`, so the existing `onLoad`/`onError`/`imageStatus` logic still works. `syncCanvasSize` and the `ResizeObserver` move to the base canvas, and the canvas list in `syncCanvasSize` grows from two to three.

Why: touch-ups need to change photo pixels, and rotation changes the aspect ratio, which a static `<img>` can't follow. The layout CSS is otherwise unchanged.

Layer order and what each layer holds:

1. **Base:** photo pixels plus touch-ups, rotate and flip. Color is previewed with CSS `filter` on this canvas only.
2. **Drawing:** brush strokes, unchanged. The eraser still erases only drawing, never the photo.
3. **Stroke preview:** unchanged. It is also reused as the mask preview for touch-up strokes (§4.3).
4. **Overlays (DOM, not saved):** crop box, guides, brush reticle.

### 3.2 Color as one matrix (fixes D1 and D2)

Add a pure function `colorMatrix({ brightness, contrast, saturation, hue, warmth })` that returns a 4×5 color matrix.

- **Preview:** feed the matrix to an inline SVG `<feColorMatrix>` and apply it with `filter: url(#edit-color)` on the base canvas. CSS `url()` filters work in Safari.
- **Export:** apply the same matrix per pixel to the merged `ImageData`. About 12M pixels takes a few hundred ms, during the existing "Saving…" state.

The preview and the saved file then use the same math, and `ctx.filter` is no longer used anywhere.

Warmth becomes a real white-balance shift: scale red up and blue down, or the reverse. The existing Temperature slider keeps its name and its −100…100 range.

### 3.3 New module and tests

Put all pixel math in `client/src/components/EditImage/imageOps.js` as pure functions over `{ data, width, height }`. Jest/jsdom has no canvas, so plain objects keep these testable. The tests go in `imageOps.test.js`. The component keeps its single-file structure and only calls these functions.

## 4. Features

### 4.1 Guides and brush reticle

- **Guides:** a small toggle group above the tabs, which applies to all tabs: **Off / Thirds / Grid / Center**. Each is an absolutely positioned overlay drawn with CSS gradients in `var(--color-accent)` with a dark shadow line so it shows on any photo. Default: Off. While dragging a crop, Thirds always shows inside the crop box, the usual convention.
- **Brush reticle:** in Draw and Touch up, replace the `crosshair` cursor with a ring showing the real brush diameter (size ÷ display scale). It is a `div` positioned from `onPointerMove`. It shows on hover for mouse and pen, and only while drawing for touch. Inside the ring is a 1px center dot for precision.

### 4.2 Crop, rotate, flip (fixes D3 and D7)

- **Aspect presets:** Free, Original, 1:1, 4:3, 3:2, 16:9, plus a portrait/landscape swap button. The preset constrains the drag.
- **Adjusting:** drag inside the box to move it. Four corner handles resize it. Handles have 44px touch targets. The box is clamped to the photo.
- **Small selections:** a selection under 8 source px on either side is discarded (fixes D3).
- **Applied on save, as now:** the hint text stays.
- **Rotate and flip:** rotate left/right 90° and flip horizontal/vertical. Each one redraws the base and drawing canvases into their transformed size and clears the crop box. Each is one undo step (§4.5).
- **Out of scope:** free-angle straighten. Note this in the panel copy only if users ask.

### 4.3 Touch up (new tab, between Draw and Crop)

These are three modes that share the brush size slider and a Strength slider. Each edits base pixels inside a dirty rectangle only, so it's fast on large photos.

| Mode | Interaction | Operation (`imageOps.js`) |
|---|---|---|
| **Spot fix** | Tap on a blemish or dust spot | `spotFill`: fill the disc from the ring of pixels just outside it, interpolated across the disc, with a feathered edge |
| **Smooth** | Paint | `boxBlur` the dirty rect, then blend it in by the stroke mask × strength |
| **Lighten / Darken** | Paint (toggle) | Scale the luminance in the mask by ±strength |

Paint modes reuse the stroke-preview canvas. While painting, it shows a tinted mask. On pointer-up, the mask's alpha becomes the blend weight. This is the same "collect the stroke, apply once" pattern the opacity brush already uses, so strokes don't build up unevenly.

### 4.4 Color

- **Sliders:** keep Hue, Saturation and Temperature (now correct). Add **Brightness** and **Contrast**. All five feed `colorMatrix`.
- **Looks:** one-tap buttons that only set the sliders, so they can be fine-tuned afterwards: Original, Vivid, Warm, Cool, Mono, Fade.
- **Reset:** a Reset color button.

### 4.5 Undo, compare, leave guard (fixes D5 and D6)

- **Undo / Redo:** icon buttons in the editor bar, plus Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z.
  - **Steps:** a draw stroke, an erase stroke, a touch-up, a rotate or a flip.
  - **Not steps:** slider and crop-box changes are cheap state with their own Reset, so they stay out of history.
  - **How:** before each pixel edit, store `{ layer, rect, ImageData }` for the dirty rect only. Rotate and flip store full snapshots of both layers.
  - **Memory cap:** about 150 MB in total. The oldest steps are dropped first.
- **Compare:** a press-and-hold "Compare" button. While held, it hides the drawing layer and the color filter, and swaps the base for the untouched `<img>`. Releasing restores everything. It works by keyboard (Space held) and touch.
- **Leave guard:** a `dirty` flag is set by any edit and cleared on save.
  - The Back button opens the existing `common/ConfirmDialog` ("Discard your edits?").
  - A `beforeunload` listener covers tab close and refresh.
  - Router-level blocking isn't available without a data router. That's acceptable because Back is the only in-app exit on this screen besides the header.

### 4.6 Save (fixes D4)

- **Format:** export JPEG at quality 0.92. Use PNG only when the original filename ends in `.png`.
- **Filename:** take the extension off the name the user entered and add the correct one. Send the same value as `fileName`. Check that `server/routes/legacy.js` → `imageKit.uploadImageToImageKit` keeps the extension it is given and doesn't add its own.
- **Pipeline:** base → color matrix → drawing composited on top → crop → blob. The existing error handling stays: the CORS-taint message, upload failure, and navigating only on success.

## 5. Implementation order (one commit per step)

1. **`imageOps.js` + tests:** `colorMatrix`, `applyMatrix`, `normalizeCrop` (min size, ratio, clamp), `exportName`, `boxBlur`, `spotFill`, `adjustLuminance`, `dirtyRect`.
2. **Base canvas and color fix:** add the base canvas layer, the SVG matrix preview, matrix export, and Brightness/Contrast/Looks/Reset. Fixes D1 and D2.
3. **Save format and name:** fixes D4.
4. **Undo/redo and leave guard:** fixes D5 and D6. It must come before any new pixel tools.
5. **Crop handles, ratios, min-size; rotate and flip:** fixes D3 and D7.
6. **Guides and brush reticle.**
7. **Touch up tab.**
8. **Compare.**

Each step leaves the editor working and can be released on its own, using the usual manual Firebase deploy. Only step 3 might need a server change, and only if ImageKit naming needs it.

## 6. Verification

- **Unit tests (`imageOps.test.js`):**
  - `colorMatrix` defaults give the identity matrix.
  - Warmth +/− changes R and B in opposite directions and never inverts the image.
  - `applyMatrix` clamps values to 0–255.
  - `normalizeCrop` drops selections under 8px, holds the ratio, and stays inside the image.
  - `spotFill` with a uniform ring fills the disc with the ring color.
  - `boxBlur` leaves a uniform field unchanged.
  - `exportName("photo.jpg", "image/jpeg")` returns `photo.jpg`, and a PNG source stays PNG.
- **Manual checks**, on desktop Chrome, desktop Safari, iOS Safari and Android Chrome, at 375px and at 900px+:
  - The saved file matches the preview for each Look.
  - Rotate, then draw, then crop gives the expected output.
  - Undo works across every tool.
  - Back with edits asks first.
  - A large (12MP) photo saves in under about 2s.
  - Touch-ups work with a finger.
  - Guides and the reticle never appear in the saved file.
- **Accessibility:**
  - Every new control has a label.
  - Crop handles can be operated by keyboard: arrow keys move the box, Shift+arrow resizes it.
  - Toggle groups use `aria-pressed`.
  - Focus stays visible in both color modes.

## 7. Risks

- **Memory:** full-resolution canvases plus undo snapshots on older phones. The byte cap on history and dirty-rect snapshots handle this. If crashes still happen, cap the working canvas at a 4096px longest edge.
- **Replace on save:** saving under the same name still replaces the original, as today. Undo history does not survive leaving the page.
- **Spot fix quality:** ring interpolation is good for small spots and weak for large or textured areas. The tool copy should say "small spots".
